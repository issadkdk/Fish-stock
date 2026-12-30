<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The broken pallet: /api/get_broken_pallet_pdf.php?id=5
$stmt = db()->prepare(
    "SELECT id, pallet_type, note, photo, movement_date, cancelled_at
     FROM pallet_movements WHERE id = ? AND kind = 'broken'"
);
$stmt->execute([$_GET['id'] ?? 0]);
$pallet = $stmt->fetch();

if (!$pallet) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This broken pallet does not exist.']);
    exit;
}
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. How we write a text: nobody can put HTML in the page
$text = fn ($value) => htmlspecialchars($value ?? '');

// 3. The page. The logo and the photo are written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$photo = base64_encode($pallet['photo']);
$type = ucfirst($pallet['pallet_type']) . ' pallet';
$date = date('j M Y', strtotime($pallet['movement_date']));
$cancelled = $pallet['cancelled_at'] ? '<span>CANCELLED</span>' : '';
// All of it is always on one page: a longer description takes a little from the height of the photo
$high = 620 - intdiv(mb_strlen($pallet['note']), 5);

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Broken pallet #{$pallet['id']}</title>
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
    h1 { margin: 26px 0 16px; font-size: 30px; }
    h1 span { margin-left: 12px; color: #96181b; }
    .facts { margin-bottom: 20px; }
    .facts b { font-size: 15px; }
    .photo { max-width: 698px; max-height: {$high}px; }
    p { margin: 14px 0 0; overflow-wrap: anywhere; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Broken pallet #{$pallet['id']} $cancelled</h1>
    <table class="facts">
        <tr>
            <td><small>Type</small><br><b>$type</b></td>
            <td><small>Date</small><br><b>$date</b></td>
        </tr>
    </table>

    <img class="photo" src="data:image/jpeg;base64,$photo">
    <p>{$text($pallet['note'])}</p>
</body>
</html>
HTML;

// 4. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("broken-pallet-{$pallet['id']}.pdf", ['Attachment' => false]);
