<?php
require_once __DIR__ . '/../config/auth.php';

// 1. Where the cartons of each lot are now: lot id => its rooms with their sections
$rows = db()->query(
    'SELECT ll.lot_id, ll.cartons, s.id AS section_id, s.code, r.id AS room_id, r.name
     FROM lot_locations ll
     JOIN room_sections s ON s.id = ll.section_id
     JOIN rooms r ON r.id = s.room_id
     WHERE ll.cartons > 0
     ORDER BY r.name, LENGTH(s.code), s.code'
)->fetchAll();

$rooms = [];
foreach ($rows as $row) {
    $lot = $row['lot_id'];
    $room = $row['room_id'];
    $rooms[$lot][$room] ??= ['id' => $room, 'name' => $row['name'], 'sections' => []];
    $rooms[$lot][$room]['sections'][] = [
        'id' => $row['section_id'],
        'code' => $row['code'],
        'cartons' => $row['cartons'],
    ];
}

// 2. The reserved lines that still have cartons to collect
$rows = db()->query(
    "SELECT si.id, si.lot_id, si.cartons, s.id AS sale_id, s.sale_date,
            c.id AS customer_id, c.name AS customer, c.phone,
            p.code AS product, v.name AS vessel, l.carton_kg,
            DATEDIFF(sh.expiry_date, CURDATE()) AS days_left,
            si.cartons - COALESCE((SELECT SUM(pk.cartons) FROM pickups pk WHERE pk.sale_item_id = si.id), 0) AS waiting
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN customers c ON c.id = s.customer_id
     JOIN stock_lots l ON l.id = si.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     WHERE s.sale_type = 'reserved'
     HAVING waiting > 0
     ORDER BY c.name, c.id, s.sale_date, si.id"
)->fetchAll();

// 3. Put the lines under their customer
$customers = [];
foreach ($rows as $row) {
    $id = $row['customer_id'];
    $left = (int) $row['waiting'];
    $customers[$id] ??= ['id' => $id, 'name' => $row['customer'], 'phone' => $row['phone'], 'left' => 0, 'items' => []];
    $customers[$id]['left'] += $left;
    $customers[$id]['items'][] = [
        'id' => $row['id'],
        'sale' => $row['sale_id'],
        'date' => $row['sale_date'],
        'sold_on' => date('j M Y', strtotime($row['sale_date'])),
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'days_left' => $row['days_left'],
        'cartons' => $row['cartons'],
        'left' => $left,
        'rooms' => array_values($rooms[$row['lot_id']] ?? []),
    ];
}

echo json_encode(['ok' => true, 'customers' => array_values($customers)]);
