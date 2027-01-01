<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. One day of the pallets: /api/get_pallets_day_pdf.php?date=2027-01-01&type=supply. No type = the 3 types
$date = $_GET['date'] ?? '';
$type = $_GET['type'] ?? '';
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!$isDate || $date > date('Y-m-d')) $error = 'Choose a day, today or before.';
elseif (!in_array($type, ['', 'vessel', 'supply', 'room'], true)) $error = 'Choose the type of the pallets.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

// 2. The numbers of each type on this day. end = how many we had at the end of it: the sum of all the movements until this day
$types = [];
foreach ($type ? [$type] : ['vessel', 'supply', 'room'] as $name) {
    $types[$name] = ['in' => 0, 'out' => 0, 'broken' => 0, 'count' => 0, 'end' => 0];
}
$stmt = db()->prepare(
    "SELECT pallet_type, SUM(pallets) AS pallets FROM pallet_movements
     WHERE cancelled_at IS NULL AND movement_date <= ? AND (? = '' OR pallet_type = ?) GROUP BY pallet_type"
);
$stmt->execute([$date, $type, $type]);
foreach ($stmt as $row) $types[$row['pallet_type']]['end'] = $row['pallets'];

$stmt = db()->prepare(
    "SELECT pallet_type, kind, SUM(pallets) AS pallets FROM pallet_movements
     WHERE cancelled_at IS NULL AND movement_date = ? AND (? = '' OR pallet_type = ?) GROUP BY pallet_type, kind"
);
$stmt->execute([$date, $type, $type]);
$movements = $stmt->fetchAll();
foreach ($movements as $row) $types[$row['pallet_type']][$row['kind']] = $row['kind'] === 'count' ? $row['pallets'] : abs($row['pallets']);

// 3. How we write a text (nobody can put HTML in the page), a number like 1,240, and a difference like +5
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value) => number_format($value);
$change = fn ($value) => ($value > 0 ? '+' : '') . number_format($value);

// 4. The main numbers on top, and the table of the 3 types. One type alone has only its numbers on top
$total = [];
foreach (['in', 'out', 'broken', 'count', 'end'] as $key) $total[$key] = array_sum(array_column($types, $key));

$line = fn ($name, $row) => "<td>$name</td><td>{$number($row['in'])}</td><td>{$number($row['out'])}</td>
    <td>{$number($row['broken'])}</td><td>{$change($row['count'])}</td><td>{$number($row['end'])}</td>";
$lines = '';
foreach ($types as $name => $row) $lines .= '<tr>' . $line('<b>' . ucfirst($name) . ' pallets</b>', $row) . '</tr>';
$table = $type ? '' : "<h2>Each type</h2>
    <table class=\"lines\">
        <thead><tr><th>Type</th><th>Came in</th><th>Went out</th><th>Broken</th><th>Count difference</th><th>End of the day</th></tr></thead>
        <tbody>$lines<tr class=\"total\">{$line('Total', $total)}</tr></tbody>
    </table>";

// 5. The broken pallets of this day, 40 at most. Each photo becomes a small copy, so the PDF is light.
//    All the copies have one size, with the whole photo in the middle, so the lines are straight
$stmt = db()->prepare(
    "SELECT id, pallet_type, note FROM pallet_movements
     WHERE kind = 'broken' AND cancelled_at IS NULL AND movement_date = ? AND (? = '' OR pallet_type = ?)
     ORDER BY id LIMIT 40"
);
$stmt->execute([$date, $type, $type]);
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
        . " pallet</b><br>{$text($pallet['note'])}</td>";
}
// 2 on a line. dompdf never cuts a line of a table between 2 pages
$photos = '';
foreach (array_chunk($cells, 2) as $two) $photos .= '<tr>' . implode(array_pad($two, 2, '<td></td>')) . '</tr>';
$first = $total['broken'] > 40 ? "<small>The first 40 of {$number($total['broken'])}</small>" : '';
if ($photos) $photos = "<h2>Broken pallets $first</h2><table class=\"photos\">$photos</table>";

// 6. The page. The logo is written inside it, so dompdf never opens another file
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$title = $type ? ucfirst($type) . ' pallets' : 'Pallets';
$day = date('j M Y', strtotime($date)) . ($date === date('Y-m-d') ? ', <b>Until now</b>' : '');
$boxes = "<table class=\"boxes\">
        <tr>
            <td><small>Came in</small><br><b>{$number($total['in'])}</b></td>
            <td><small>Went out</small><br><b>{$number($total['out'])}</b></td>
            <td><small>Broken</small><br><b>{$number($total['broken'])}</b></td>
            <td><small>Count difference</small><br><b>{$change($total['count'])}</b></td>
            <td><small>End of the day</small><br><b>{$number($total['end'])}</b></td>
        </tr>
    </table>";
$body = $movements ? "$boxes $table $photos" : '<p>Nothing was done on this day.</p>';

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
    h1 { margin: 26px 0 4px; font-size: 30px; }
    .day { margin: 0 0 22px; font-size: 15px; }
    .boxes { table-layout: fixed; }
    .boxes td { padding: 12px 14px 15px; background: #e8f0fd; }
    .boxes td + td { border-left: 10px solid white; }
    .boxes small { font-size: 12px; }
    .boxes b { font-size: 22px; }
    h2 { margin: 32px 0 14px; font-size: 20px; page-break-after: avoid; }
    h2 small { margin-left: 8px; font-weight: normal; }
    .lines th { padding: 9px 10px; text-align: right; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 10px; text-align: right; border-bottom: 1px solid #c5dafa; }
    .lines th:first-child, .lines td:first-child { text-align: left; }
    .lines .total td { font-size: 14px; font-weight: bold; background: #e8f0fd; }
    .photos { table-layout: fixed; }
    .photos td { padding: 0 11px 18px 0; overflow-wrap: anywhere; }
    .photos td:last-child { padding: 0 0 18px 11px; }
    .photos img { display: block; width: 338px; height: 204px; margin-bottom: 8px; }
    .photos b { font-size: 14px; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>$title</h1>
    <p class="day">$day</p>

    $body
</body>
</html>
HTML;

// 7. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream(($type ? "$type-pallets" : 'pallets') . "-$date.pdf", ['Attachment' => false]);
