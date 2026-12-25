<?php
require_once __DIR__ . '/../config/auth.php';

// 1. The day we ask about. A date is like 2026-12-25, and it is a real day
$date = $_GET['date'] ?? '';
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

if (!$isDate || $date > date('Y-m-d')) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day, today or before.']);
    exit;
}

// 2. The numbers at the end of that day. A number that was fixed later is right here from its own day:
//    the day of the import, of the sale or of the pickup
//    cartons   = the cartons that arrived, + found in a count, - missing in a count or damaged
//    sold      = the sales until that day
//    collected = the pickups until that day
$stmt = db()->prepare(
    "SELECT l.id, p.code AS product, v.name AS vessel, l.carton_kg, l.shipment_id,
            l.cartons_received + COALESCE((
                SELECT SUM(IF(m.to_section_id IS NULL, -m.cartons, m.cartons)) FROM stock_movements m
                WHERE m.lot_id = l.id AND m.type IN ('count_fix', 'damage') AND m.movement_date <= ?
            ), 0) AS cartons,
            COALESCE((
                SELECT SUM(si.cartons) FROM sale_items si JOIN sales s ON s.id = si.sale_id
                WHERE si.lot_id = l.id AND s.sale_date <= ?
            ), 0) AS sold,
            COALESCE((
                SELECT SUM(pk.cartons) FROM pickups pk JOIN sale_items si ON si.id = pk.sale_item_id
                WHERE si.lot_id = l.id AND pk.pickup_date <= ?
            ), 0) AS collected
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     WHERE sh.arrival_date <= ?
     ORDER BY p.code, l.carton_kg, sh.arrival_date, l.id"
);
$stmt->execute([$date, $date, $date, $date]);

$lots = [];
foreach ($stmt->fetchAll() as $row) {
    $inRooms = $row['cartons'] - $row['collected'];
    $toSell = $row['cartons'] - $row['sold'];
    if (!$inRooms && !$toSell) continue; // all of it left before that day

    $lots[] = [
        'id' => $row['id'],
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'import' => $row['shipment_id'],
        'in_rooms' => $inRooms,
        'to_sell' => $toSell,
    ];
}

echo json_encode(['ok' => true, 'lots' => $lots]);
