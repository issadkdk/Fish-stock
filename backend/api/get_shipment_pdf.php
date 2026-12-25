<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The import: /api/get_shipment_pdf.php?id=12
$stmt = db()->prepare(
    'SELECT s.id, s.type, s.reference, s.arrival_date, s.production_date, s.expiry_date, v.name AS vessel
     FROM shipments s JOIN vessels v ON v.id = s.vessel_id
     WHERE s.id = ?'
);
$stmt->execute([$_GET['id'] ?? 0]);
$shipment = $stmt->fetch();

if (!$shipment) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This import does not exist.']);
    exit;
}

// 2. Its lines, and the company for the top of the page
$stmt = db()->prepare(
    'SELECT p.code AS product, l.carton_kg, l.cartons_received AS cartons, l.cartons_received * l.carton_kg AS kg
     FROM stock_lots l JOIN products p ON p.id = l.product_id
     WHERE l.shipment_id = ?
     ORDER BY l.id'
);
$stmt->execute([$shipment['id']]);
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
        <td><b>{$text($line['product'])}</b></td>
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
$day = fn ($date) => date('j M Y', strtotime($date));
$type = ['vessel' => 'Vessel', 'container' => 'Container', 'opening' => 'Opening stock'][$shipment['type']];
$reference = $shipment['reference'] ? "Reference {$text($shipment['reference'])}" : '';

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Import #{$shipment['id']}</title>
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

    <h1>Import #{$shipment['id']}</h1>
    <table class="facts">
        <tr>
            <td><small>Vessel</small><br><b>{$text($shipment['vessel'])}</b><br>$reference</td>
            <td><small>Type</small><br><b>$type</b></td>
            <td><small>Arrived</small><br><b>{$day($shipment['arrival_date'])}</b></td>
            <td><small>Produced</small><br><b>{$day($shipment['production_date'])}</b></td>
            <td><small>Expires</small><br><b>{$day($shipment['expiry_date'])}</b></td>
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
$pdf->stream("import-{$shipment['id']}.pdf", ['Attachment' => false]);
