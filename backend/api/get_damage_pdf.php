<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The damage and its forklift: /api/get_damage_pdf.php?id=5
$stmt = db()->prepare(
    "SELECT r.id, r.record_date, r.part, r.note, r.photo, r.fixed_on, r.fix_note, r.cancelled_at, f.name, f.fuel, f.model
     FROM forklift_records r JOIN forklifts f ON f.id = r.forklift_id
     WHERE r.id = ? AND r.kind = 'damage'"
);
$stmt->execute([$_GET['id'] ?? 0]);
$damage = $stmt->fetch();

if (!$damage) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This damage does not exist.']);
    exit;
}
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. How we write a text (nobody can put HTML in the page), and a day
$text = fn ($value) => htmlspecialchars($value ?? '');
$day = fn ($date) => date('j M Y', strtotime($date));

// 3. The words. What is empty does not show
$type = ucfirst($damage['fuel']);
$model = $damage['model'] !== null ? "<td class=\"long\"><small>Model</small><br><b>{$text($damage['model'])}</b></td>" : '';
$part = $damage['part'] !== null ? "<td class=\"long\"><small>Part</small><br><b>{$text($damage['part'])}</b></td>" : '';
$fixed = $damage['fixed_on']
    ? "<b>Fixed on {$day($damage['fixed_on'])}</b><br>{$text($damage['fix_note'])}"
    : '<b class="open">Not fixed yet</b>';
$cancelled = $damage['cancelled_at'] ? '<span>CANCELLED</span>' : '';

// 4. All of it is on one page: each line of the words takes a little from the height of the photo
$high = 660;
foreach (explode("\n", $damage['note'] . "\n" . $damage['fix_note']) as $line) $high -= 16 * (1 + intdiv(mb_strlen($line), 80));
$high = max($high, 260);

// 5. The page. The logo and the photo are written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$photo = $damage['photo'] ? '<img class="photo" src="data:image/jpeg;base64,' . base64_encode($damage['photo']) . '">' : '';

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Damage #{$damage['id']}</title>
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
    .facts td { padding-right: 14px; white-space: nowrap; }
    .facts .long b { white-space: normal; overflow-wrap: anywhere; }
    .facts b { font-size: 15px; }
    .photo { max-width: 698px; max-height: {$high}px; }
    p { margin: 14px 0 0; white-space: pre-line; overflow-wrap: anywhere; }
    p b { font-size: 15px; }
    .open { color: #96181b; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Damage #{$damage['id']} $cancelled</h1>
    <table class="facts">
        <tr>
            <td class="long"><small>Forklift</small><br><b>{$text($damage['name'])}</b></td>
            <td><small>Type</small><br><b>$type</b></td>
            $model
            <td><small>Date</small><br><b>{$day($damage['record_date'])}</b></td>
            $part
        </tr>
    </table>

    $photo
    <p>{$text($damage['note'])}</p>
    <p>$fixed</p>
</body>
</html>
HTML;

// 6. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("damage-{$damage['id']}.pdf", ['Attachment' => false]);
