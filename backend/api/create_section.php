<?php
require_once __DIR__ . '/../config/auth.php';

// One new section in a room, while we place the cartons of an import or a move

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent, in meters: { room, code, x, y, width, length }
$data = json_decode(file_get_contents('php://input'), true);
$roomId = (int) ($data['room'] ?? 0);
$code = trim($data['code'] ?? '');
[$x, $y, $wide, $long] = array_map(
    fn ($key) => is_numeric($data[$key] ?? null) ? round($data[$key], 2) : -1,
    ['x', 'y', 'width', 'length']
);

$pdo = db();
$pdo->beginTransaction();
try {
    // 3. Lock the room, so two phones can't take the same place
    $stmt = $pdo->prepare('SELECT width_m, length_m, door_m FROM rooms WHERE id = ? AND archived_at IS NULL FOR UPDATE');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    if (!$room) throw new Exception('This room does not exist, or it is archived.');

    // 4. Check the section, the same rules as in create_room.php
    if ($code === '' || mb_strlen($code) > 30) throw new Exception('Write a name for the section, up to 30 letters.');
    if ($wide < 1 || $long < 1) throw new Exception("Section $code is too small. It is 1 m or more on each side.");
    if ($x < 0 || $y < 0 || $x + $wide > $room['width_m'] + 0.001 || $y + $long > $room['length_m'] + 0.001) {
        throw new Exception("Section $code goes out of the room.");
    }
    if ($y < 1.5 && $x < $room['door_m'] + 2.4 - 0.001 && $x + $wide > $room['door_m'] + 0.001) {
        throw new Exception("Section $code blocks the door. Leave 1.5 m free in front of it.");
    }

    $stmt = $pdo->prepare('SELECT code, x_m, y_m, width_m, length_m FROM room_sections WHERE room_id = ? AND archived_at IS NULL FOR UPDATE');
    $stmt->execute([$roomId]);
    $others = $stmt->fetchAll();
    if (count($others) >= 100) throw new Exception('A room has up to 100 sections.');
    foreach ($others as $other) {
        if (mb_strtolower($other['code']) === mb_strtolower($code)) throw new Exception("There is already a section $code in this room.");
        if ($x < $other['x_m'] + $other['width_m'] - 0.001 && $x + $wide > $other['x_m'] + 0.001
            && $y < $other['y_m'] + $other['length_m'] - 0.001 && $y + $long > $other['y_m'] + 0.001) {
            throw new Exception("Section $code is on section {$other['code']}.");
        }
    }

    // 5. Save it
    $pdo->prepare('INSERT INTO room_sections (room_id, code, x_m, y_m, width_m, length_m) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$roomId, $code, $x, $y, $wide, $long]);
    $id = (int) $pdo->lastInsertId();
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
