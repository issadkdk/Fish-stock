<?php
require_once __DIR__ . '/../config/auth.php';

// 1. ?date=2026-12-25 = this day only. Without it = today and the days before. It is a real day
$date = $_GET['date'] ?? date('Y-m-d');
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

if (!$isDate || $date > date('Y-m-d')) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day, today or before.']);
    exit;
}

// 2. Every day where something was done, the oldest first. The first line keeps the asked day in the list, also a quiet one.
//    fixed = found in a count, - missing in a count or damaged. A move and a correction only bring their day (0):
//    a move changes no number, and the new number of a correction is already in the day of the import, of the sale or of the pickup.
//    The pallets, the forklifts and the temperatures only bring their day too. section = which PDFs the day has
$stmt = db()->prepare(
    "SELECT day, SUM(came) AS came, SUM(sold) AS sold, SUM(collected) AS collected, SUM(fixed) AS fixed,
            GROUP_CONCAT(DISTINCT section) AS sections
     FROM (
         SELECT ? AS day, 0 AS came, 0 AS sold, 0 AS collected, 0 AS fixed, NULL AS section
         UNION ALL
         SELECT s.arrival_date, l.cartons_received, 0, 0, 0, 'fish'
         FROM stock_lots l JOIN shipments s ON s.id = l.shipment_id
         UNION ALL
         SELECT s.sale_date, 0, si.cartons, 0, 0, 'fish'
         FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE si.cartons > 0
         UNION ALL
         SELECT pk.pickup_date, 0, 0, pk.cartons, 0, 'fish'
         FROM pickups pk JOIN sale_items si ON si.id = pk.sale_item_id JOIN sales s ON s.id = si.sale_id
         WHERE s.sale_type = 'reserved' AND pk.cartons > 0
         UNION ALL
         SELECT movement_date, 0, 0, 0, IF(type IN ('move', 'correction'), 0, IF(to_section_id IS NULL, -cartons, cartons)), 'fish'
         FROM stock_movements WHERE type IN ('count_fix', 'damage', 'move', 'correction')
         UNION ALL
         SELECT movement_date, 0, 0, 0, 0, 'pallets'
         FROM pallet_movements WHERE cancelled_at IS NULL
         UNION ALL
         SELECT r.record_date, 0, 0, 0, 0, f.fuel
         FROM forklift_records r JOIN forklifts f ON f.id = r.forklift_id WHERE r.cancelled_at IS NULL
         UNION ALL
         SELECT r.fixed_on, 0, 0, 0, 0, f.fuel
         FROM forklift_records r JOIN forklifts f ON f.id = r.forklift_id WHERE r.cancelled_at IS NULL AND r.fixed_on IS NOT NULL
         UNION ALL
         SELECT DATE(reading_at), 0, 0, 0, 0, 'temperature'
         FROM room_temperatures
     ) changes
     WHERE day <= ?
     GROUP BY day
     ORDER BY day"
);
$stmt->execute([$date, $date]);

// 3. The company stock at the end of each day = the day before + in - sold + fixed
$days = [];
$closing = 0;
foreach ($stmt->fetchAll() as $row) {
    $closing += $row['came'] - $row['sold'] + $row['fixed'];
    $days[] = [
        'date' => $row['day'],
        'day' => date('j M Y', strtotime($row['day'])),
        'in' => (int) $row['came'],
        'sold' => (int) $row['sold'],
        'collected' => (int) $row['collected'],
        'fixed' => (int) $row['fixed'],
        'closing' => $closing,
        'sections' => $row['sections'] ? explode(',', $row['sections']) : [], // fish, pallets, diesel, gas, temperature
    ];
}

// 4. The newest first: the asked day alone, or the newest 60 days
$days = array_slice(array_reverse($days), 0, isset($_GET['date']) ? 1 : 60);

echo json_encode(['ok' => true, 'days' => $days]);
