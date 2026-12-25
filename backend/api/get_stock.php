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

// 2. The numbers at the end of that day, from the changes until that day.
//    A change into a section is more, a change out of a section is fewer, a move is both.
//    in_rooms = all the changes together
//    bought   = without the pickups: the cartons we had to sell, before any sale
//    sold     = the sales until that day. A line that was fixed after it counts like it was on that day
$stmt = db()->prepare(
    'SELECT l.id, p.code AS product, v.name AS vessel, l.carton_kg, l.shipment_id,
            m.in_rooms, m.bought - COALESCE(x.sold, 0) AS to_sell
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     JOIN (
         SELECT lot_id, SUM(more - fewer) AS in_rooms, SUM(IF(pickup_id IS NULL, more - fewer, 0)) AS bought
         FROM (
             SELECT lot_id, pickup_id, IF(to_section_id IS NULL, 0, cartons) AS more,
                    IF(from_section_id IS NULL, 0, cartons) AS fewer
             FROM stock_movements WHERE movement_date <= ?
         ) changes
         GROUP BY lot_id
     ) m ON m.lot_id = l.id
     LEFT JOIN (
         SELECT si.lot_id, SUM(si.cartons - COALESCE(f.later, 0)) AS sold
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         LEFT JOIN (
             SELECT sale_item_id, SUM(new_cartons - old_cartons) AS later
             FROM stock_movements WHERE sale_item_id IS NOT NULL AND movement_date > ?
             GROUP BY sale_item_id
         ) f ON f.sale_item_id = si.id
         WHERE s.sale_date <= ?
         GROUP BY si.lot_id
     ) x ON x.lot_id = l.id
     ORDER BY p.code, l.carton_kg, sh.arrival_date, l.id'
);
$stmt->execute([$date, $date, $date]);

$lots = [];
foreach ($stmt->fetchAll() as $row) {
    $inRooms = (int) $row['in_rooms'];
    $toSell = (int) $row['to_sell'];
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
