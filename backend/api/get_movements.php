<?php
require_once __DIR__ . '/../config/auth.php';

// 1. The changes of one day, or of all the days
$date = $_GET['date'] ?? '';
$stmt = db()->prepare("SELECT COUNT(*) FROM stock_movements WHERE (? = '' OR movement_date = ?)");
$stmt->execute([$date, $date]);
$total = $stmt->fetchColumn();

// 2. The newest first. Without a day we read only the last 200.
//    An archived section says it: a new one may have its name now
$stmt = db()->prepare(
    "SELECT m.id, m.type, m.movement_date, m.cartons, m.reason, m.sale_item_id, m.pickup_id,
            COALESCE(m.old_cartons, cl.system_cartons) AS old_cartons,
            COALESCE(m.new_cartons, cl.counted_cartons) AS new_cartons,
            p.code AS product, v.name AS vessel, l.carton_kg, l.shipment_id, si.sale_id, c.name AS customer,
            CONCAT(fr.name, ', ', fs.code, IF(fs.archived_at IS NULL, '', ' (archived)')) AS from_section,
            CONCAT(tr.name, ', ', ts.code, IF(ts.archived_at IS NULL, '', ' (archived)')) AS to_section
     FROM stock_movements m
     JOIN stock_lots l ON l.id = m.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     LEFT JOIN room_sections fs ON fs.id = m.from_section_id
     LEFT JOIN rooms fr ON fr.id = fs.room_id
     LEFT JOIN room_sections ts ON ts.id = m.to_section_id
     LEFT JOIN rooms tr ON tr.id = ts.room_id
     LEFT JOIN stock_count_lines cl ON cl.id = m.count_line_id
     LEFT JOIN pickups pk ON pk.id = m.pickup_id
     LEFT JOIN sale_items si ON si.id = COALESCE(m.sale_item_id, pk.sale_item_id)
     LEFT JOIN sales s ON s.id = si.sale_id
     LEFT JOIN customers c ON c.id = s.customer_id
     WHERE (? = '' OR m.movement_date = ?)
     ORDER BY m.movement_date DESC, m.id DESC " . ($date === '' ? 'LIMIT 200' : '')
);
$stmt->execute([$date, $date]);

// 3. Put the changes in their day
$days = [];
foreach ($stmt->fetchAll() as $row) {
    $import = "Import #{$row['shipment_id']}";
    $sale = "Sale #{$row['sale_id']}, {$row['customer']}";

    // from where to where. Damage, count and fix have one place only
    $from = $row['from_section'] ?? $row['to_section'];
    $to = null;
    if ($row['type'] === 'in') [$from, $to] = [$import, $row['to_section']];
    elseif ($row['type'] === 'out') $to = $sale;
    elseif ($row['type'] === 'move') $to = $row['to_section'];
    elseif ($row['sale_item_id']) $from = "$sale, sold";
    elseif ($row['pickup_id']) $from = "$sale, collected from $from";
    elseif ($row['type'] === 'correction') $from = "$import, in $from";

    $day = $row['movement_date'];
    $days[$day]['date'] = date('j M Y', strtotime($day));
    $days[$day]['changes'][] = [
        'id' => $row['id'],
        'type' => $row['type'],
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'cartons' => $row['cartons'],
        'from' => $from,
        'to' => $to,
        'old' => $row['old_cartons'], // count and fix: the number before and after
        'new' => $row['new_cartons'],
        'reason' => $row['reason'],
    ];
}

echo json_encode(['ok' => true, 'total' => $total, 'days' => array_values($days)]);
