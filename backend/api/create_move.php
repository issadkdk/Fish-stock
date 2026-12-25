<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, lot, from, to, cartons } (from and to are ids of sections)
$data = json_decode(file_get_contents('php://input'), true);
$whole = ['options' => ['min_range' => 1, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$lotId = filter_var($data['lot'] ?? null, FILTER_VALIDATE_INT, $whole);
$from = filter_var($data['from'] ?? null, FILTER_VALIDATE_INT, $whole);
$to = filter_var($data['to'] ?? null, FILTER_VALIDATE_INT, $whole);
$cartons = filter_var($data['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);

// 3. Check it
$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$lotId || !$from) $error = 'Choose the product.';
elseif (!$cartons) $error = 'The cartons must be a whole number, 1 or more.';
elseif (!$to) $error = 'Choose the room and the section they go to.';
elseif ($from === $to) $error = 'The cartons are already in this section. Choose another one.';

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

    // 6. The new section must be in use, and nobody can archive it until we finish
    $stmt = $pdo->prepare(
        'SELECT s.id FROM room_sections s JOIN rooms r ON r.id = s.room_id
         WHERE s.id = ? AND s.archived_at IS NULL AND r.archived_at IS NULL LOCK IN SHARE MODE'
    );
    $stmt->execute([$to]);
    if (!$stmt->fetch()) throw new Exception('The section you chose is not there any more. Choose another one.');

    // 7. Out of the old section, into the new one. The totals of the lot stay the same
    $pdo->prepare('UPDATE lot_locations SET cartons = cartons - ? WHERE lot_id = ? AND section_id = ?')
        ->execute([$cartons, $lotId, $from]);
    $pdo->prepare(
        'INSERT INTO lot_locations (lot_id, section_id, cartons) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE cartons = cartons + VALUES(cartons)'
    )->execute([$lotId, $to, $cartons]);

    $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, from_section_id, to_section_id, cartons, movement_date)
         VALUES (?, 'move', ?, ?, ?, ?)"
    )->execute([$lotId, $from, $to, $cartons, date('Y-m-d')]);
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
