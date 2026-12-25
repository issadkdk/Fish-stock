<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, date, part, temp, note }. part = morning or evening
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$date = $data['date'] ?? '';
$part = $data['part'] ?? '';
$temp = $data['temp'] ?? '';
$note = trim($data['note'] ?? '');

// 3. Check it. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day)
    && checkdate($day[2], $day[3], $day[1]);

$error = '';
if (!$id) $error = 'Choose the reading to fix.';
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
    // 4. Lock the room of this reading, so two people can't save the same morning together
    $stmt = $pdo->prepare(
        'SELECT r.id FROM rooms r JOIN room_temperatures t ON t.room_id = r.id
         WHERE t.id = ? AND r.archived_at IS NULL FOR UPDATE'
    );
    $stmt->execute([$id]);
    $roomId = $stmt->fetchColumn();
    if (!$roomId) throw new Exception('This reading is not there any more.');

    // 5. Another reading can't have the same morning or evening
    $stmt = $pdo->prepare('SELECT id FROM room_temperatures WHERE room_id = ? AND id <> ? AND reading_at BETWEEN ? AND ?');
    $stmt->execute($part === 'morning'
        ? [$roomId, $id, "$date 00:00:00", "$date 11:59:59"]
        : [$roomId, $id, "$date 12:00:00", "$date 23:59:59"]);
    if ($stmt->fetch()) throw new Exception("There is already a reading for this $part. Fix that one.");

    // 6. The morning is saved as 08:00, the evening as 18:00
    $pdo->prepare('UPDATE room_temperatures SET reading_at = ?, temp_c = ?, note = ? WHERE id = ?')
        ->execute([$date . ($part === 'morning' ? ' 08:00:00' : ' 18:00:00'), $temp, $note ?: null, $id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
