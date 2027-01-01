<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. One day of the diesel forklifts, of the gas forklifts, or of one forklift:
//    /api/get_forklifts_day_pdf.php?date=2027-01-01&fuel=diesel, or &id=5. Diesel and gas are never in the same PDF
$date = $_GET['date'] ?? '';
$id = $_GET['id'] ?? '';
$fuel = $_GET['fuel'] ?? '';
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!$isDate || $date > date('Y-m-d')) $error = 'Choose a day, today or before.';
elseif ($id === '' && !in_array($fuel, ['diesel', 'gas'], true)) $error = 'Choose diesel, gas or one forklift.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$forklift = null;
if ($id !== '') {
    $stmt = db()->prepare('SELECT id, name, fuel FROM forklifts WHERE id = ?');
    $stmt->execute([$id]);
    $forklift = $stmt->fetch();
    if (!$forklift) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'This forklift does not exist.']);
        exit;
    }
    $fuel = $forklift['fuel'];
}
$isDiesel = $fuel === 'diesel'; // only diesel has a price

// 2. What was written for this day, and the damages that were fixed on it. A cancelled record is never in a day.
//    What we paid is calculated like in get_forklift_pdf.php
$stmt = db()->prepare(
    "SELECT r.id, r.kind, r.record_date, r.amount, r.litre_price, r.usd_rate, r.part, r.note, r.fixed_on, r.fix_note, f.name,
         ROUND(r.amount * r.litre_price, 2) AS ghs, ROUND(r.amount * r.litre_price / r.usd_rate, 2) AS usd
     FROM forklift_records r JOIN forklifts f ON f.id = r.forklift_id
     WHERE r.cancelled_at IS NULL AND f.fuel = ? AND (? = '' OR f.id = ?) AND (r.record_date = ? OR r.fixed_on = ?)
     ORDER BY f.id, r.id"
);
$stmt->execute([$fuel, $id, $id, $date, $date]);
$records = ['fuel' => [], 'oil' => [], 'damage' => [], 'fixed' => []];
foreach ($stmt as $row) {
    if ($row['record_date'] === $date) $records[$row['kind']][] = $row;
    if ($row['fixed_on'] === $date) $records['fixed'][] = $row;
}
$total = fn ($kind, $key) => array_sum(array_column($records[$kind], $key));

// 3. How we write a text (nobody can put HTML in the page), a number like 45.50, and money like GHS 1,250.00 and $104.17
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value) => number_format($value, 2);
$ghs = fn ($value) => 'GHS ' . number_format($value, 2);
$usd = fn ($value) => '$' . number_format($value, 2);
$rate = fn ($value) => 'GHS ' . preg_replace('/0{1,2}$/', '', number_format($value, 4)); // 11.2575, but 11.2500 is 11.25

// 4. One part of the day: its title, its table and its total. Nothing happened = the part does not show.
//    dompdf never cuts a line of a table between 2 pages, and the blue titles come again on each page.
//    $columns = the titles with their widths, $right = which columns are numbers (the first one is 0)
$table = function ($title, $columns, $right, $lines, $total = null) {
    if (!$lines) return '';
    $row = function ($cells) use ($right) {
        $html = '';
        foreach ($cells as $i => $cell) $html .= in_array($i, $right) ? "<td class=\"n\">$cell</td>" : "<td>$cell</td>";
        return $html;
    };
    $head = '';
    foreach (array_keys($columns) as $i => $name) $head .= "<th width=\"$columns[$name]%\"" . (in_array($i, $right) ? ' class="n"' : '') . ">$name</th>";
    $body = '';
    foreach ($lines as $line) $body .= "<tr>{$row($line)}</tr>";
    if ($total) $body .= "<tr class=\"total\">{$row($total)}</tr>";
    return "<h2>$title</h2><table class=\"lines\"><thead><tr>$head</tr></thead><tbody>$body</tbody></table>";
};

// 5. The fuel. Diesel has the price and what we paid, gas has only its kg
$lines = [];
foreach ($records['fuel'] as $row) {
    $line = [$text($row['name']), $number($row['amount'])];
    if ($isDiesel) array_push($line, $ghs($row['litre_price']), $ghs($row['ghs']), $rate($row['usd_rate']), $usd($row['usd']));
    $lines[] = $line;
}
$parts = $isDiesel
    ? $table(
        'Fuel',
        ['Forklift' => 24, 'Litres' => 13, 'Price of a litre' => 15, 'Paid in GHS' => 17, 'Dollar rate' => 15, 'Paid in USD' => 16],
        [1, 2, 3, 4, 5],
        $lines,
        ['Total', $number($total('fuel', 'amount')), '', $ghs($total('fuel', 'ghs')), '', $usd($total('fuel', 'usd'))]
    )
    : $table('Fuel', ['Forklift' => 75, 'Kg' => 25], [1], $lines, ['Total', $number($total('fuel', 'amount'))]);

// 6. The oil changes. The litres only if we wrote them
$lines = [];
foreach ($records['oil'] as $row) $lines[] = [$text($row['name']), $row['amount'] ? $number($row['amount']) : '', $text($row['note'])];
$litres = $total('oil', 'amount');
$parts .= $table('Oil changes', ['Forklift' => 24, 'Litres' => 20, 'Note' => 56], [1], $lines, $litres ? ['Total', $number($litres), ''] : null);

