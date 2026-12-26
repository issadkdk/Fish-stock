<?php
require_once __DIR__ . '/../config/auth.php';

// 1. No id: the last saved counts. A count that was opened and never saved has no lines, so it is not here
if (!isset($_GET['id'])) {
    $rows = db()->query(
        'SELECT c.id, c.count_date, r.name AS room, COUNT(*) AS counted,
                SUM(cl.counted_cartons <> cl.system_cartons) AS fixed,
                SUM(cl.counted_cartons - cl.system_cartons) AS difference
         FROM stock_counts c
         JOIN stock_count_lines cl ON cl.count_id = c.id
         LEFT JOIN rooms r ON r.id = c.room_id
         GROUP BY c.id, c.count_date, r.name
         ORDER BY c.id DESC
         LIMIT 20'
    )->fetchAll();

    $counts = [];
    foreach ($rows as $row) {
        $counts[] = [
            'id' => $row['id'],
            'date' => date('j M Y', strtotime($row['count_date'])),
            'room' => $row['room'], // null = the whole store
            'counted' => $row['counted'],
            'fixed' => (int) $row['fixed'],
            'difference' => (int) $row['difference'],
        ];
    }

    echo json_encode(['ok' => true, 'counts' => $counts]);
    exit;
}

// 2. One open count
$stmt = db()->prepare(
    'SELECT c.id, c.room_id, c.created_at, r.name AS room
     FROM stock_counts c LEFT JOIN rooms r ON r.id = c.room_id
     WHERE c.id = ?'
);
$stmt->execute([$_GET['id']]);
$count = $stmt->fetch();

if (!$count) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This count does not exist.']);
    exit;
}

// 3. The sections to count, the empty ones too. No room = the whole store
$stmt = db()->prepare(
    'SELECT r.id AS room_id, r.name, s.id, s.code
     FROM room_sections s JOIN rooms r ON r.id = s.room_id
     WHERE s.archived_at IS NULL AND r.archived_at IS NULL AND r.id = COALESCE(?, r.id)
     ORDER BY r.name, LENGTH(s.code), s.code'
);
$stmt->execute([$count['room_id']]);

$rooms = [];
foreach ($stmt->fetchAll() as $row) {
    $rooms[$row['room_id']] ??= ['id' => $row['room_id'], 'name' => $row['name'], 'sections' => []];
    $rooms[$row['room_id']]['sections'][] = ['id' => $row['id'], 'code' => $row['code']];
}

// 4. What the system shows in them now: one line for each product in each section
$stmt = db()->prepare(
    'SELECT ll.section_id AS section, ll.lot_id AS lot, ll.cartons
     FROM lot_locations ll
     JOIN room_sections s ON s.id = ll.section_id
     JOIN stock_lots l ON l.id = ll.lot_id
     JOIN products p ON p.id = l.product_id
     WHERE ll.cartons > 0 AND s.room_id = COALESCE(?, s.room_id)
     ORDER BY p.code, l.id'
);
$stmt->execute([$count['room_id']]);
$lines = $stmt->fetchAll();

// 5. All the lots we ever had: we can find one of them where the system shows none
$rows = db()->query(
    'SELECT l.id, p.code AS product, v.name AS vessel, l.carton_kg, s.expiry_date
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments s ON s.id = l.shipment_id
     JOIN vessels v ON v.id = s.vessel_id
     ORDER BY p.code, s.expiry_date, l.id'
)->fetchAll();

$lots = [];
foreach ($rows as $row) {
    $lots[] = [
        'id' => $row['id'],
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'expiry' => date('j M Y', strtotime($row['expiry_date'])),
    ];
}

echo json_encode([
    'ok' => true,
    'id' => $count['id'],
    'room' => $count['room'],
    'start' => date('H:i', strtotime($count['created_at'])),
    'rooms' => array_values($rooms),
    'lines' => $lines,
    'lots' => $lots,
]);
