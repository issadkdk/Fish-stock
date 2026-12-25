<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, room, date, part, temp, note }. part = morning or evening
$data = json_decode(file_get_contents('php://input'), true);
$requestId = $data['request_id'] ?? '';
$roomId = filter_var($data['room'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$date = $data['date'] ?? '';
$part = $data['part'] ?? '';
$temp = $data['temp'] ?? '';
$note = trim($data['note'] ?? '');

// 3. Check it. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day)
    && checkdate($day[2], $day[3], $day[1]);

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$roomId) $error = 'Choose the room.';
elseif (!$isDate($date)) $error = 'The day is required.';
elseif ($date > date('Y-m-d')) $error = 'The day is after today.';
elseif (!in_array($part, ['morning', 'evening'], true)) $error = 'Choose morning or evening.';
elseif (!preg_match('/^-?\d{1,2}(\.\d)?$/', $temp) || $temp < -60 || $temp > 30) $error = 'The temperature must be between -60 and 30, like -19.5.';
elseif (mb_strlen($note) > 255) $error = 'The note is too long, 255 letters at most.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. The request_id first. If it is already there, this reading is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'temperature')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    // 5. Lock the room, so two people can't save the same morning together
    $stmt = $pdo->prepare('SELECT id FROM rooms WHERE id = ? AND archived_at IS NULL FOR UPDATE');
    $stmt->execute([$roomId]);
    if (!$stmt->fetch()) throw new Exception('This room is not there any more.');

    // 6. One reading for each morning and each evening
    $stmt = $pdo->prepare('SELECT id FROM room_temperatures WHERE room_id = ? AND reading_at BETWEEN ? AND ?');
    $stmt->execute($part === 'morning'
        ? [$roomId, "$date 00:00:00", "$date 11:59:59"]
        : [$roomId, "$date 12:00:00", "$date 23:59:59"]);
    if ($stmt->fetch()) throw new Exception("There is already a reading for this $part. Press it in the list to fix it.");

    // 7. The morning is saved as 08:00, the evening as 18:00
    $pdo->prepare('INSERT INTO room_temperatures (room_id, reading_at, temp_c, note) VALUES (?, ?, ?, ?)')
        ->execute([$roomId, $date . ($part === 'morning' ? ' 08:00:00' : ' 18:00:00'), $temp, $note ?: null]);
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
