<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, room }. An empty room = the whole store
$data = json_decode(file_get_contents('php://input'), true);
$requestId = $data['request_id'] ?? '';
$room = $data['room'] ?? '';
$roomId = $room === '' ? null : filter_var($room, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

// 3. Check it
$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif ($roomId === false) $error = 'Choose a room, or the whole store.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. The request_id first. If it is already there, this count is already open
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'count')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    // 5. The room must be in use
    $stmt = $pdo->prepare('SELECT id FROM rooms WHERE id = ? AND archived_at IS NULL');
    $stmt->execute([$roomId]);
    if ($roomId && !$stmt->fetch()) throw new Exception('This room is not there any more. Choose another one.');

    // 6. Open the count. created_at is its start time: a section that changes after it is counted again
    $pdo->prepare('INSERT INTO stock_counts (room_id, count_date) VALUES (?, ?)')->execute([$roomId, date('Y-m-d')]);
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
