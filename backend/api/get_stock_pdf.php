<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. Every lot that has cartons in the rooms, in the order it was entered (lot id).
//    Qty = the cartons in the rooms now. A lot that is sold out but still waiting for its customer is in the rooms too
$lots = db()->query(
    "SELECT v.name AS vessel, p.code AS product, COALESCE(NULLIF(p.species, ''), p.code) AS species, l.carton_kg,
            (SELECT SUM(ll.cartons) FROM lot_locations ll WHERE ll.lot_id = l.id) AS in_rooms
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments s ON s.id = l.shipment_id
     JOIN vessels v ON v.id = s.vessel_id
     HAVING in_rooms > 0
     ORDER BY l.id"
)->fetchAll();
$company = db()->query('SELECT name FROM company')->fetch();

// 2. How we write a text (nobody can put HTML in the page), a whole number, a kg (20, 22.5), and MT with 2 decimals
$text = fn ($value) => htmlspecialchars($value ?? '');
$int = fn ($value) => number_format($value, 0, '.', '');
$kgs = fn ($value) => rtrim(rtrim(number_format($value, 2, '.', ''), '0'), '.');
$mt = fn ($kg) => number_format($kg / 1000, 2, '.', '');

// 3. Group the lines by species and carton kg, in the order the groups first appear (not alphabetical)
$groups = [];
$order = [];
foreach ($lots as $lot) {
    $key = mb_strtolower($lot['species']) . '|' . $lot['carton_kg'];
    if (!isset($groups[$key])) {
        $groups[$key] = ['lines' => [], 'qty' => 0];
        $order[] = $key;
    }
    $groups[$key]['lines'][] = $lot;
    $groups[$key]['qty'] += (int) $lot['in_rooms'];
}

// 4. The lines. A group with more than one line gets one grey TOTAL (CTNS) box beside all its lines
$rows = '';
$allQty = 0;
$allKg = 0;
foreach ($order as $key) {
    $group = $groups[$key];
    $count = count($group['lines']);
    foreach ($group['lines'] as $i => $lot) {
        $qty = (int) $lot['in_rooms'];
        $allQty += $qty;
        $allKg += $qty * $lot['carton_kg'];
        $rows .= "<tr>
            <td>{$text($lot['vessel'])}</td>
            <td>{$text($lot['product'])}</td>
            <td>{$kgs($lot['carton_kg'])}</td>
            <td>{$int($qty)}</td>";
        if ($i === 0) {
            $rows .= $count > 1
                ? "<td rowspan=\"$count\" class=\"total\">{$int($group['qty'])}</td>"
                : '<td></td>';
        }
        $rows .= "<td>{$mt($qty * $lot['carton_kg'])}</td></tr>";
    }
}

// 5. The page: the company name and today in the first line, then the columns, the lines and one grand total
$title = 'Opening Stock of ' . $text($company['name'] ?? '') . ' as on';
$date = date('j-M-y');
$body = $lots
    ? "$rows\n<tr class=\"grand\"><td colspan=\"3\">TOTAL</td><td>{$int($allQty)}</td><td></td><td>{$mt($allKg)}</td></tr>"
    : '<tr><td colspan="6">The stock is empty.</td></tr>';

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Stock</title>
<style>
    @page { margin: 34px 30px; }
    body { font-family: Helvetica, 'DejaVu Sans'; font-size: 11px; color: #14171c; }
    table { width: 100%; border-collapse: collapse; }
    td { border: 1px solid #14171c; padding: 5px 6px; text-align: center; vertical-align: middle; }
    .title { font-size: 15px; font-weight: bold; padding: 9px; text-decoration: underline; }
    .title-date { font-size: 15px; font-weight: bold; }
    .head td { background: #d9d9d9; font-weight: bold; }
    .total { background: #d9d9d9; font-weight: bold; }
    .grand td { background: #d9d9d9; font-weight: bold; }
</style>
</head>
<body>
    <table>
        <thead>
            <tr><td class="title" colspan="4">$title</td><td class="title-date">$date</td><td></td></tr>
            <tr class="head"><td>VESSEL</td><td>SPECIES</td><td>KGS</td><td>Qty (CTNS)</td><td>TOTAL(CTNS)</td><td>MT</td></tr>
        </thead>
        <tbody>$body</tbody>
    </table>
</body>
</html>
HTML;

// 6. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream('stock-' . date('Y-m-d') . '.pdf', ['Attachment' => false]);
