<?php
require_once __DIR__ . '/../config/auth.php';

// 1. With an id: one sale and everything in it
if (isset($_GET['id'])) {
    $stmt = db()->prepare(
        'SELECT s.*, c.name AS customer, c.phone
         FROM sales s JOIN customers c ON c.id = s.customer_id
         WHERE s.id = ?'
    );
    $stmt->execute([$_GET['id']]);
    $row = $stmt->fetch();

    if (!$row) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'This sale does not exist.']);
        exit;
    }

    // the dates twice: like 2026-12-25 for the fields of a form, and like 25 Dec 2026 to read
    $sale = [
        'id' => $row['id'],
        'type' => $row['sale_type'],
        'date' => $row['sale_date'],
        'sold_on' => date('j M Y', strtotime($row['sale_date'])),
        'customer' => ['id' => $row['customer_id'], 'name' => $row['customer'], 'phone' => $row['phone']],
        'items' => [],
    ];

    // its lines, each one from one lot
    $stmt = db()->prepare(
        'SELECT si.id, si.lot_id, si.cartons, p.code AS product, v.name AS vessel, l.carton_kg
         FROM sale_items si
         JOIN stock_lots l ON l.id = si.lot_id
         JOIN products p ON p.id = l.product_id
         JOIN shipments sh ON sh.id = l.shipment_id
         JOIN vessels v ON v.id = sh.vessel_id
         WHERE si.sale_id = ?
         ORDER BY si.id'
    );
    $stmt->execute([$row['id']]);
    $items = [];
    foreach ($stmt->fetchAll() as $item) {
        $items[$item['id']] = [
            'id' => $item['id'],
            'lot' => $item['lot_id'],
            'product' => $item['product'],
            'vessel' => $item['vessel'],
            'kg' => (float) $item['carton_kg'],
            'cartons' => $item['cartons'],
            'tons' => round($item['cartons'] * $item['carton_kg'] / 1000, 1),
            'waiting' => $item['cartons'], // still to collect
            'pickups' => [],
        ];
    }

    // the cartons that left the rooms, under their line. An archived section says it: a new one may have its name now
    $stmt = db()->prepare(
        "SELECT pk.id, pk.sale_item_id, pk.pickup_date, pk.cartons, r.name AS room,
                CONCAT(rs.code, IF(rs.archived_at IS NULL, '', ' (archived)')) AS section
         FROM pickups pk
         JOIN sale_items si ON si.id = pk.sale_item_id
         JOIN room_sections rs ON rs.id = pk.section_id
         JOIN rooms r ON r.id = rs.room_id
         WHERE si.sale_id = ?
         ORDER BY pk.pickup_date, pk.id"
    );
    $stmt->execute([$row['id']]);
    foreach ($stmt->fetchAll() as $pickup) {
        $items[$pickup['sale_item_id']]['waiting'] -= $pickup['cartons'];
        $items[$pickup['sale_item_id']]['pickups'][] = [
            'id' => $pickup['id'],
            'date' => $pickup['pickup_date'],
            'collected_on' => date('j M Y', strtotime($pickup['pickup_date'])),
            'room' => $pickup['room'],
            'section' => $pickup['section'],
            'cartons' => $pickup['cartons'],
        ];
    }
    $sale['items'] = array_values($items);

    echo json_encode(['ok' => true, 'sale' => $sale]);
    exit;
}

// 2. No id: the list. find = a number (34, #34, Sale #34), or a part of the customer or of a vessel.
//    customer = the id of one customer. An empty filter lets everything pass
$find = trim($_GET['find'] ?? '');
$date = $_GET['date'] ?? '';
$customer = $_GET['customer'] ?? '';
$number = preg_match('/^(sale )?#?(\d+)$/i', $find, $part) ? $part[2] : 0;
$like = '%' . addcslashes($find, '%_\\') . '%';

$from = "FROM sales s
     JOIN customers c ON c.id = s.customer_id
     JOIN sale_items si ON si.sale_id = s.id
     JOIN stock_lots l ON l.id = si.lot_id
     WHERE (? = '' OR s.id = ? OR c.name LIKE ? OR s.id IN (
               SELECT i.sale_id FROM sale_items i
               JOIN stock_lots sl ON sl.id = i.lot_id
               JOIN shipments sh ON sh.id = sl.shipment_id
               JOIN vessels v ON v.id = sh.vessel_id
               WHERE v.name LIKE ?))
       AND (? = '' OR s.sale_date = ?)
       AND (? = '' OR s.customer_id = ?)";
$values = [$find, $number, $like, $like, $date, $date, $customer, $customer];

// 3. The total of all we found, also when they are more than the list shows
$stmt = db()->prepare(
    "SELECT COUNT(DISTINCT s.id) AS count, SUM(si.cartons) AS cartons, ROUND(SUM(si.cartons * l.carton_kg) / 1000, 1) AS tons $from"
);
$stmt->execute($values);
$total = $stmt->fetch();

// 4. The newest 200
$stmt = db()->prepare(
    "SELECT s.id, s.sale_date, c.name AS customer, SUM(si.cartons) AS cartons,
            ROUND(SUM(si.cartons * l.carton_kg) / 1000, 1) AS tons,
            (SELECT SUM(pk.cartons) FROM pickups pk
             JOIN sale_items i ON i.id = pk.sale_item_id
             WHERE i.sale_id = s.id) AS collected
     $from
     GROUP BY s.id, s.sale_date, c.name
     ORDER BY s.sale_date DESC, s.id DESC
     LIMIT 200"
);
$stmt->execute($values);

$sales = [];
foreach ($stmt->fetchAll() as $row) {
    $sales[] = [
        'id' => $row['id'],
        'customer' => $row['customer'],
        'sold_on' => date('j M Y', strtotime($row['sale_date'])),
        'cartons' => (int) $row['cartons'],
        'tons' => (float) $row['tons'],
        'waiting' => $row['cartons'] - $row['collected'], // still to collect
    ];
}

echo json_encode([
    'ok' => true,
    'total' => ['count' => $total['count'], 'cartons' => (int) $total['cartons'], 'tons' => (float) $total['tons']],
    'sales' => $sales,
]);
