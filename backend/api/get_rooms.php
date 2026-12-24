<?php
require_once __DIR__ . '/../config/auth.php';

// 1. No id: the names of all the rooms, for the menu
if (!isset($_GET['id'])) {
    $rooms = db()->query('SELECT id, name FROM rooms WHERE archived_at IS NULL ORDER BY name')->fetchAll();
    $archived = db()->query(
        'SELECT r.id, r.name, COUNT(s.id) AS sections
         FROM rooms r
         LEFT JOIN room_sections s ON s.room_id = r.id AND s.archived_at IS NULL
         WHERE r.archived_at IS NOT NULL
         GROUP BY r.id, r.name
         ORDER BY r.name'
    )->fetchAll();

    echo json_encode(['ok' => true, 'rooms' => $rooms, 'archived' => $archived]);
    exit;
}

// 2. One room and its last temperature
$stmt = db()->prepare(
    'SELECT r.id, r.name,
            (SELECT t.temp_c FROM room_temperatures t
             WHERE t.room_id = r.id ORDER BY t.reading_at DESC, t.id DESC LIMIT 1) AS temp
     FROM rooms r
     WHERE r.id = ? AND r.archived_at IS NULL'
);
$stmt->execute([$_GET['id']]);
$room = $stmt->fetch();

if (!$room) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This room does not exist, or it is archived.']);
    exit;
}

// 3. Its sections: row 1 first, then row 2
$stmt = db()->prepare(
    'SELECT id, code, pos_row, pos_col FROM room_sections
     WHERE room_id = ? AND archived_at IS NULL
     ORDER BY pos_row, pos_col'
);
$stmt->execute([$room['id']]);

$sections = [];
foreach ($stmt->fetchAll() as $row) {
    $sections[$row['id']] = [
        'id' => $row['id'],
        'code' => $row['code'],
        'row' => $row['pos_row'],
        'col' => $row['pos_col'],
        'cartons' => 0,
        'lots' => [],
    ];
}

// 4. The products in each section
$stmt = db()->prepare(
    'SELECT ll.section_id, ll.cartons, l.id, l.carton_kg, p.code AS product, v.name AS vessel,
            s.expiry_date, DATEDIFF(s.expiry_date, CURDATE()) AS days_left
     FROM lot_locations ll
     JOIN room_sections rs ON rs.id = ll.section_id
     JOIN stock_lots l ON l.id = ll.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments s ON s.id = l.shipment_id
     JOIN vessels v ON v.id = s.vessel_id
     WHERE rs.room_id = ? AND rs.archived_at IS NULL AND ll.cartons > 0
     ORDER BY p.code, s.expiry_date, l.id'
);
$stmt->execute([$room['id']]);

foreach ($stmt->fetchAll() as $row) {
    $sections[$row['section_id']]['cartons'] += $row['cartons'];
    $sections[$row['section_id']]['lots'][] = [
        'id' => $row['id'],
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'cartons' => $row['cartons'],
        'expiry' => date('j M Y', strtotime($row['expiry_date'])),
        'days_left' => $row['days_left'],
    ];
}

echo json_encode([
    'ok' => true,
    'room' => [
        'id' => $room['id'],
        'name' => $room['name'],
        'temp' => $room['temp'] === null ? null : (float) $room['temp'],
        'sections' => array_values($sections),
    ],
]);
