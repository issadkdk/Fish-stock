<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, lot, from, places: [{ section, cartons }] }
// from = the section they leave. places = the sections they go to, one or many
$data = json_decode(file_get_contents('php://input'), true);
$whole = ['options' => ['min_range' => 1, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$lotId = filter_var($data['lot'] ?? null, FILTER_VALIDATE_INT, $whole);
$from = filter_var($data['from'] ?? null, FILTER_VALIDATE_INT, $whole);

// places: section id => cartons. The same section twice = one place with the total
$places = [];
$wrong = false;
foreach (is_array($data['places'] ?? null) ? $data['places'] : [] as $place) {
    $section = filter_var($place['section'] ?? null, FILTER_VALIDATE_INT, $whole);
    $count = filter_var($place['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
    if (!$section || !$count) $wrong = true;
    else $places[$section] = ($places[$section] ?? 0) + $count;
}
$cartons = array_sum($places); // all that leaves

// 3. Check it
$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$lotId || !$from) $error = 'Choose the product.';
elseif ($wrong) $error = 'Choose a room, a section and the cartons for each place. The cartons are a whole number, 1 or more.';
elseif (!$places) $error = 'Choose the room and the section they go to.';
elseif (isset($places[$from])) $error = 'The cartons are already in this section. Choose another one.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. The request_id first. If it is already there, this move is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'move')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    // 5. Lock the lot, then its places, and read the numbers after the lock
    $pdo->prepare('SELECT id FROM stock_lots WHERE id = ? FOR UPDATE')->execute([$lotId]);
    $stmt = $pdo->prepare('SELECT section_id, cartons FROM lot_locations WHERE lot_id = ? ORDER BY id FOR UPDATE');
    $stmt->execute([$lotId]);
    $inside = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // section id => cartons
    $have = $inside[$from] ?? 0;
    if ($cartons > $have) throw new Exception("This section has only $have of these cartons now.");

    // 6. The new sections must be in use, and nobody can change them until we finish.
    // Always by id, together with the one they leave, so two moves that cross don't block each other
    $sections = $places + [$from => 0];
    ksort($sections);
    $stmt = $pdo->prepare(
        'SELECT s.id FROM room_sections s JOIN rooms r ON r.id = s.room_id
         WHERE s.id = ? AND s.archived_at IS NULL AND r.archived_at IS NULL FOR UPDATE'
    );
    foreach (array_keys($sections) as $section) {
        $stmt->execute([$section]);
        if (!$stmt->fetch() && $section !== $from) {
            throw new Exception('A section you chose is not there any more. Choose another one.');
        }
    }

    // 7. A new section can't have the same product with other dates.
    // We look after the locks, so nobody can bring other goods there at the same time
    $stmt = $pdo->prepare(
        'SELECT l.product_id, s.production_date, s.expiry_date
         FROM stock_lots l JOIN shipments s ON s.id = l.shipment_id
         WHERE l.id = ?'
    );
    $stmt->execute([$lotId]);
    $goods = $stmt->fetch();
    $stmt = $pdo->prepare(
        'SELECT r.name AS room, rs.code, p.code AS product, s.production_date, s.expiry_date
         FROM lot_locations ll
         JOIN room_sections rs ON rs.id = ll.section_id
         JOIN rooms r ON r.id = rs.room_id
         JOIN stock_lots l ON l.id = ll.lot_id
         JOIN products p ON p.id = l.product_id
         JOIN shipments s ON s.id = l.shipment_id
         WHERE ll.section_id = ? AND ll.cartons > 0 AND l.product_id = ?
           AND (s.production_date <> ? OR s.expiry_date <> ?)
         LIMIT 1'
    );
    foreach (array_keys($places) as $section) {
        $stmt->execute([$section, $goods['product_id'], $goods['production_date'], $goods['expiry_date']]);
        $other = $stmt->fetch();
        if ($other) {
            $made = date('j M Y', strtotime($other['production_date']));
            $expires = date('j M Y', strtotime($other['expiry_date']));
            throw new Exception("Section {$other['code']} in {$other['room']} already has {$other['product']} with other dates (made $made, expires $expires). Choose another section.");
        }
    }

    // 8. Out of the old section, into the new ones. The totals of the lot stay the same
    $pdo->prepare('UPDATE lot_locations SET cartons = cartons - ? WHERE lot_id = ? AND section_id = ?')
        ->execute([$cartons, $lotId, $from]);
    $addPlace = $pdo->prepare(
        'INSERT INTO lot_locations (lot_id, section_id, cartons) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE cartons = cartons + VALUES(cartons)'
    );
    $addMovement = $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, from_section_id, to_section_id, cartons, movement_date)
         VALUES (?, 'move', ?, ?, ?, ?)"
    );
    $id = 0; // the first movement
    foreach ($places as $section => $count) {
        $addPlace->execute([$lotId, $section, $count]);
        $addMovement->execute([$lotId, $from, $section, $count, date('Y-m-d')]);
        $id = $id ?: (int) $pdo->lastInsertId();
    }

    $pdo->prepare('UPDATE requests SET ref_id = ? WHERE request_id = ?')->execute([$id, $requestId]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
