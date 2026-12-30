<?php
require_once __DIR__ . '/../config/auth.php';

// 1. The period: /api/get_pallets.php?from=2026-12-01&to=2026-12-31. Both empty = all the time
$from = $_GET['from'] ?? '';
$to = $_GET['to'] ?? '';
$isDate = fn ($date) => $date === '' || (preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day)
    && checkdate($day[2], $day[3], $day[1]));

if (!$isDate($from) || !$isDate($to)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day.']);
    exit;
}
$period = [$from ?: '2000-01-01', $to ?: date('Y-m-d')]; // no movement is before 2000 or after today

// 2. The 3 types. have = the sum of everything until now that is not cancelled
$types = [];
foreach (['vessel', 'supply', 'room'] as $type) {
    $types[$type] = ['id' => $type, 'name' => ucfirst($type) . ' pallets', 'have' => 0,
        'in' => 0, 'out' => 0, 'broken' => 0, 'count' => 0, 'movements' => 0];
}
$rows = db()->query('SELECT pallet_type, SUM(pallets) AS have FROM pallet_movements WHERE cancelled_at IS NULL GROUP BY pallet_type');
foreach ($rows as $row) $types[$row['pallet_type']]['have'] = (int) $row['have'];

// 3. What happened in the period. Out and broken are saved with a minus, and we send them without it.
//    movements = how many lines the history has, also the cancelled ones
$stmt = db()->prepare(
    'SELECT pallet_type, kind, SUM(IF(cancelled_at IS NULL, pallets, 0)) AS pallets, COUNT(*) AS movements
     FROM pallet_movements WHERE movement_date BETWEEN ? AND ? GROUP BY pallet_type, kind'
);
$stmt->execute($period);
foreach ($stmt as $row) {
    $sum = (int) $row['pallets'];
    $types[$row['pallet_type']][$row['kind']] = $row['kind'] === 'count' ? $sum : abs($sum);
    $types[$row['pallet_type']]['movements'] += $row['movements'];
}

// 4. Broken in each of the last 6 months
$months = [];
for ($i = 5; $i >= 0; $i--) {
    $day = strtotime("first day of -$i month"); // -0 is this month
    $months[date('Y-m', $day)] = ['name' => date('M', $day), 'vessel' => 0, 'supply' => 0, 'room' => 0];
}
$stmt = db()->prepare(
    "SELECT LEFT(movement_date, 7) AS month, pallet_type, COUNT(*) AS broken
     FROM pallet_movements WHERE kind = 'broken' AND cancelled_at IS NULL AND movement_date >= ?
     GROUP BY month, pallet_type"
);
$stmt->execute([array_key_first($months) . '-01']);
foreach ($stmt as $row) $months[$row['month']][$row['pallet_type']] = $row['broken'];

// 5. The movements of the period, and the broken pallets alone. The newest first, 200 at most.
//    The photo is big, so it is not here: get_image.php gives it
$read = function ($where) use ($period) {
    $stmt = db()->prepare(
        "SELECT id, pallet_type, kind, pallets, counted, note, movement_date, cancelled_at
         FROM pallet_movements WHERE movement_date BETWEEN ? AND ? $where
         ORDER BY movement_date DESC, id DESC LIMIT 200"
    );
    $stmt->execute($period);
    return array_map(fn ($row) => [
        'id' => $row['id'],
        'type' => $row['pallet_type'],
        'name' => ucfirst($row['pallet_type']) . ' pallets',
        'kind' => $row['kind'],
        'pallets' => $row['pallets'],
        'counted' => $row['counted'],
        'note' => $row['note'],
        'date' => date('j M Y', strtotime($row['movement_date'])),
        'cancelled' => $row['cancelled_at'] !== null,
    ], $stmt->fetchAll());
};

echo json_encode([
    'ok' => true,
    'types' => array_values($types),
    'months' => array_values($months),
    'broken' => $read("AND kind = 'broken' AND cancelled_at IS NULL"),
    'movements' => $read(''),
]);
