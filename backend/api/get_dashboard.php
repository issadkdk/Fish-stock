<?php
require_once __DIR__ . '/../config/auth.php';

// 1. Current stock: every lot that still has cartons, nearest expiry first
$lots = db()->query(
    'SELECT l.id, p.code AS product, v.name AS vessel, l.carton_kg, l.cartons_left,
            s.expiry_date, DATEDIFF(s.expiry_date, CURDATE()) AS days_left
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments s ON s.id = l.shipment_id
     JOIN vessels v ON v.id = s.vessel_id
     WHERE l.cartons_left > 0
     ORDER BY s.expiry_date, l.id'
)->fetchAll();

// 2. The numbers of the 4 cards, counted from the same lots
$stats = ['cartons' => 0, 'tons' => 0, 'reserved' => 0, 'near' => 0, 'expired' => 0];
$stock = [];
foreach ($lots as $lot) {
    $cartons = $lot['cartons_left'];
    $tons = $cartons * $lot['carton_kg'] / 1000;
    $days = $lot['days_left'];

    $stats['cartons'] += $cartons;
    $stats['tons'] += $tons;
    if ($days < 0) $stats['expired'] += $cartons;
    elseif ($days <= 90) $stats['near'] += $cartons;

    $stock[] = [
        'id' => $lot['id'],
        'product' => $lot['product'],
        'vessel' => $lot['vessel'],
        'kg' => (float) $lot['carton_kg'],
        'cartons' => $cartons,
        'tons' => $tons,
        'expiry' => date('j M Y', strtotime($lot['expiry_date'])),
        'days_left' => $days,
    ];
}
$stats['tons'] = round($stats['tons'], 1);

// 3. Reserved cartons the customers have not collected yet
$rows = db()->query(
    "SELECT si.id, c.name AS customer, p.code AS product,
            si.cartons - COALESCE((SELECT SUM(pk.cartons) FROM pickups pk WHERE pk.sale_item_id = si.id), 0) AS waiting
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN customers c ON c.id = s.customer_id
     JOIN stock_lots l ON l.id = si.lot_id
     JOIN products p ON p.id = l.product_id
     WHERE s.sale_type = 'reserved'
     HAVING waiting > 0
     ORDER BY s.sale_date, si.id"
)->fetchAll();

$pickups = [];
foreach ($rows as $row) {
    $waiting = (int) $row['waiting'];
    $stats['reserved'] += $waiting;
    $pickups[] = ['id' => $row['id'], 'customer' => $row['customer'], 'product' => $row['product'], 'cartons' => $waiting];
}

// 4. Rooms: cartons inside now + the last temperature
$rows = db()->query(
    'SELECT r.id, r.name,
            (SELECT SUM(ll.cartons) FROM lot_locations ll
             JOIN room_sections rs ON rs.id = ll.section_id
             WHERE rs.room_id = r.id) AS cartons,
            (SELECT t.temp_c FROM room_temperatures t
             WHERE t.room_id = r.id ORDER BY t.reading_at DESC, t.id DESC LIMIT 1) AS temp
     FROM rooms r
     WHERE r.archived_at IS NULL
     ORDER BY r.name'
)->fetchAll();

$rooms = [];
foreach ($rows as $row) {
    $rooms[] = [
        'id' => $row['id'],
        'name' => $row['name'],
        'cartons' => (int) $row['cartons'],
        'temp' => $row['temp'] === null ? null : (float) $row['temp'],
    ];
}

// 5. Imported and sold in the last 6 months (opening stock is not an import)
$imported = db()->prepare(
    "SELECT SUM(l.cartons_received) FROM stock_lots l
     JOIN shipments s ON s.id = l.shipment_id
     WHERE s.type <> 'opening' AND s.arrival_date LIKE ?"
);
$sold = db()->prepare(
    'SELECT SUM(si.cartons) FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE s.sale_date LIKE ?'
);

$months = [];
for ($i = 5; $i >= 0; $i--) {
    $day = strtotime("first day of -$i month"); // -0 is this month
    $imported->execute([date('Y-m', $day) . '%']);
    $sold->execute([date('Y-m', $day) . '%']);
    $months[] = [
        'name' => date('M', $day),
        'imported' => (int) $imported->fetchColumn(),
        'sold' => (int) $sold->fetchColumn(),
    ];
}

echo json_encode([
    'ok' => true,
    'today' => date('l, j F Y'),
    'stats' => $stats,
    'months' => $months,
    'rooms' => $rooms,
    'lots' => $stock,
    'pickups' => $pickups,
]);
