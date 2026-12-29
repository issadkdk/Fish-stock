<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. All the customers by rank: the most purchases first, then the most cartons bought, then the name.
//    One purchase = one sale. When all its cartons were corrected to 0, it does not count, like in get_customers.php
$customers = db()->query(
    "SELECT c.id, c.name, c.phone,
            COUNT(DISTINCT IF(si.cartons > 0, s.id, NULL)) AS purchases,
            MAX(IF(si.cartons > 0, s.sale_date, NULL)) AS last_purchase,
            COALESCE(SUM(si.cartons), 0) AS bought,
            COALESCE(SUM(si.cartons * l.carton_kg), 0) AS kg,
            COALESCE(SUM(IF(s.sale_type = 'reserved',
                si.cartons - COALESCE((SELECT SUM(pk.cartons) FROM pickups pk WHERE pk.sale_item_id = si.id), 0), 0)), 0) AS waiting
     FROM customers c
     LEFT JOIN sales s ON s.customer_id = c.id
     LEFT JOIN sale_items si ON si.sale_id = s.id
     LEFT JOIN stock_lots l ON l.id = si.lot_id
     GROUP BY c.id, c.name, c.phone
     ORDER BY purchases DESC, bought DESC, c.name, c.id"
)->fetchAll();
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. How we write a text (nobody can put HTML in the page), a number like 1,240 or 67.5,
//    and tons with all their decimals, so the lines and their total always agree
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value, $decimals = 2) => rtrim(rtrim(number_format($value, $decimals), '0'), '.');
$tons = fn ($kg) => $number($kg / 1000, 5);

// 3. The lines of the table and their total
$rows = '';
foreach ($customers as $index => $customer) {
    $rank = $index + 1;
    $last = $customer['last_purchase'] ? date('j M Y', strtotime($customer['last_purchase'])) : '';
    $rows .= "<tr>
        <td>$rank</td>
        <td><b>{$text($customer['name'])}</b></td>
        <td>{$text($customer['phone'])}</td>
        <td>{$number($customer['purchases'])}</td>
        <td>{$number($customer['bought'])}</td>
        <td>{$tons($customer['kg'])}</td>
        <td>{$number($customer['waiting'])}</td>
        <td>$last</td>
    </tr>";
}
$sum = fn ($key) => array_sum(array_column($customers, $key));
$rows .= $customers
    ? "<tr class=\"total\">
        <td colspan=\"3\">Total</td>
        <td>{$number($sum('purchases'))}</td>
        <td>{$number($sum('bought'))}</td>
        <td>{$tons($sum('kg'))}</td>
        <td>{$number($sum('waiting'))}</td>
        <td></td>
    </tr>"
    : '<tr><td colspan="8">No customer yet.</td></tr>';

// 4. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$count = $number(count($customers));
$today = date('j M Y');

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Customers</title>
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
    h1 { margin: 26px 0 16px; font-size: 30px; }
    .facts { margin-bottom: 26px; }
    .facts b { font-size: 15px; }
    .lines th { padding: 9px 6px; vertical-align: bottom; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 6px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .lines .n, .lines td:nth-last-child(-n+5) { text-align: right; }
    .lines .total td { font-size: 14px; font-weight: bold; background: #e8f0fd; }
    .total { page-break-before: avoid; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Customers</h1>
    <table class="facts">
        <tr>
            <td><small>Customers</small><br><b>$count</b></td>
            <td><small>Date</small><br><b>$today</b></td>
        </tr>
    </table>

    <table class="lines">
        <thead>
            <tr>
                <th width="6%">Rank</th>
                <th width="20%">Name</th>
                <th width="14%">Phone</th>
                <th width="12%" class="n">Purchases</th>
                <th width="11%" class="n">Cartons</th>
                <th width="13%" class="n">Tons</th>
                <th width="11%" class="n">Left with us</th>
                <th width="13%" class="n">Last purchase</th>
            </tr>
        </thead>
        <tbody>$rows</tbody>
    </table>
</body>
</html>
HTML;

// 5. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream('customers.pdf', ['Attachment' => false]);
