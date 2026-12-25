<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The day we ask about: /api/get_arrivals_pdf.php?date=2026-12-25. It is a real day
$date = $_GET['date'] ?? '';
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

if (!$isDate || $date > date('Y-m-d')) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day, today or before.']);
    exit;
}

// 2. What arrived on this day, and the company for the top of the page.
//    The opening stock did not arrive, it was in the rooms before
$stmt = db()->prepare(
    "SELECT v.name AS vessel, p.code AS product, l.carton_kg, l.cartons_received AS cartons,
            l.cartons_received * l.carton_kg AS kg
     FROM shipments s
     JOIN vessels v ON v.id = s.vessel_id
     JOIN stock_lots l ON l.shipment_id = s.id
     JOIN products p ON p.id = l.product_id
     WHERE s.arrival_date = ? AND s.type <> 'opening'
     ORDER BY v.name, l.id"
);
$stmt->execute([$date]);
$lines = $stmt->fetchAll();
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 3. How we write a text (nobody can put HTML in the page), a number like 1,240 or 67.5,
//    and tons with all their decimals, so the lines and their total always agree
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value, $decimals = 2) => rtrim(rtrim(number_format($value, $decimals), '0'), '.');
$tons = fn ($kg) => $number($kg / 1000, 5);

// 4. The lines of the table and their total
$rows = '';
$cartons = 0;
$kg = 0;
foreach ($lines as $line) {
    $cartons += $line['cartons'];
    $kg += $line['kg'];
    $rows .= "<tr>
        <td>{$text($line['vessel'])}</td>
        <td>{$text($line['product'])}</td>
        <td>{$number($line['carton_kg'])}</td>
        <td>{$number($line['cartons'])}</td>
        <td>{$tons($line['kg'])}</td>
    </tr>";
}
$rows .= $lines
    ? "<tr class=\"total\"><td>Total</td><td></td><td></td><td>{$number($cartons)}</td><td>{$tons($kg)}</td></tr>"
    : '<tr><td colspan="5">Nothing arrived on this day.</td></tr>';

// 5. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$day = date('j M Y', strtotime($date));

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Daily arrivals</title>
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
    .lines .total td { font-size: 15px; font-weight: bold; background: #e8f0fd; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Daily arrivals</h1>
    <p class="day">$day</p>

    <table class="lines">
        <thead><tr><th>Vessel</th><th>Product</th><th>Carton kg</th><th>Cartons</th><th>Tons</th></tr></thead>
        <tbody>$rows</tbody>
    </table>
</body>
</html>
HTML;

// 6. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("arrivals-$date.pdf", ['Attachment' => false]);
