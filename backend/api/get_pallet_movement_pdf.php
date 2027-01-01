<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. Pallets that came in, went out or were counted: /api/get_pallet_movement_pdf.php?id=5
//    A broken pallet has its own PDF: get_broken_pallet_pdf.php
$stmt = db()->prepare(
    "SELECT id, pallet_type, kind, pallets, counted, note, movement_date, cancelled_at
     FROM pallet_movements WHERE id = ? AND kind <> 'broken'"
);
$stmt->execute([$_GET['id'] ?? 0]);
$movement = $stmt->fetch();

if (!$movement) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This movement of pallets does not exist.']);
    exit;
}
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. How we write a text: nobody can put HTML in the page
$text = fn ($value) => htmlspecialchars($value ?? '');

// 3. The big number. Out is saved with a minus, and a count is saved as its difference
$numbers = match ($movement['kind']) {
    'in' => ['Came in' => $movement['pallets']],
    'out' => ['Went out' => -$movement['pallets']],
    'count' => ['Before the count' => $movement['counted'] - $movement['pallets'], 'After the count' => $movement['counted']],
};
$big = '';
foreach ($numbers as $name => $value) $big .= "<td><small>$name</small><br><b>" . number_format($value) . '</b> ' . ($value === 1 ? 'pallet' : 'pallets') . '</td>';

// 4. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$title = ucfirst($movement['pallet_type']) . ' pallets';
$date = date('j M Y', strtotime($movement['movement_date']));
$note = $movement['note'] !== null ? "<p class=\"note\"><small>Note</small><br>{$text($movement['note'])}</p>" : '';
$cancelled = $movement['cancelled_at'] ? '<span>CANCELLED</span>' : '';

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>$title #{$movement['id']}</title>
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
    .big { table-layout: fixed; }
    .big td { padding: 14px 18px 18px; font-size: 20px; background: #e8f0fd; }
    .big small { font-size: 13px; }
    .big td + td { border-left: 12px solid white; }
    .big b { font-size: 44px; }
    .note { margin: 20px 18px 0; font-size: 15px; white-space: pre-line; overflow-wrap: anywhere; }
    .note small { font-size: 12px; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>$title <small>#{$movement['id']}</small> $cancelled</h1>
    <p class="day">$date</p>

    <table class="big"><tr>$big</tr></table>
    $note
</body>
</html>
HTML;

// 5. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("pallets-{$movement['id']}.pdf", ['Attachment' => false]);
