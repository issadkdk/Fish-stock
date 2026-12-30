<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The type and the period: /api/get_pallets_pdf.php?type=supply&from=2026-12-01&to=2026-12-31
//    No type = the 3 types. Both days empty = all the time
$type = $_GET['type'] ?? '';
$from = $_GET['from'] ?? '';
$to = $_GET['to'] ?? '';
$isDate = fn ($date) => $date === '' || (preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day)
    && checkdate($day[2], $day[3], $day[1]));

$error = '';
if (!in_array($type, ['', 'vessel', 'supply', 'room'], true)) $error = 'Choose the type of the pallets.';
elseif (!$isDate($from) || !$isDate($to)) $error = 'Choose a day.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}
$period = [$from ?: '2000-01-01', $to ?: date('Y-m-d')]; // no movement is before 2000 or after today

// 2. The numbers of each type, the same as in get_pallets.php. have = now, and the others are for the period
$types = [];
foreach ($type ? [$type] : ['vessel', 'supply', 'room'] as $name) {
    $types[$name] = ['have' => 0, 'in' => 0, 'out' => 0, 'broken' => 0, 'count' => 0];
}
$rows = db()->query('SELECT pallet_type, SUM(pallets) AS have FROM pallet_movements WHERE cancelled_at IS NULL GROUP BY pallet_type');
foreach ($rows as $row) if (isset($types[$row['pallet_type']])) $types[$row['pallet_type']]['have'] = $row['have'];

$stmt = db()->prepare(
    'SELECT pallet_type, kind, SUM(pallets) AS pallets FROM pallet_movements
     WHERE cancelled_at IS NULL AND movement_date BETWEEN ? AND ? GROUP BY pallet_type, kind'
);
$stmt->execute($period);
foreach ($stmt as $row) {
    if (!isset($types[$row['pallet_type']])) continue;
    $types[$row['pallet_type']][$row['kind']] = $row['kind'] === 'count' ? $row['pallets'] : abs($row['pallets']);
}

// 3. How we write a text (nobody can put HTML in the page), a number like 1,240, a difference like +5, and a day
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value) => number_format($value);
$change = fn ($value) => ($value > 0 ? '+' : '') . number_format($value);
$day = fn ($date) => date('j M Y', strtotime($date));

// 4. The lines of the table, and their total when there are 3
$line = fn ($name, $row) => "<td>$name</td><td>{$number($row['have'])}</td><td>{$number($row['in'])}</td>
    <td>{$number($row['out'])}</td><td>{$number($row['broken'])}</td><td>{$change($row['count'])}</td>";
$lines = '';
foreach ($types as $name => $row) $lines .= '<tr>' . $line('<b>' . ucfirst($name) . ' pallets</b>', $row) . '</tr>';

$total = [];
foreach (['have', 'in', 'out', 'broken', 'count'] as $key) $total[$key] = array_sum(array_column($types, $key));
if (!$type) $lines .= '<tr class="total">' . $line('Total', $total) . '</tr>';

// 5. The newest 40 broken pallets of the period. Each photo becomes a small copy, so the PDF is light.
//    All the copies have one size, with the whole photo in the middle, so the lines are straight
$stmt = db()->prepare(
    "SELECT id, pallet_type, note, movement_date FROM pallet_movements
     WHERE kind = 'broken' AND cancelled_at IS NULL AND movement_date BETWEEN ? AND ? AND (? = '' OR pallet_type = ?)
     ORDER BY movement_date DESC, id DESC LIMIT 40"
);
$stmt->execute([...$period, $type, $type]);
$pallets = $stmt->fetchAll();

$cells = [];
$stmt = db()->prepare('SELECT photo FROM pallet_movements WHERE id = ?'); // one by one: 40 together need too much memory
foreach ($pallets as $pallet) {
    $stmt->execute([$pallet['id']]);
    $copy = imagecreatetruecolor(676, 408);
    imagefilledrectangle($copy, 0, 0, 676, 408, 0xEAF1FD);
    $photo = @imagecreatefromstring($stmt->fetchColumn());
    if ($photo) {
        $scale = min(676 / imagesx($photo), 408 / imagesy($photo));
        $photo = imagescale($photo, (int) ceil(imagesx($photo) * $scale), (int) ceil(imagesy($photo) * $scale), IMG_TRIANGLE);
        imagecopy($copy, $photo, intdiv(676 - imagesx($photo), 2), intdiv(408 - imagesy($photo), 2), 0, 0, imagesx($photo), imagesy($photo));
    }
    ob_start(); // imagejpeg writes the picture out: we catch it here
    imagejpeg($copy, null, 80);
    $cells[] = '<td><img src="data:image/jpeg;base64,' . base64_encode(ob_get_clean()) . '"><b>' . ucfirst($pallet['pallet_type'])
        . " pallet</b><br><small>{$day($pallet['movement_date'])}</small><br>{$text($pallet['note'])}</td>";
}
// 2 on a line. dompdf never cuts a line of a table between 2 pages
$photos = '';
foreach (array_chunk($cells, 2) as $two) $photos .= '<tr>' . implode(array_pad($two, 2, '<td></td>')) . '</tr>';
$photos = $photos ? "<table class=\"photos\">$photos</table>" : '<p>No broken pallets in this time.</p>';
$newest = $total['broken'] > 40 ? "<small>The newest 40 of {$number($total['broken'])}</small>" : '';

// 6. The page. The logo is written inside it, so dompdf never opens another file
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$when = $from || $to ? ($from ? $day($from) . ' to ' : 'Until ') . $day($period[1]) : 'All the time';
$which = $type ? ucfirst($type) . ' pallets' : 'All the types';
$today = date('j M Y');

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Pallets</title>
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
    .lines .total td { font-size: 14px; font-weight: bold; background: #e8f0fd; }
    h2 { margin: 30px 0 14px; font-size: 20px; page-break-after: avoid; }
    h2 small { margin-left: 8px; font-weight: normal; }
    .photos { table-layout: fixed; }
    .photos td { padding: 0 11px 16px 0; font-size: 12px; overflow-wrap: anywhere; }
    .photos td:last-child { padding: 0 0 16px 11px; }
    .photos img { display: block; width: 338px; height: 204px; margin-bottom: 8px; }
    .photos b { font-size: 14px; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Pallets</h1>
    <table class="facts">
        <tr>
            <td><small>Type</small><br><b>$which</b></td>
            <td><small>Period</small><br><b>$when</b></td>
            <td><small>Date</small><br><b>$today</b></td>
        </tr>
    </table>

    <table class="lines">
        <thead><tr><th>Type</th><th>Have now</th><th>Came in</th><th>Went out</th><th>Broken</th><th>Count difference</th></tr></thead>
        <tbody>$lines</tbody>
    </table>

    <h2>Broken pallets $newest</h2>
    $photos
</body>
</html>
HTML;

// 7. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream('pallets.pdf', ['Attachment' => false]);
