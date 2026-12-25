<?php
require_once __DIR__ . '/../config/auth.php';

// The last readings of one room, the newest first: ?room=1
$stmt = db()->prepare(
    'SELECT id, reading_at, temp_c, note FROM room_temperatures
     WHERE room_id = ? ORDER BY reading_at DESC, id DESC LIMIT 28'
);
$stmt->execute([$_GET['room'] ?? 0]);

// One line for each day: its morning and its evening. A reading before 12:00 is the morning
$days = [];
foreach ($stmt->fetchAll() as $row) {
    $time = strtotime($row['reading_at']);
    $date = date('Y-m-d', $time);
    $days[$date] ??= ['date' => $date, 'day' => date('j M Y', $time), 'morning' => null, 'evening' => null];
    $days[$date][date('H', $time) < 12 ? 'morning' : 'evening'] ??= [
        'id' => $row['id'],
        'temp' => (float) $row['temp_c'],
        'note' => $row['note'] ?? '',
    ];
}

// 28 readings are 14 whole days or more. Only a day after these can miss one of its readings
echo json_encode(['ok' => true, 'days' => array_slice(array_values($days), 0, 14)]);
