<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The forklift and the period: /api/get_forklift_pdf.php?id=5&from=2026-12-01&to=2026-12-31&only=fuel
//    Both days empty = all the time. only=fuel is the fuel alone, and no only = all of it
$from = $_GET['from'] ?? '';
$to = $_GET['to'] ?? '';
$only = $_GET['only'] ?? '';
$isDate = fn ($date) => $date === '' || (preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day)
    && checkdate($day[2], $day[3], $day[1]));

$error = '';
if (!$isDate($from) || !$isDate($to)) $error = 'Choose a day.';
elseif (!in_array($only, ['', 'fuel'], true)) $error = 'Choose the whole report, or only the fuel.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}
$period = [$from ?: '2000-01-01', $to ?: date('Y-m-d')]; // no record is before 2000 or after today

$stmt = db()->prepare(
    "SELECT f.id, f.name, f.fuel, f.model, f.oil_days, f.oil_from, f.archived_at,
         (SELECT MAX(record_date) FROM forklift_records WHERE forklift_id = f.id AND kind = 'oil' AND cancelled_at IS NULL) AS last_oil
     FROM forklifts f WHERE f.id = ?"
);
$stmt->execute([$_GET['id'] ?? 0]);
$forklift = $stmt->fetch();

if (!$forklift) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This forklift does not exist.']);
    exit;
}
$isDiesel = $forklift['fuel'] === 'diesel'; // only diesel has a price

// 2. What happened in the period, the newest first. A cancelled record counts nowhere.
//    What we paid is not saved: we calculate it for each record, and then the sum
$stmt = db()->prepare(
    'SELECT id, kind, record_date, amount, litre_price, usd_rate, part, note, fixed_on, fix_note,
         ROUND(amount * litre_price, 2) AS ghs, ROUND(amount * litre_price / usd_rate, 2) AS usd
     FROM forklift_records WHERE forklift_id = ? AND cancelled_at IS NULL AND record_date BETWEEN ? AND ?
     ORDER BY record_date DESC, id DESC'
);
$stmt->execute([$forklift['id'], ...$period]);
$records = ['fuel' => [], 'oil' => [], 'damage' => []];
foreach ($stmt as $row) $records[$row['kind']][] = $row;
$total = fn ($key) => array_sum(array_column($records['fuel'], $key));

// 3. How we write a text (nobody can put HTML in the page), a day, a number like 45.50, and money like GHS 1,250.00 and $104.17
$text = fn ($value) => htmlspecialchars($value ?? '');
$day = fn ($date) => date('j M Y', strtotime($date));
$number = fn ($value) => number_format($value, 2);
$ghs = fn ($value) => 'GHS ' . number_format($value, 2);
$usd = fn ($value) => '$' . number_format($value, 2);
$rate = fn ($value) => 'GHS ' . preg_replace('/0{1,2}$/', '', number_format($value, 4)); // 11.2575, but 11.2500 is 11.25

// 4. The fuel, with its total at the end. Diesel has the price and what we paid, gas has only its kg
$line = fn ($cells) => '<td>' . implode('</td><td>', $cells) . '</td>';
$titles = $isDiesel ? ['Date', 'Litres', 'Price of a litre', 'Total in GHS', 'Dollar rate', 'Total in USD'] : ['Date', 'Kg'];
$titles = '<th>' . implode('</th><th>', $titles) . '</th>';
$fuel = '';
foreach ($records['fuel'] as $row) {
    $cells = [$day($row['record_date']), $number($row['amount'])];
    if ($isDiesel) array_push($cells, $ghs($row['litre_price']), $ghs($row['ghs']), $rate($row['usd_rate']), $usd($row['usd']));
    $fuel .= "<tr>{$line($cells)}</tr>";
}
$cells = ['Total', $number($total('amount'))];
if ($isDiesel) array_push($cells, '', $ghs($total('ghs')), '', $usd($total('usd')));
$fuel = $fuel
    ? "<table class=\"lines {$forklift['fuel']}\"><thead><tr>$titles</tr></thead><tbody>$fuel<tr class=\"total\">{$line($cells)}</tr></tbody></table>"
    : '<p>No fuel in this time.</p>';

