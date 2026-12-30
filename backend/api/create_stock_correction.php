<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, lot, section, old, cartons, reason }
// old = the cartons of this lot in this section, like the screen showed them. cartons = the right number
$data = json_decode(file_get_contents('php://input'), true);
$id = ['options' => ['min_range' => 1]];
$whole = ['options' => ['min_range' => 0, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$lotId = filter_var($data['lot'] ?? null, FILTER_VALIDATE_INT, $id);
$section = filter_var($data['section'] ?? null, FILTER_VALIDATE_INT, $id);
$old = filter_var($data['old'] ?? null, FILTER_VALIDATE_INT, $whole);
$new = filter_var($data['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
$reason = trim($data['reason'] ?? '');

// 3. Check it
$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$lotId || $old === false) $error = 'Choose the number that is wrong.';
elseif (!$section) $error = 'Choose the room and the section.';
elseif ($new === false) $error = 'The right number must be a whole number, 0 or more.';
elseif ($new === $old) $error = 'This is the same number. Write the right one.';
elseif ($reason === '' || mb_strlen($reason) > 255) $error = 'Write the reason, up to 255 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$change = $new - $old; // 5 = five cartons more, -5 = five cartons fewer

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. The request_id first. If it is already there, this fix is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'correction')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    // 5. Lock the lot, then its places, and read the numbers after the lock
    $stmt = $pdo->prepare('SELECT cartons_received, cartons_left FROM stock_lots WHERE id = ? FOR UPDATE');
    $stmt->execute([$lotId]);
    $lot = $stmt->fetch();
    if (!$lot) throw new Exception('This line of the import does not exist.');

    $stmt = $pdo->prepare('SELECT section_id, cartons FROM lot_locations WHERE lot_id = ? ORDER BY id FOR UPDATE');
    $stmt->execute([$lotId]);
    $inside = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // section id => cartons
    $now = $inside[$section] ?? 0;

    // 6. The number can change after the screen showed it. And no number can go below zero
    if ($now != $old) throw new Exception("This number is $now now. Look at it again, then write the right one.");
    if ($lot['cartons_left'] + $change < 0) {
        throw new Exception("These cartons are reserved, lower the sale first. Only {$lot['cartons_left']} of them are not reserved.");
    }
    if ($lot['cartons_received'] + $change < 1) {
        throw new Exception("The cartons received can't be 0. The import must keep 1 carton or more of this product.");
    }

    // 7. More cartons go only into a section in use, and nobody can archive it until we finish
    if ($change > 0) {
        $stmt = $pdo->prepare(
            'SELECT s.id FROM room_sections s JOIN rooms r ON r.id = s.room_id
             WHERE s.id = ? AND s.archived_at IS NULL AND r.archived_at IS NULL FOR UPDATE'
        );
        $stmt->execute([$section]);
        if (!$stmt->fetch()) throw new Exception('The section you chose is not there any more. Choose another one.');
    }

    // 8. The first cartons of this lot in this section: it can't have the same product with other dates.
    // We look after the locks, so nobody can bring other goods there at the same time
    if ($change > 0 && !$now) {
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
        $stmt->execute([$section, $goods['product_id'], $goods['production_date'], $goods['expiry_date']]);
        $other = $stmt->fetch();
        if ($other) {
            $made = date('j M Y', strtotime($other['production_date']));
            $expires = date('j M Y', strtotime($other['expiry_date']));
            throw new Exception("Section {$other['code']} in {$other['room']} already has {$other['product']} with other dates (made $made, expires $expires). Choose another section.");
        }
    }

    // 9. The cartons received, the cartons to sell and the section change together
    $pdo->prepare(
        'UPDATE stock_lots SET cartons_received = cartons_received + ?, cartons_left = cartons_left + ? WHERE id = ?'
    )->execute([$change, $change, $lotId]);
    $pdo->prepare(
        'INSERT INTO lot_locations (lot_id, section_id, cartons) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE cartons = VALUES(cartons)'
    )->execute([$lotId, $section, $new]);

    // fewer = out of the section, more = into the section
    $from = $change < 0 ? $section : null;
    $to = $change > 0 ? $section : null;
    $pdo->prepare(
        "INSERT INTO stock_movements
         (lot_id, type, from_section_id, to_section_id, cartons, old_cartons, new_cartons, reason, movement_date)
         VALUES (?, 'correction', ?, ?, ?, ?, ?, ?, ?)"
    )->execute([$lotId, $from, $to, abs($change), $old, $new, $reason, date('Y-m-d')]);
    $id = (int) $pdo->lastInsertId();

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
