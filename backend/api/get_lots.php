<?php
require_once __DIR__ . '/../config/auth.php';

// 1. Every lot with every section where it has cartons, the oldest arrival first
$rows = db()->query(
    'SELECT l.id, p.code AS product, p.species, v.name AS vessel, l.carton_kg, l.cartons_left,
            s.arrival_date, s.production_date, s.expiry_date, DATEDIFF(s.expiry_date, CURDATE()) AS days_left,
            r.id AS room_id, r.name AS room, rs.id AS section_id, rs.code AS section, ll.cartons
     FROM lot_locations ll
     JOIN stock_lots l ON l.id = ll.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments s ON s.id = l.shipment_id
     JOIN vessels v ON v.id = s.vessel_id
     JOIN room_sections rs ON rs.id = ll.section_id
     JOIN rooms r ON r.id = rs.room_id
     WHERE ll.cartons > 0
     ORDER BY s.arrival_date, l.id, r.name, LENGTH(rs.code), rs.code'
)->fetchAll();

// 2. Put the sections in their room, and the rooms in their lot
$lots = [];
foreach ($rows as $row) {
    $id = $row['id'];
    $room = $row['room_id'];
    $lots[$id] ??= [
        'id' => $id,
        'product' => $row['product'],
        'group' => $row['species'] ?? '',
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'cartons' => $row['cartons_left'], // to sell
        'arrival' => date('j M Y', strtotime($row['arrival_date'])),
        'production' => date('j M Y', strtotime($row['production_date'])),
        'expiry' => date('j M Y', strtotime($row['expiry_date'])),
        'days_left' => $row['days_left'],
        'rooms' => [],
    ];
    $lots[$id]['rooms'][$room] ??= ['id' => $room, 'name' => $row['room'], 'sections' => []];
    $lots[$id]['rooms'][$room]['sections'][] = [
        'id' => $row['section_id'],
        'code' => $row['section'],
        'cartons' => $row['cartons'],
    ];
}

// 3. array_values: React needs lists, without the ids as keys
foreach ($lots as $id => $lot) $lots[$id]['rooms'] = array_values($lot['rooms']);

echo json_encode(['ok' => true, 'lots' => array_values($lots)]);
