<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, lot, section, cartons, reason }
$data = json_decode(file_get_contents('php://input'), true);
$whole = ['options' => ['min_range' => 1, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$lotId = filter_var($data['lot'] ?? null, FILTER_VALIDATE_INT, $whole);
$section = filter_var($data['section'] ?? null, FILTER_VALIDATE_INT, $whole);
$cartons = filter_var($data['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
$reason = trim($data['reason'] ?? '');

// 3. Check it
$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$lotId || !$section) $error = 'Choose the product.';
elseif (!$cartons) $error = 'The cartons must be a whole number, 1 or more.';
elseif ($reason === '' || mb_strlen($reason) > 255) $error = 'Write the reason, up to 255 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. The request_id first. If it is already there, this damage is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'damage')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    // 5. Lock the lot, then its places, and read the numbers after the lock
    $stmt = $pdo->prepare('SELECT cartons_left FROM stock_lots WHERE id = ? FOR UPDATE');
    $stmt->execute([$lotId]);
    $free = (int) $stmt->fetchColumn(); // the cartons that are not reserved
    $stmt = $pdo->prepare('SELECT section_id, cartons FROM lot_locations WHERE lot_id = ? ORDER BY id FOR UPDATE');
    $stmt->execute([$lotId]);
    $inside = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // section id => cartons
    $have = $inside[$section] ?? 0;
    if ($cartons > $have) throw new Exception("This section has only $have of these cartons now.");
    if ($cartons > $free) {
        throw new Exception("These cartons are reserved, lower the sale first. Only $free of them are not reserved.");
    }

    // 6. Out of the section, and out of the cartons to sell
    $pdo->prepare('UPDATE stock_lots SET cartons_left = cartons_left - ? WHERE id = ?')->execute([$cartons, $lotId]);
    $pdo->prepare('UPDATE lot_locations SET cartons = cartons - ? WHERE lot_id = ? AND section_id = ?')
        ->execute([$cartons, $lotId, $section]);

    $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, from_section_id, cartons, reason, movement_date)
         VALUES (?, 'damage', ?, ?, ?, ?)"
    )->execute([$lotId, $section, $cartons, $reason, date('Y-m-d')]);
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