// 7. The damages, 40 at most. Each photo becomes a small copy, so the PDF is light.
//    All the copies have one size, with the whole photo in the middle, so they are straight
$lines = [];
$stmt = db()->prepare('SELECT photo FROM forklift_records WHERE id = ?'); // one by one: 40 together need too much memory
foreach (array_slice($records['damage'], 0, 40) as $row) {
    $stmt->execute([$row['id']]);
    $photo = $stmt->fetchColumn();
    $photo = $photo ? @imagecreatefromstring($photo) : null;
    $image = '';
    if ($photo) {
        $copy = imagecreatetruecolor(676, 408);
        imagefilledrectangle($copy, 0, 0, 676, 408, 0xEAF1FD);
        $scale = min(676 / imagesx($photo), 408 / imagesy($photo));
        $photo = imagescale($photo, (int) ceil(imagesx($photo) * $scale), (int) ceil(imagesy($photo) * $scale), IMG_TRIANGLE);
        imagecopy($copy, $photo, intdiv(676 - imagesx($photo), 2), intdiv(408 - imagesy($photo), 2), 0, 0, imagesx($photo), imagesy($photo));
        ob_start(); // imagejpeg writes the picture out: we catch it here
        imagejpeg($copy, null, 80);
        $image = '<img src="data:image/jpeg;base64,' . base64_encode(ob_get_clean()) . '">';
    }
    $lines[] = [$text($row['name']), $text($row['part'] ?? 'Damage'), $text($row['note']) . $image];
}
$count = count($records['damage']);
$first = $count > 40 ? "<small>The first 40 of $count</small>" : '';
$parts .= $table("Damages $first", ['Forklift' => 24, 'Part' => 20, 'Description' => 56], [], $lines, ['Total', $count, '']);

// 8. What was fixed on this day. The damage itself can be older
$lines = [];
foreach ($records['fixed'] as $row) $lines[] = [$text($row['name']), $text($row['part'] ?? 'Damage'), $text($row['fix_note'])];
$parts .= $table('Fixed on this day', ['Forklift' => 24, 'Part' => 20, 'What was done' => 56], [], $lines, ['Total', count($lines), '']);

// 9. The main numbers on top: 2 lines of 3 for diesel, and one line of 4 for gas
$numbers = $isDiesel
    ? ['Litres' => $number($total('fuel', 'amount')), 'Paid in GHS' => $ghs($total('fuel', 'ghs')), 'Paid in USD' => $usd($total('fuel', 'usd'))]
    : ['Kg of gas' => $number($total('fuel', 'amount'))];
$numbers += ['Oil changes' => count($records['oil']), 'Damages' => $count, 'Fixed' => count($records['fixed'])];
$boxes = [];
foreach ($numbers as $name => $value) $boxes[] = "<td><small>$name</small><br><b>$value</b></td>";
$top = '';
foreach (array_chunk($boxes, $isDiesel ? 3 : 4) as $line) $top .= '<tr>' . implode($line) . '</tr>';
$body = $parts ? "<table class=\"boxes\">$top</table>$parts" : '<p>Nothing was done on this day.</p>';

// 10. The page. The logo is written inside it, so dompdf never opens another file
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$section = ucfirst($fuel);
$title = $forklift ? $text($forklift['name']) : "$section forklifts";
$type = $forklift ? "<small>$section</small>" : '';
$day = date('j M Y', strtotime($date)) . ($date === date('Y-m-d') ? ', <b>Until now</b>' : '');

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
    h1 { margin: 26px 0 4px; font-size: 30px; overflow-wrap: anywhere; }
    h1 small { font-size: 16px; font-weight: normal; }
    .day { margin: 0 0 22px; font-size: 15px; }
    .boxes { table-layout: fixed; }
    .boxes td { padding: 12px 16px 15px; background: #e8f0fd; overflow-wrap: anywhere; }
    .boxes td + td { border-left: 10px solid white; }
    .boxes tr + tr td { border-top: 10px solid white; }
    .boxes small { font-size: 12px; }
    .boxes b { font-size: 22px; }
    h2 { margin: 32px 0 14px; font-size: 20px; page-break-after: avoid; }
    h2 small { margin-left: 8px; font-weight: normal; }
    .lines { border-collapse: separate; border-spacing: 0; } /* dompdf needs less memory for a long table like this */
    .lines th { padding: 9px 10px; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 10px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .lines .n { text-align: right; white-space: nowrap; }
    .lines tbody tr:first-child, .total { page-break-before: avoid; } /* the titles and the total are never alone on a page */
    .lines .total td { font-size: 14px; font-weight: bold; background: #e8f0fd; }
    .lines img { display: block; width: 338px; height: 204px; margin: 8px 0 4px; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>$title $type</h1>
    <p class="day">$day</p>

    $body
</body>
</html>
HTML;

// 11. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream(($forklift ? "forklift-{$forklift['id']}" : $fuel) . "-$date.pdf", ['Attachment' => false]);
