<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. One fuel or one oil change, with its forklift: /api/get_forklift_record_pdf.php?id=5
//    A damage has its own PDF: get_damage_pdf.php. What we paid is calculated like in get_forklift_pdf.php.
//    last_oil = the last oil change of this forklift that is not cancelled
$stmt = db()->prepare(
    "SELECT r.id, r.kind, r.record_date, r.amount, r.litre_price, r.usd_rate, r.note, r.cancelled_at,
         ROUND(r.amount * r.litre_price, 2) AS ghs, ROUND(r.amount * r.litre_price / r.usd_rate, 2) AS usd,
         f.name, f.fuel, f.model, f.oil_days, f.archived_at,
         (SELECT id FROM forklift_records WHERE forklift_id = f.id AND kind = 'oil' AND cancelled_at IS NULL
          ORDER BY record_date DESC, id DESC LIMIT 1) AS last_oil
     FROM forklift_records r JOIN forklifts f ON f.id = r.forklift_id
     WHERE r.id = ? AND r.kind IN ('fuel', 'oil')"
);
$stmt->execute([$_GET['id'] ?? 0]);
$record = $stmt->fetch();

if (!$record) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This fuel or oil change does not exist.']);
    exit;
}
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. How we write a text (nobody can put HTML in the page), a day, a number like 45.50, and money like GHS 1,250.00 and $104.17
$text = fn ($value) => htmlspecialchars($value ?? '');
$day = fn ($date) => date('j M Y', strtotime($date));
$number = fn ($value) => number_format($value, 2);
$ghs = fn ($value) => 'GHS ' . number_format($value, 2);
$usd = fn ($value) => '$' . number_format($value, 2);
$rate = fn ($value) => 'GHS ' . preg_replace('/0{1,2}$/', '', number_format($value, 4)); // 11.2575, but 11.2500 is 11.25

// 3. The title, the big number and the facts. Only diesel has a price
$facts = ['Forklift' => $record['name'], 'Model' => $record['model']];
if ($record['kind'] === 'oil') {
    $title = 'Oil change';
    $big = $record['amount'] ? "<small>Oil</small><br><b>{$number($record['amount'])}</b> litres" : '';
    $facts['Type'] = ucfirst($record['fuel']);
    // only the last oil change has a next one
    if ($record['id'] === $record['last_oil'] && $record['oil_days'] && !$record['archived_at']) {
        $facts['The next oil change'] = $day("{$record['record_date']} +{$record['oil_days']} days");
    }
} elseif ($record['fuel'] === 'diesel') {
    $title = 'Diesel fuel';
    $big = "<small>What we paid</small><br><b>{$ghs($record['ghs'])}</b><br>{$usd($record['usd'])}";
    $facts['Litres'] = $number($record['amount']);
    $facts['Price of a litre'] = $ghs($record['litre_price']);
    $facts['Dollar rate of this day'] = '1 USD = ' . $rate($record['usd_rate']);
} else {
    $title = 'Gas fuel';
    $big = "<small>Gas</small><br><b>{$number($record['amount'])}</b> kg";
}
$big = $big ? "<table class=\"big\"><tr><td>$big</td></tr></table>" : '';

// 4. The facts, 2 on a line. What is empty does not show
$cells = [];
foreach ($facts as $name => $value) {
    if ($value !== null) $cells[] = "<td><small>$name</small><br><b>{$text($value)}</b></td>";
}
$lines = '';
foreach (array_chunk($cells, 2) as $two) $lines .= '<tr>' . implode(array_pad($two, 2, '<td></td>')) . '</tr>';
$note = $record['note'] !== null ? "<p class=\"note\"><small>Note</small><br>{$text($record['note'])}</p>" : '';
$cancelled = $record['cancelled_at'] ? '<span>CANCELLED</span>' : '';

// 5. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>$title #{$record['id']}</title>
<style>
    @page { margin: 44px 48px; }
    body { font-family: Helvetica, 'DejaVu Sans'; font-size: 13px; color: #14171c; }
    table { width: 100%; border-collapse: collapse; }
    td { vertical-align: top; text-align: left; }
    small { font-size: 11px; color: #3f4a5e; }
    .company td { padding-bottom: 16px; vertical-align: middle; border-bottom: 3px solid #2b6cd4; }
    .company .logo { width: 1px; padding-right: 14px; }
    .company img { display: block; max-width: 260px; max-height: 52px; }
    .company b { font-size: 21px; }
    .company .contact { font-size: 11px; text-align: right; color: #3f4a5e; }
    h1 { margin: 26px 0 4px; font-size: 30px; }
    h1 small { font-size: 16px; font-weight: normal; }
    h1 span { margin-left: 12px; color: #96181b; }
    .day { margin: 0 0 22px; font-size: 15px; }
    .big td { padding: 14px 18px 18px; font-size: 20px; background: #e8f0fd; }
    .big small { font-size: 13px; }
    .big b { font-size: 44px; }
    .facts { margin-top: 8px; table-layout: fixed; }
    .facts td { padding: 14px 18px 15px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .facts td + td { padding-left: 24px; }
    .facts small { font-size: 12px; }
    .facts b { font-size: 17px; }
    .note { margin: 18px 18px 0; font-size: 15px; white-space: pre-line; overflow-wrap: anywhere; }
    .note small { font-size: 12px; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>$title <small>#{$record['id']}</small> $cancelled</h1>
    <p class="day">{$day($record['record_date'])}</p>

    $big
    <table class="facts">$lines</table>
    $note
</body>
</html>
HTML;

// 6. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("{$record['kind']}-{$record['id']}.pdf", ['Attachment' => false]);
