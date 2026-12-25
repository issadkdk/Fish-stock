<?php
require_once __DIR__ . '/../config/auth.php';

// 1. With an id: one import and everything in it. in_rooms = to sell + reserved and not collected yet
if (isset($_GET['id'])) {
    $stmt = db()->prepare(
        'SELECT s.*, v.name AS vessel, DATEDIFF(s.expiry_date, CURDATE()) AS days_left
         FROM shipments s JOIN vessels v ON v.id = s.vessel_id
         WHERE s.id = ?'
    );
    $stmt->execute([$_GET['id']]);
    $row = $stmt->fetch();

    if (!$row) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'This import does not exist.']);
        exit;
    }

    // the dates twice: like 2026-12-25 for the fields of a form, and like 25 Dec 2026 to read
    $shipment = [
        'id' => $row['id'],
        'type' => $row['type'],
        'reference' => $row['reference'],
        'vessel' => ['id' => $row['vessel_id'], 'name' => $row['vessel']],
        'arrival' => $row['arrival_date'],
        'production' => $row['production_date'],
        'expiry' => $row['expiry_date'],
        'arrived_on' => date('j M Y', strtotime($row['arrival_date'])),
        'produced_on' => date('j M Y', strtotime($row['production_date'])),
        'expires_on' => date('j M Y', strtotime($row['expiry_date'])),
        'days_left' => $row['days_left'],
        'in_rooms' => 0,
        'lots' => [],
    ];

    $stmt = db()->prepare(
        'SELECT l.id, l.carton_kg, l.cartons_received, l.cartons_left, p.id AS product_id, p.code, p.species,
                (SELECT SUM(si.cartons) FROM sale_items si WHERE si.lot_id = l.id) AS sold,
                (SELECT SUM(ll.cartons) FROM lot_locations ll WHERE ll.lot_id = l.id) AS in_rooms
         FROM stock_lots l JOIN products p ON p.id = l.product_id
         WHERE l.shipment_id = ?
         ORDER BY l.id'
    );
    $stmt->execute([$row['id']]);
    foreach ($stmt->fetchAll() as $lot) {
        $shipment['in_rooms'] += (int) $lot['in_rooms'];
        $shipment['lots'][] = [
            'id' => $lot['id'],
            'product' => ['id' => $lot['product_id'], 'code' => $lot['code'], 'group' => $lot['species'] ?? ''],
            'kg' => (float) $lot['carton_kg'],
            'received' => $lot['cartons_received'],
            'sold' => (int) $lot['sold'],
            'left' => $lot['cartons_left'], // to sell
        ];
    }

    echo json_encode(['ok' => true, 'shipment' => $shipment]);
    exit;
}

// 2. No id: the list. find = a number (12, #12, Import #12), or a part of the vessel or of the reference.
//    An empty filter lets everything pass
$find = trim($_GET['find'] ?? '');
$date = $_GET['date'] ?? '';
$number = preg_match('/^(import )?#?(\d+)$/i', $find, $part) ? $part[2] : 0;
$like = '%' . addcslashes($find, '%_\\') . '%';

$from = "FROM shipments s
     JOIN vessels v ON v.id = s.vessel_id
     JOIN stock_lots l ON l.shipment_id = s.id
     WHERE (? = '' OR s.id = ? OR v.name LIKE ? OR s.reference LIKE ?)
       AND (? = '' OR s.arrival_date = ?)";
$values = [$find, $number, $like, $like, $date, $date];

// 3. The total of all we found, also when they are more than the list shows
$stmt = db()->prepare(
    "SELECT COUNT(DISTINCT s.id) AS count, SUM(l.cartons_received) AS cartons,
            ROUND(SUM(l.cartons_received * l.carton_kg) / 1000, 1) AS tons $from"
);
$stmt->execute($values);
$total = $stmt->fetch();

// 4. The newest 200
$stmt = db()->prepare(
    "SELECT s.id, s.type, s.arrival_date, v.name AS vessel, SUM(l.cartons_received) AS cartons,
            ROUND(SUM(l.cartons_received * l.carton_kg) / 1000, 1) AS tons
     $from
     GROUP BY s.id, s.type, s.arrival_date, v.name
     ORDER BY s.arrival_date DESC, s.id DESC
     LIMIT 200"
);
$stmt->execute($values);

$shipments = [];
foreach ($stmt->fetchAll() as $row) {
    $shipments[] = [
        'id' => $row['id'],
        'type' => $row['type'],
        'vessel' => $row['vessel'],
        'arrived_on' => date('j M Y', strtotime($row['arrival_date'])),
        'cartons' => (int) $row['cartons'],
        'tons' => (float) $row['tons'],
    ];
}

echo json_encode([
    'ok' => true,
    'total' => ['count' => $total['count'], 'cartons' => (int) $total['cartons'], 'tons' => (float) $total['tons']],
    'shipments' => $shipments,
]);
