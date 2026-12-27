<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The day we ask about: /api/get_stock_pdf.php?date=2026-12-25. No date = today
$date = $_GET['date'] ?? date('Y-m-d');
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

if (!$isDate || $date > date('Y-m-d')) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day, today or before.']);
    exit;
}

// 2. Every lot that the company still had to sell at the end of that day, in the order it was entered.
//    We count like get_stock.php. The reserved cartons are in the rooms too, but they are the stock of the customer
$stmt = db()->prepare(
    "SELECT v.name AS vessel, p.code AS product, COALESCE(NULLIF(p.species, ''), p.code) AS product_group, l.carton_kg,
            l.cartons_received + COALESCE((
                SELECT SUM(IF(m.to_section_id IS NULL, -m.cartons, m.cartons)) FROM stock_movements m
                WHERE m.lot_id = l.id AND m.type IN ('count_fix', 'damage') AND m.movement_date <= ?
            ), 0) - COALESCE((
                SELECT SUM(si.cartons) FROM sale_items si JOIN sales s ON s.id = si.sale_id
                WHERE si.lot_id = l.id AND s.sale_date <= ?
            ), 0) AS to_sell
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     WHERE sh.arrival_date <= ?
     HAVING to_sell <> 0
     ORDER BY l.id"
);
$stmt->execute([$date, $date, $date]);
$lots = $stmt->fetchAll();
$company = db()->query('SELECT name FROM company')->fetch();

// 3. The lines with the same group and the same carton kg go together. The groups keep the order they were entered
$groups = [];
foreach ($lots as $lot) $groups[mb_strtolower($lot['product_group']) . ' ' . $lot['carton_kg']][] = $lot;

// 4. How we write a text (nobody can put HTML in the page), and tons with 2 decimals
$text = fn ($value) => htmlspecialchars($value ?? '');
$tons = fn ($kg) => number_format($kg / 1000, 2, '.', '');

// 5. The lines of the table. Each line draws its own part of the grey box of its group, because one tall cell
//    breaks when the group goes over 2 pages. The total is in the middle of the box
$rows = '';
$cartons = 0;
$kg = 0;
foreach ($groups as $lines) {
    $count = count($lines);
    $total = array_sum(array_column($lines, 'to_sell'));
    $cartons += $total;
    $kg += $total * $lines[0]['carton_kg'];

    foreach ($lines as $i => $lot) {
        $weight = (float) $lot['carton_kg']; // 20.00 -> 20
        $class = $count > 1 ? 'group' : '';
        if ($i === 0) $class .= ' first';
        if ($i === $count - 1) $class .= ' last';
        $box = '';
        if ($count > 1 && $i === intdiv($count, 2)) {
            $box = "<div>$total</div>";
            if ($count % 2 === 0) $class .= ' between'; // 2 lines in the middle: the total is between them
        }
        $rows .= "<tr class=\"$class\">
            <td>{$text($lot['vessel'])}</td>
            <td>{$text($lot['product'])}</td>
            <td>$weight</td>
            <td>{$lot['to_sell']}</td>
            <td class=\"box\">$box</td>
            <td>{$tons($lot['to_sell'] * $weight)}</td>
        </tr>";
    }
}
$rows .= $lots
    ? "<tr class=\"grey\"><td></td><td>TOTAL</td><td></td><td>$cartons</td><td class=\"dark\"></td><td>{$tons($kg)}</td></tr>"
    : '<tr><td colspan="6">The stock is empty.</td></tr>';

// 6. The page, like the paper sheet of the company. The titles come again on each page
$day = date('j-M-y', strtotime($date));
$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Stock</title>
<style>
    @page { margin: 34px 30px; }
    body { font-family: Helvetica, 'DejaVu Sans'; font-size: 14px; color: black; }
    table { width: 100%; border-collapse: collapse; border: 2px solid black; }
    td { padding: 9px 4px; text-align: center; border: 1px solid black; overflow-wrap: anywhere; }
    .title td { font-weight: bold; text-decoration: underline; }
    .title .name { padding-right: 8px; text-align: right; }
    .title .date { padding-left: 28px; text-align: left; }
    .thin td { height: 14px; padding: 0; }
    .grey td { font-weight: bold; background: #e7e6e6; }
    .head td { border-top-width: 2px; border-bottom-width: 2px; }
    .head .small { font-size: 12px; }
    .grey .dark, .group .box { background: #d0cece; }
    .group .box { border-top: none; border-bottom: none; }
    .group.first td { border-top: 2px solid black; }
    .group.last td { border-bottom: 2px solid black; }
    .between { page-break-before: avoid; }
    .between .box div { position: relative; top: -18px; } /* half a line up */
</style>
</head>
<body>
    <table>
        <thead>
            <tr class="title">
                <td class="name" colspan="3">Opening Stock of {$text($company['name'])} as on</td>
                <td class="date" colspan="2">$day</td>
                <td></td>
            </tr>
            <tr class="thin"><td></td><td></td><td></td><td></td><td></td><td></td></tr>
            <tr class="grey head">
                <td width="26%">VESSEL</td>
                <td width="23%">SPECIES</td>
                <td width="10%">KGS</td>
                <td width="14%">Qty (CTNS)</td>
                <td width="14%" class="small">TOTAL(CTNS)</td>
                <td width="13%">MT</td>
            </tr>
        </thead>
        <tbody>$rows</tbody>
    </table>
</body>
</html>
HTML;

// 7. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("stock-$date.pdf", ['Attachment' => false]);
