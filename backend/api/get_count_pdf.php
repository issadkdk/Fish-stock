<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. One stock count with its lines: /api/get_count_pdf.php?id=5. The different lines come first.
//    A count that was opened and never saved has no lines, so it is not here.
//    An archived section says it: a new one may have its name now
$stmt = db()->prepare(
    "SELECT c.id, c.count_date, c.note, cr.name AS room, p.code AS product, v.name AS vessel,
            CONCAT(r.name, ', ', s.code, IF(s.archived_at IS NULL, '', ' (archived)')) AS place,
            cl.system_cartons, cl.counted_cartons, cl.counted_cartons - cl.system_cartons AS difference
     FROM stock_counts c
     JOIN stock_count_lines cl ON cl.count_id = c.id
     JOIN stock_lots l ON l.id = cl.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     JOIN room_sections s ON s.id = cl.section_id
     JOIN rooms r ON r.id = s.room_id
     LEFT JOIN rooms cr ON cr.id = c.room_id
     WHERE c.id = ?
     ORDER BY cl.counted_cartons = cl.system_cartons, r.name, LENGTH(s.code), s.code, p.code, cl.id"
);
$stmt->execute([$_GET['id'] ?? 0]);
$rows = $stmt->fetchAll();

if (!$rows) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This count does not exist.']);
    exit;
}
$count = $rows[0]; // its day, its room and its note are in each line
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. How we write a text (nobody can put HTML in the page), a number like 1,240, and a difference like +5
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value) => number_format($value);
$change = fn ($value) => ($value > 0 ? '+' : '') . number_format($value);
$word = fn ($cartons) => abs($cartons) === 1 ? 'carton' : 'cartons';

// 3. The lines, and their total
$lines = '';
foreach ($rows as $row) {
    $lines .= "<tr><td><b>{$text($row['product'])}</b><br><small>{$text($row['vessel'])}</small></td><td>{$text($row['place'])}</td>
        <td class=\"n\">{$number($row['system_cartons'])}</td><td class=\"n\">{$number($row['counted_cartons'])}</td>
        <td class=\"n\">{$change($row['difference'])}</td></tr>";
}
$system = array_sum(array_column($rows, 'system_cartons'));
$counted = array_sum(array_column($rows, 'counted_cartons'));
$different = count(array_filter($rows, fn ($row) => $row['difference']));

// 4. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$date = date('j M Y', strtotime($count['count_date']));
$room = $text($count['room'] ?? 'Whole store');
$note = $count['note'] !== null ? "<p class=\"note\"><small>Note</small><br>{$text($count['note'])}</p>" : '';

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Stock count #{$count['id']}</title>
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
    h1 small { font-size: 16px; font-weight: normal; }
    .day { margin: 0 0 22px; font-size: 15px; }
    .big { table-layout: fixed; }
    .big td { padding: 12px 18px 16px; font-size: 15px; background: #e8f0fd; }
    .big td + td { border-left: 12px solid white; }
    .big small { font-size: 13px; }
    .big b { font-size: 30px; }
    .facts { margin: 8px 0 26px; table-layout: fixed; }
    .facts td { padding: 14px 18px 15px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .facts td + td { padding-left: 24px; } /* under the words of the second box */
    .facts small { font-size: 12px; }
    .facts b { font-size: 17px; }
    .note { margin: -8px 18px 26px; font-size: 15px; white-space: pre-line; overflow-wrap: anywhere; }
    .note small { font-size: 12px; }
    .lines { border-collapse: separate; border-spacing: 0; } /* dompdf needs less memory for a long table like this */
    .lines th { padding: 9px 10px; color: white; background: #2b6cd4; }
    .lines td { padding: 9px 10px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .lines .n { text-align: right; }
    .lines tbody tr:first-child, .total { page-break-before: avoid; } /* the titles and the total are never alone on a page */
    .lines .total td { font-size: 14px; font-weight: bold; background: #e8f0fd; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Stock count <small>#{$count['id']}</small></h1>
    <p class="day">$date</p>

    <table class="big">
        <tr>
            <td><small>In the system</small><br><b>{$number($system)}</b> {$word($system)}</td>
            <td><small>Counted</small><br><b>{$number($counted)}</b> {$word($counted)}</td>
            <td><small>Difference</small><br><b>{$change($counted - $system)}</b> {$word($counted - $system)}</td>
        </tr>
    </table>
    <table class="facts">
        <tr>
            <td><small>Room</small><br><b>$room</b></td>
            <td colspan="2"><small>Different lines</small><br><b>$different of {$number(count($rows))}</b></td>
        </tr>
    </table>
    $note

    <table class="lines">
        <thead>
            <tr><th width="32%">Product</th><th width="26%">Place</th><th width="14%" class="n">System</th><th width="14%" class="n">Counted</th><th width="14%" class="n">Difference</th></tr>
        </thead>
        <tbody>
            $lines
            <tr class="total"><td>Total</td><td></td><td class="n">{$number($system)}</td><td class="n">{$number($counted)}</td><td class="n">{$change($counted - $system)}</td></tr>
        </tbody>
    </table>
</body>
</html>
HTML;

// 5. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("count-{$count['id']}.pdf", ['Attachment' => false]);
