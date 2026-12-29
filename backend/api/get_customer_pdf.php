<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The customer: /api/get_customer_pdf.php?id=5
$stmt = db()->prepare('SELECT id, name, phone FROM customers WHERE id = ?');
$stmt->execute([$_GET['id'] ?? 0]);
$customer = $stmt->fetch();

if (!$customer) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This customer does not exist.']);
    exit;
}

// 2. Every line he bought, the newest first, like on his page. 0 = corrected, so we skip it
$stmt = db()->prepare(
    'SELECT si.id, s.id AS sale_id, s.sale_date, s.sale_type, p.code AS product, v.name AS vessel,
            l.carton_kg, si.cartons, si.cartons * l.carton_kg AS kg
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
$lines = $stmt->fetchAll();

// 3. The days he took reserved cartons: the id of the line => its days, the first one first
$stmt = db()->prepare(
    "SELECT pk.sale_item_id, pk.pickup_date, SUM(pk.cartons) AS cartons
     FROM pickups pk
     JOIN sale_items si ON si.id = pk.sale_item_id
     JOIN sales s ON s.id = si.sale_id
     WHERE s.customer_id = ? AND s.sale_type = 'reserved' AND pk.cartons > 0
     GROUP BY pk.sale_item_id, pk.pickup_date
     ORDER BY pk.pickup_date"
);
$stmt->execute([$customer['id']]);
$days = [];
foreach ($stmt->fetchAll() as $day) $days[$day['sale_item_id']][] = $day;

$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 4. How we write a text (nobody can put HTML in the page), a number like 1,240 or 67.5, a date,
//    and tons with all their decimals, so the lines and their total always agree
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value, $decimals = 2) => rtrim(rtrim(number_format($value, $decimals), '0'), '.');
$tons = fn ($kg) => $number($kg / 1000, 5);
$date = fn ($value) => date('j M Y', strtotime($value));

// 5. The lines of the table. Under a reserved line: each day he took cartons, then what is left
$rows = '';
$bought = 0;
$kg = 0;
$taken = 0;
$left = 0;
foreach ($lines as $line) {
    $reserved = $line['sale_type'] === 'reserved';
    $bought += $line['cartons'];
    $kg += $line['kg'];
    $rows .= "<tr>
        <td>{$date($line['sale_date'])}</td>
        <td>#{$line['sale_id']}</td>
        <td>" . ($reserved ? 'Reserved' : 'Direct') . "</td>
        <td><b>{$text($line['product'])}</b><br><small>{$text($line['vessel'])}</small></td>
        <td>{$number($line['carton_kg'])}</td>
        <td>{$number($line['cartons'])}</td>
        <td>{$tons($line['kg'])}</td>
    </tr>";
    if (!$reserved) continue;

    // The sale and its days go to the next page together. Not with many days: longer than a page loses the titles
    $lineDays = $days[$line['id']] ?? [];
    $class = count($lineDays) > 20 ? 'day' : 'day together';
    $waiting = $line['cartons'];
    foreach ($lineDays as $day) {
        $waiting -= $day['cartons'];
        $taken += $day['cartons'];
        $rows .= "<tr class=\"$class\"><td colspan=\"5\">Taken on {$date($day['pickup_date'])}</td><td>{$number($day['cartons'])}</td><td></td></tr>";
    }
    $left += $waiting;
    $rows .= "<tr class=\"$class\"><td colspan=\"5\"><b>Left</b></td><td><b>{$number($waiting)}</b></td><td></td></tr>";
}
if (!$lines) $rows = '<tr><td colspan="7">No purchase yet.</td></tr>';

// 6. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$phone = $text($customer['phone'] ?? 'No phone');
$today = date('j M Y');
$purchases = $number(count(array_unique(array_column($lines, 'sale_id')))); // one sale = one purchase

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{$text($customer['name'])}</title>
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
    h1 { margin: 26px 0 16px; font-size: 30px; overflow-wrap: anywhere; }
    .facts { margin-bottom: 26px; }
    .facts b { font-size: 15px; }
    .lines th { padding: 9px 6px; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 6px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .lines .n, .lines td:nth-last-child(-n+2), .lines td:nth-child(5) { text-align: right; }
    .together, .total + .total { page-break-before: avoid; }
    .lines .day td { padding: 5px 6px; color: #3f4a5e; }
    .lines .day td:first-child { padding-left: 24px; }
    .lines .total td { font-size: 15px; font-weight: bold; background: #e8f0fd; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>{$text($customer['name'])}</h1>
    <table class="facts">
        <tr>
            <td><small>Phone</small><br><b>$phone</b></td>
            <td><small>Date</small><br><b>$today</b></td>
            <td><small>Purchases</small><br><b>$purchases</b></td>
        </tr>
    </table>

    <table class="lines">
        <thead>
            <tr>
                <th width="16%">Date</th>
                <th width="9%">Sale</th>
                <th width="13%">Type</th>
                <th width="26%">Product</th>
                <th width="12%" class="n">Carton kg</th>
                <th width="11%" class="n">Cartons</th>
                <th width="13%" class="n">Tons</th>
            </tr>
        </thead>
        <tbody>
            $rows
            <tr class="total"><td colspan="5">Total bought</td><td>{$number($bought)}</td><td>{$tons($kg)}</td></tr>
            <tr class="total"><td colspan="5">Total taken from the reserved cartons</td><td>{$number($taken)}</td><td></td></tr>
            <tr class="total"><td colspan="5">Total left from the reserved cartons</td><td>{$number($left)}</td><td></td></tr>
        </tbody>
    </table>
</body>
</html>
HTML;

// 7. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("customer-{$customer['id']}.pdf", ['Attachment' => false]);
