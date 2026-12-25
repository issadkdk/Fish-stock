<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. Every lot that has cartons in the rooms, in the same order as the dashboard.
//    A lot that is sold out but still waiting for its customer is in the rooms too
$lots = db()->query(
    "SELECT v.name AS vessel, p.code AS product, COALESCE(NULLIF(p.species, ''), p.code) AS product_group,
            l.carton_kg, l.cartons_left AS to_sell, l.cartons_left * l.carton_kg AS kg_to_sell,
            (SELECT SUM(ll.cartons) FROM lot_locations ll WHERE ll.lot_id = l.id) AS in_rooms
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments s ON s.id = l.shipment_id
     JOIN vessels v ON v.id = s.vessel_id
     HAVING in_rooms > 0
     ORDER BY product_group, l.carton_kg, s.expiry_date, l.id"
)->fetchAll();
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. How we write a text (nobody can put HTML in the page), a number like 1,240 or 67.5,
//    and tons with all their decimals, so the lines and their total always agree
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value, $decimals = 2) => rtrim(rtrim(number_format($value, $decimals), '0'), '.');
$tons = fn ($kg) => $number($kg / 1000, 5);

// 3. One line of the table. A lot and a grey total are written in the same way
$row = fn ($line, $class = '') => "<tr class=\"$class\">
    <td>{$text($line['vessel'])}</td>
    <td>{$text($line['product'])}</td>
    <td>{$number($line['carton_kg'])}</td>
    <td>{$number($line['in_rooms'])}</td>
    <td>{$number($line['to_sell'])}</td>
    <td>{$tons($line['kg_to_sell'])}</td>
</tr>";

// 4. The lines, with one total for each product group and carton weight, and one for all the stock
$groups = [];
$all = ['in_rooms' => 0, 'to_sell' => 0, 'kg_to_sell' => 0];
foreach ($lots as $lot) {
    $key = mb_strtolower($lot['product_group']) . ' ' . $lot['carton_kg'];
    $groups[$key] ??= ['vessel' => 'Total', 'product' => $lot['product_group'], 'carton_kg' => $lot['carton_kg'],
        'in_rooms' => 0, 'to_sell' => 0, 'kg_to_sell' => 0, 'lots' => ''];
    $groups[$key]['lots'] .= $row($lot);
    foreach (['in_rooms', 'to_sell', 'kg_to_sell'] as $name) {
        $groups[$key][$name] += $lot[$name];
        $all[$name] += $lot[$name];
    }
}

$rows = '';
foreach ($groups as $group) {
    $rows .= $group['lots'] . $row($group, 'group');
}
$rows .= $lots
    ? "<tr class=\"total\"><td>Total</td><td>All products</td><td></td>
       <td>{$number($all['in_rooms'])}</td><td>{$number($all['to_sell'])}</td><td>{$tons($all['kg_to_sell'])}</td></tr>"
    : '<tr><td colspan="6">The stock is empty.</td></tr>';

// 5. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$now = date('j M Y, H:i');

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Current stock</title>
<style>
    @page { margin: 44px 48px; }
    body { font-family: Helvetica, 'DejaVu Sans'; font-size: 13px; color: #14171c; }
    table { width: 100%; border-collapse: collapse; }
    td, th { vertical-align: top; text-align: left; }
    small { font-size: 11px; color: #3f4a5e; }
    .company td { padding-bottom: 16px; vertical-align: middle; border-bottom: 3px solid #2b6cd4; }
    .company .logo { width: 1px; padding-right: 14px; }
    .company img { display: block; max-width: 260px; max-height: 52px; }
    .company b { font-size: 21px; }
    .company .contact { font-size: 11px; text-align: right; color: #3f4a5e; }
    h1 { margin: 26px 0 4px; font-size: 30px; }
    .day { margin: 0 0 24px; font-size: 15px; }
    .lines th { padding: 9px 10px; text-align: right; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 10px; text-align: right; border-bottom: 1px solid #c5dafa; }
    .lines th:first-child, .lines th:nth-child(2) { text-align: left; }
    .lines td:first-child, .lines td:nth-child(2) { text-align: left; }
    .lines .group td { font-weight: bold; background: #e3e5e9; }
    .lines .total td { font-size: 15px; font-weight: bold; background: #e8f0fd; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Current stock</h1>
    <p class="day">$now</p>

    <table class="lines">
        <thead><tr><th>Vessel</th><th>Product</th><th>Carton kg</th><th>In rooms</th><th>To sell</th><th>Tons to sell</th></tr></thead>
        <tbody>$rows</tbody>
    </table>
</body>
</html>
HTML;

// 6. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream('stock-' . date('Y-m-d') . '.pdf', ['Attachment' => false]);
