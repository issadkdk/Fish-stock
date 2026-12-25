<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The sale: /api/get_sale_pdf.php?id=12
$stmt = db()->prepare(
    'SELECT s.id, s.sale_date, s.sale_type, c.name AS customer, c.phone
     FROM sales s JOIN customers c ON c.id = s.customer_id
     WHERE s.id = ?'
);
$stmt->execute([$_GET['id'] ?? 0]);
$sale = $stmt->fetch();

if (!$sale) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This sale does not exist.']);
    exit;
}

// 2. Its lines, and the company for the top of the page
$stmt = db()->prepare(
    'SELECT p.code AS product, v.name AS vessel, l.carton_kg, si.cartons, si.cartons * l.carton_kg AS kg
     FROM sale_items si
     JOIN stock_lots l ON l.id = si.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     WHERE si.sale_id = ?
     ORDER BY si.id'
);
$stmt->execute([$sale['id']]);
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
        <td><b>{$text($line['product'])}</b><br><small>{$text($line['vessel'])}</small></td>
        <td>{$number($line['carton_kg'])}</td>
        <td>{$number($line['cartons'])}</td>
        <td>{$number($line['kg'])}</td>
        <td>{$tons($line['kg'])}</td>
    </tr>";
}

// 5. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$date = date('j M Y', strtotime($sale['sale_date']));
$type = $sale['sale_type'] === 'direct' ? 'Direct sale' : 'Reserved sale';

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sale #{$sale['id']}</title>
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
    .lines th { padding: 9px 10px; text-align: right; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 10px; text-align: right; border-bottom: 1px solid #c5dafa; }
    .lines th:first-child, .lines td:first-child { text-align: left; }
    .lines .total td { font-size: 15px; font-weight: bold; background: #e8f0fd; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Sale #{$sale['id']}</h1>
    <table class="facts">
        <tr>
            <td><small>Customer</small><br><b>{$text($sale['customer'])}</b><br>{$text($sale['phone'])}</td>
            <td><small>Date</small><br><b>$date</b></td>
            <td><small>Type</small><br><b>$type</b></td>
        </tr>
    </table>

    <table class="lines">
        <thead><tr><th>Product</th><th>Carton kg</th><th>Cartons</th><th>Kg</th><th>Tons</th></tr></thead>
        <tbody>
            $rows
            <tr class="total"><td>Total</td><td></td><td>{$number($cartons)}</td><td>{$number($kg)}</td><td>{$tons($kg)}</td></tr>
        </tbody>
    </table>
</body>
</html>
HTML;

// 6. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("sale-{$sale['id']}.pdf", ['Attachment' => false]);