// 5. All of it: the numbers on top, the fuel, the oil changes and the damages
$body = $fuel;
if (!$only) {
    $numbers = $isDiesel
        ? ['Litres' => $number($total('amount')), 'Paid in GHS' => $ghs($total('ghs')), 'Paid in USD' => $usd($total('usd'))]
        : ['Kg of gas' => $number($total('amount'))];
    $numbers += ['Oil changes' => count($records['oil']), 'Damages' => count($records['damage'])];
    $top = '';
    foreach ($numbers as $title => $value) $top .= "<td><small>$title</small><br><b>$value</b></td>";

    // The next oil change, like in get_forklifts.php: the last one + oil_days. Before the first one we count from oil_from
    $next = $forklift['oil_days'] && !$forklift['archived_at']
        ? '<p>The next one: <b>' . $day(($forklift['last_oil'] ?? $forklift['oil_from']) . " +{$forklift['oil_days']} days") . '</b></p>' : '';
    $oil = '';
    foreach ($records['oil'] as $row) {
        $oil .= "<tr>{$line([$day($row['record_date']), $row['amount'] ? $number($row['amount']) : '', $text($row['note'])])}</tr>";
    }
    $oil = $oil
        ? "<table class=\"lines oil\"><thead><tr><th>Date</th><th>Litres</th><th>Note</th></tr></thead><tbody>$oil</tbody></table>"
        : '<p>No oil changes in this time.</p>';

    // The newest 40 damages. Each photo becomes a small copy, so the PDF is light.
    // All the copies have one size, with the whole photo in the middle, so they are straight
    $damages = '';
    $stmt = db()->prepare('SELECT photo FROM forklift_records WHERE id = ?'); // one by one: 40 together need too much memory
    foreach (array_slice($records['damage'], 0, 40) as $row) {
        $stmt->execute([$row['id']]);
        $photo = $stmt->fetchColumn();
        $photo = $photo ? @imagecreatefromstring($photo) : null;
        $picture = '';
        if ($photo) {
            $copy = imagecreatetruecolor(676, 408);
            imagefilledrectangle($copy, 0, 0, 676, 408, 0xEAF1FD);
            $scale = min(676 / imagesx($photo), 408 / imagesy($photo));
            $photo = imagescale($photo, (int) ceil(imagesx($photo) * $scale), (int) ceil(imagesy($photo) * $scale), IMG_TRIANGLE);
            imagecopy($copy, $photo, intdiv(676 - imagesx($photo), 2), intdiv(408 - imagesy($photo), 2), 0, 0, imagesx($photo), imagesy($photo));
            ob_start(); // imagejpeg writes the picture out: we catch it here
            imagejpeg($copy, null, 80);
            $picture = '<img src="data:image/jpeg;base64,' . base64_encode(ob_get_clean()) . '">';
        }
        $fixed = $row['fixed_on']
            ? "<b>Fixed on {$day($row['fixed_on'])}</b><br>{$text($row['fix_note'])}"
            : '<b class="open">Not fixed yet</b>';
        // dompdf never cuts a line of a table between 2 pages
        $damages .= "<tr><td><b class=\"part\">{$text($row['part'] ?? 'Damage')}</b><br><small>{$day($row['record_date'])}</small>
            <p>{$text($row['note'])}</p>$fixed</td><td class=\"photo\">$picture</td></tr>";
    }
    $damages = $damages ? "<table class=\"damages\">$damages</table>" : '<p>No damages in this time.</p>';
    $newest = count($records['damage']) > 40 ? '<small>The newest 40 of ' . count($records['damage']) . '</small>' : '';

    $body = "<table class=\"numbers\"><tr>$top</tr></table>
        <h2>Fuel</h2>$fuel<h2>Oil changes</h2>$oil$next<h2>Damages $newest</h2>$damages";
}

// 6. The page. The logo is written inside it, so dompdf never opens another file
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$when = $from || $to ? ($from ? $day($from) . ' to ' : 'Until ') . $day($period[1]) : 'All the time';
$type = ucfirst($forklift['fuel']);
$model = $forklift['model'] !== null ? "<td class=\"long\"><small>Model</small><br><b>{$text($forklift['model'])}</b></td>" : '';
$title = $only ? 'Fuel report' : 'Forklift report';
$today = date('j M Y');

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>$title</title>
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
    .facts td { padding-right: 14px; white-space: nowrap; }
    .facts .long b { white-space: normal; overflow-wrap: anywhere; }
    .facts b { font-size: 15px; }
    .numbers td { padding: 11px 14px 13px; background: #e8f0fd; }
    .numbers b { font-size: 18px; }
    .lines { border-collapse: separate; border-spacing: 0; } /* dompdf needs less memory for a long table like this */
    .lines th { padding: 9px 10px; text-align: right; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 10px; text-align: right; border-bottom: 1px solid #c5dafa; }
    .lines th:first-child, .lines td:first-child { text-align: left; }
    .lines tbody tr:first-child, .total { page-break-before: avoid; } /* the titles and the total are never alone on a page */
    .lines .total td { font-size: 14px; font-weight: bold; background: #e8f0fd; }
    .gas { width: 50%; }
    .oil th:last-child, .oil td:last-child { width: 70%; text-align: left; overflow-wrap: anywhere; }
    h2 { margin: 30px 0 14px; font-size: 20px; page-break-after: avoid; }
    h2 small { margin-left: 8px; font-weight: normal; }
    .damages { table-layout: fixed; }
    .damages td { padding: 14px 11px 14px 0; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .damages .photo { padding: 14px 0 14px 11px; }
    .damages img { display: block; width: 338px; height: 204px; }
    .damages p { margin: 8px 0; }
    .part { font-size: 14px; }
    .open { color: #96181b; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>$title</h1>
    <table class="facts">
        <tr>
            <td class="long"><small>Forklift</small><br><b>{$text($forklift['name'])}</b></td>
            <td><small>Type</small><br><b>$type</b></td>
            $model
            <td><small>Period</small><br><b>$when</b></td>
            <td><small>Date</small><br><b>$today</b></td>
        </tr>
    </table>

    $body
</body>
</html>
HTML;

// 7. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream(($only ?: 'forklift') . "-{$forklift['id']}.pdf", ['Attachment' => false]);
