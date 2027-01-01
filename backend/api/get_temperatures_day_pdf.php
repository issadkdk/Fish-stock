<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The temperatures of one day: /api/get_temperatures_day_pdf.php?date=2027-01-01&room=1. No room = all the rooms
$date = $_GET['date'] ?? '';
$id = $_GET['room'] ?? '';
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

if (!$isDate || $date > date('Y-m-d')) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day, today or before.']);
    exit;
}

$room = null;
if ($id !== '') {
    $stmt = db()->prepare('SELECT id, name FROM rooms WHERE id = ?');
    $stmt->execute([$id]);
    $room = $stmt->fetch();
    if (!$room) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'This room does not exist.']);
        exit;
    }
}

// 2. One line for each room with a reading on this day. The same rule as in get_temperatures.php:
//    a reading before 12:00 is the morning, and the last one of each part is the right one
$stmt = db()->prepare(
    "SELECT r.name, t.reading_at, t.temp_c, t.note
     FROM room_temperatures t JOIN rooms r ON r.id = t.room_id
     WHERE DATE(t.reading_at) = ? AND (? = '' OR r.id = ?)
     ORDER BY r.name, t.reading_at DESC, t.id DESC"
);
$stmt->execute([$date, $id, $id]);
$rooms = [];
foreach ($stmt as $row) {
    $rooms[$row['name']] ??= ['Morning' => null, 'Evening' => null];
    $rooms[$row['name']][date('H', strtotime($row['reading_at'])) < 12 ? 'Morning' : 'Evening'] ??= $row;
}

// 3. How we write a text (nobody can put HTML in the page), and a temperature like -18.5 °C
$text = fn ($value) => htmlspecialchars($value ?? '');
$degrees = fn ($value) => number_format($value, 1) . ' &deg;C';

// 4. The lines. A note says to which reading it belongs
$lines = '';
$temps = [];
foreach ($rooms as $name => $readings) {
    $cells = '';
    $notes = [];
    foreach ($readings as $when => $reading) {
        $cells .= $reading ? "<td><b>{$degrees($reading['temp_c'])}</b></td>" : '<td>No reading</td>';
        if ($reading) $temps[] = $reading['temp_c'];
        if ($reading && $reading['note'] !== null) $notes[] = "$when: {$text($reading['note'])}";
    }
    $lines .= "<tr><td>{$text($name)}</td>$cells<td>" . implode('<br>', $notes) . '</td></tr>';
}

// 5. The page. The logo is written inside it, so dompdf never opens another file
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$which = $room ? "<small>{$text($room['name'])}</small>" : '';
$day = date('j M Y', strtotime($date)) . ($date === date('Y-m-d') ? ', <b>Until now</b>' : '');
$body = $temps
    ? '<table class="boxes"><tr><td><small>Coldest</small><br><b>' . $degrees(min($temps)) . '</b></td>
        <td><small>Warmest</small><br><b>' . $degrees(max($temps)) . "</b></td></tr></table>
    <h2>Each room</h2>
    <table class=\"lines\">
        <thead><tr><th width=\"28%\">Room</th><th width=\"15%\">Morning</th><th width=\"15%\">Evening</th><th width=\"42%\">Note</th></tr></thead>
        <tbody>$lines</tbody>
    </table>"
    : '<p>Nothing was done on this day.</p>';

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Temperatures</title>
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
    .boxes td { padding: 12px 16px 15px; background: #e8f0fd; }
    .boxes td + td { border-left: 10px solid white; }
    .boxes small { font-size: 12px; }
    .boxes b { font-size: 22px; }
    h2 { margin: 32px 0 14px; font-size: 20px; page-break-after: avoid; }
    .lines th { padding: 9px 10px; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 10px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .lines tbody tr:first-child { page-break-before: avoid; } /* the titles are never alone on a page */
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Temperatures $which</h1>
    <p class="day">$day</p>

    $body
</body>
</html>
HTML;

// 6. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream(($room ? "temperatures-room-{$room['id']}" : 'temperatures') . "-$date.pdf", ['Attachment' => false]);
