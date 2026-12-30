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

// 2. One room, its measures in meters and its last temperature
$stmt = db()->prepare(
    'SELECT r.id, r.name, r.width_m, r.length_m, r.height_m, r.door_m,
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

// 3. Its sections, by name: A, B ... Z, AA
$stmt = db()->prepare(
    'SELECT id, code, x_m, y_m, width_m, length_m FROM room_sections
     WHERE room_id = ? AND archived_at IS NULL
     ORDER BY LENGTH(code), code'
);
$stmt->execute([$room['id']]);

$sections = [];
foreach ($stmt->fetchAll() as $row) {
    $sections[$row['id']] = [
        'id' => $row['id'],
        'code' => $row['code'],
        'x' => (float) $row['x_m'], // from the left wall
        'y' => (float) $row['y_m'], // from the wall of the door
        'width' => (float) $row['width_m'],
        'length' => (float) $row['length_m'],
        'cartons' => 0,
        'lots' => [],
    ];
}

// 4. The products in each section, with all their details.
// in_rooms = this lot in all the rooms. cartons_left = to sell. The rest is sold, and waits for its customer
$stmt = db()->prepare(
    'SELECT ll.section_id, ll.cartons, l.id, l.carton_kg, l.cartons_left, p.code AS product, p.species,
            v.name AS vessel, s.id AS shipment, s.type, s.reference, s.arrival_date, s.production_date,
            s.expiry_date, DATEDIFF(s.expiry_date, CURDATE()) AS days_left,
            (SELECT SUM(a.cartons) FROM lot_locations a WHERE a.lot_id = l.id) AS in_rooms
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
        'group' => $row['species'] ?? '',
        'vessel' => $row['vessel'],
        'shipment' => $row['shipment'],
        'type' => $row['type'],
        'reference' => $row['reference'] ?? '',
        'kg' => (float) $row['carton_kg'],
        'cartons' => $row['cartons'],
        'in_rooms' => (int) $row['in_rooms'],
        'to_sell' => $row['cartons_left'],
        'arrival' => date('j M Y', strtotime($row['arrival_date'])),
        'production' => date('j M Y', strtotime($row['production_date'])),
        'expiry' => date('j M Y', strtotime($row['expiry_date'])),
        'production_date' => $row['production_date'], // the 2 dates again like 2026-12-25, to compare them
        'expiry_date' => $row['expiry_date'],
        'days_left' => $row['days_left'],
    ];
}

echo json_encode([
    'ok' => true,
    'room' => [
        'id' => $room['id'],
        'name' => $room['name'],
        'width' => (float) $room['width_m'],
        'length' => (float) $room['length_m'],
        'height' => (float) $room['height_m'],
        'door' => (float) $room['door_m'],
        'temp' => $room['temp'] === null ? null : (float) $room['temp'],
        'sections' => array_values($sections),
    ],
]);
