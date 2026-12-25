<?php
require_once __DIR__ . '/../config/auth.php';

// The rule that is always true, for each lot:
// the cartons in all the sections = the cartons to sell + the reserved cartons that are not collected yet.
// Here we only look. Nothing changes
$rows = db()->query(
    'SELECT l.id, p.code AS product, v.name AS vessel, l.carton_kg, l.shipment_id, l.cartons_left,
            COALESCE((SELECT SUM(ll.cartons) FROM lot_locations ll WHERE ll.lot_id = l.id), 0) AS in_rooms,
            COALESCE((SELECT SUM(si.cartons) FROM sale_items si WHERE si.lot_id = l.id), 0) AS sold,
            COALESCE((SELECT SUM(pk.cartons) FROM pickups pk
                      JOIN sale_items si ON si.id = pk.sale_item_id
                      WHERE si.lot_id = l.id), 0) AS collected
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments s ON s.id = l.shipment_id
     JOIN vessels v ON v.id = s.vessel_id
     ORDER BY p.code, l.id'
)->fetchAll();

$wrong = [];
foreach ($rows as $row) {
    $reserved = $row['sold'] - $row['collected'];
    $difference = $row['in_rooms'] - ($row['cartons_left'] + $reserved);
    if ($difference === 0) continue;

    $wrong[] = [
        'id' => $row['id'],
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'import' => $row['shipment_id'],
        'in_rooms' => (int) $row['in_rooms'],
        'to_sell' => $row['cartons_left'],
        'reserved' => $reserved,
        'difference' => $difference, // 5 = five too many in the rooms, -5 = five are missing
    ];
}

echo json_encode(['ok' => true, 'lots' => count($rows), 'wrong' => $wrong]);
