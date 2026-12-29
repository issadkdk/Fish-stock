<?php
require_once __DIR__ . '/../config/auth.php';

$id = $_GET['id'] ?? null; // no id = all the customers

// 1. All the customers by name, and their cartons. bought = all of them, reserved and taken = from the reserved sales only.
//    One purchase = one sale. When all its cartons were corrected to 0, it does not count
$rows = db()->query(
    "SELECT c.id, c.name, c.phone,
            COUNT(DISTINCT IF(si.cartons > 0, s.id, NULL)) AS purchases,
            MAX(IF(si.cartons > 0, s.sale_date, NULL)) AS last_purchase,
            COALESCE(SUM(si.cartons), 0) AS bought,
            COALESCE(SUM(si.cartons * l.carton_kg), 0) AS kg,
            COALESCE(SUM(IF(s.sale_type = 'reserved', si.cartons, 0)), 0) AS reserved,
            COALESCE(SUM(IF(s.sale_type = 'reserved',
                (SELECT SUM(pk.cartons) FROM pickups pk WHERE pk.sale_item_id = si.id), 0)), 0) AS taken
     FROM customers c
     LEFT JOIN sales s ON s.customer_id = c.id
     LEFT JOIN sale_items si ON si.sale_id = s.id
     LEFT JOIN stock_lots l ON l.id = si.lot_id
     GROUP BY c.id, c.name, c.phone
     ORDER BY c.name, c.id"
)->fetchAll();

$customers = []; // the id of the customer => the customer
foreach ($rows as $row) {
    $customers[$row['id']] = [
        'id' => $row['id'],
        'name' => $row['name'],
        'phone' => $row['phone'],
        'purchases' => $row['purchases'],
        'last_purchase' => $row['last_purchase'] ? date('j M Y', strtotime($row['last_purchase'])) : null,
        'bought' => (int) $row['bought'],
        'tons' => round($row['kg'] / 1000, 5), // all the decimals, like on the PDF
        'reserved' => (int) $row['reserved'],
        'taken' => (int) $row['taken'],
        'left' => $row['reserved'] - $row['taken'], // his cartons that are still with us
    ];
}

// 2. The rank: the most purchases first, then the most cartons bought, then the name. They come by name already
$ranked = $customers;
usort($ranked, fn ($a, $b) => [$b['purchases'], $b['bought']] <=> [$a['purchases'], $a['bought']]);
foreach ($ranked as $index => $customer) $customers[$customer['id']]['rank'] = $index + 1;

if ($id === null) {
    echo json_encode(['ok' => true, 'customers' => array_values($customers)]);
    exit;
}

$customer = $customers[(int) $id] ?? null;
if (!$customer) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This customer does not exist.']);
    exit;
}

// 3. With an id: each time he took reserved cartons, the newest first. 0 = corrected, so we skip it.
//    An archived section says it: a new one may have its name now
$stmt = db()->prepare(
    "SELECT pk.id, pk.pickup_date, pk.cartons, s.id AS sale_id, p.code AS product, v.name AS vessel, l.carton_kg,
            r.name AS room, CONCAT(rs.code, IF(rs.archived_at IS NULL, '', ' (archived)')) AS section
     FROM pickups pk
     JOIN sale_items si ON si.id = pk.sale_item_id
     JOIN sales s ON s.id = si.sale_id
     JOIN stock_lots l ON l.id = si.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     JOIN room_sections rs ON rs.id = pk.section_id
     JOIN rooms r ON r.id = rs.room_id
     WHERE s.customer_id = ? AND s.sale_type = 'reserved' AND pk.cartons > 0
     ORDER BY pk.pickup_date DESC, pk.id DESC"
);
$stmt->execute([$customer['id']]);

$days = [];
foreach ($stmt->fetchAll() as $row) {
    $days[] = [
        'id' => $row['id'],
        'date' => date('j M Y', strtotime($row['pickup_date'])),
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'cartons' => $row['cartons'],
        'room' => $row['room'],
        'section' => $row['section'],
        'sale' => $row['sale_id'],
    ];
}

// 4. Every line he bought, the newest first
$stmt = db()->prepare(
    'SELECT si.id, si.cartons, s.id AS sale_id, s.sale_date, s.sale_type, p.code AS product, v.name AS vessel, l.carton_kg
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN stock_lots l ON l.id = si.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     WHERE s.customer_id = ? AND si.cartons > 0
     ORDER BY s.sale_date DESC, s.id DESC, si.id'
);
$stmt->execute([$customer['id']]);

$purchases = [];
foreach ($stmt->fetchAll() as $row) {
    $purchases[] = [
        'id' => $row['id'],
        'sale' => $row['sale_id'],
        'date' => date('j M Y', strtotime($row['sale_date'])),
        'type' => $row['sale_type'],
        'product' => $row['product'],
        'vessel' => $row['vessel'],
        'kg' => (float) $row['carton_kg'],
        'cartons' => $row['cartons'],
        'tons' => round($row['cartons'] * $row['carton_kg'] / 1000, 5), // all the decimals, like on his PDF
    ];
}

echo json_encode(['ok' => true, 'customer' => $customer, 'days' => $days, 'purchases' => $purchases]);
