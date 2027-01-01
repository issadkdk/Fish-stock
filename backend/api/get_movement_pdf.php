<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. One change of the fish stock: /api/get_movement_pdf.php?id=5. The same query as in get_movements.php.
//    An archived section says it: a new one may have its name now
$stmt = db()->prepare(
    "SELECT m.id, m.type, m.movement_date, m.cartons, m.reason, m.sale_item_id, m.pickup_id,
            COALESCE(m.old_cartons, cl.system_cartons) AS old_cartons,
            COALESCE(m.new_cartons, cl.counted_cartons) AS new_cartons,
            p.code AS product, v.name AS vessel, l.carton_kg, l.shipment_id, si.sale_id, c.name AS customer,
            CONCAT(fr.name, ', ', fs.code, IF(fs.archived_at IS NULL, '', ' (archived)')) AS from_section,
            CONCAT(tr.name, ', ', ts.code, IF(ts.archived_at IS NULL, '', ' (archived)')) AS to_section
     FROM stock_movements m
     JOIN stock_lots l ON l.id = m.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     LEFT JOIN room_sections fs ON fs.id = m.from_section_id
     LEFT JOIN rooms fr ON fr.id = fs.room_id
     LEFT JOIN room_sections ts ON ts.id = m.to_section_id
     LEFT JOIN rooms tr ON tr.id = ts.room_id
     LEFT JOIN stock_count_lines cl ON cl.id = m.count_line_id
     LEFT JOIN pickups pk ON pk.id = m.pickup_id
     LEFT JOIN sale_items si ON si.id = COALESCE(m.sale_item_id, pk.sale_item_id)
     LEFT JOIN sales s ON s.id = si.sale_id
     LEFT JOIN customers c ON c.id = s.customer_id
     WHERE m.id = ?"
);
$stmt->execute([$_GET['id'] ?? 0]);
$row = $stmt->fetch();

if (!$row) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This change does not exist.']);
    exit;
}
$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 2. From where to where, with the words of get_movements.php. Damage, count and correction have one place only
$import = "Import #{$row['shipment_id']}";
$sale = "Sale #{$row['sale_id']}, {$row['customer']}";

$from = $row['from_section'] ?? $row['to_section'];
$to = null;
if ($row['type'] === 'in') [$from, $to] = [$import, $row['to_section']];
elseif ($row['type'] === 'out') $to = $sale;
elseif ($row['type'] === 'move') $to = $row['to_section'];
elseif ($row['sale_item_id']) $from = "$sale, sold";
elseif ($row['pickup_id']) $from = "$sale, collected from $from";
elseif ($row['type'] === 'correction') $from = "$import, in $from";

// 3. How we write a text (nobody can put HTML in the page), a number like 1.35, and cartons like 1,240 cartons
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value, $decimals = 2) => rtrim(rtrim(number_format($value, $decimals), '0'), '.');
$word = fn ($cartons) => abs($cartons) === 1 ? 'carton' : 'cartons';

// 4. The big number. Count and correction show the number before and after
$numbers = match ($row['type']) {
    'in' => ['In' => $row['cartons']],
    'out' => ['Out' => $row['cartons']],
    'move' => ['Moved' => $row['cartons']],
    'damage' => ['Damaged' => $row['cartons']],
    'count_fix' => ['Before the count' => $row['old_cartons'], 'After the count' => $row['new_cartons']],
    'correction' => ['Before the correction' => $row['old_cartons'], 'After the correction' => $row['new_cartons']],
};
$big = '';
foreach ($numbers as $name => $value) $big .= "<td><small>$name</small><br><b>" . number_format($value) . "</b> {$word($value)}</td>";

// 5. The facts, 2 on a line. What is empty does not show
$difference = $row['old_cartons'] === null ? null : $row['new_cartons'] - $row['old_cartons'];
$plus = $difference > 0 ? '+' : '';
$facts = [
    'Product' => $row['product'],
    'Vessel' => $row['vessel'],
    'Carton kg' => $number($row['carton_kg']),
    'Difference' => $difference === null ? null : $plus . number_format($difference) . " {$word($difference)}",
    'Tons' => $plus . $number(($difference ?? $row['cartons']) * $row['carton_kg'] / 1000, 5), // all the decimals
    $to === null ? 'Where' : 'From' => $from,
    'To' => $to,
];
$cells = [];
foreach ($facts as $name => $value) {
    if ($value !== null) $cells[] = "<td><small>$name</small><br><b>{$text($value)}</b></td>";
}
$lines = '';
foreach (array_chunk($cells, 2) as $two) $lines .= '<tr>' . implode(array_pad($two, 2, '<td></td>')) . '</tr>';
$reason = $row['reason'] !== null ? "<p class=\"note\"><small>Reason</small><br>{$text($row['reason'])}</p>" : '';

// 6. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$date = date('j M Y', strtotime($row['movement_date']));

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Fish stock #{$row['id']}</title>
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
    .day { margin: 0 0 22px; font-size: 15px; }
    .big { table-layout: fixed; }
    .big td { padding: 14px 18px 18px; font-size: 20px; background: #e8f0fd; }
    .big small { font-size: 13px; }
    .big td + td { border-left: 12px solid white; }
    .big b { font-size: 44px; }
    .facts { margin-top: 8px; table-layout: fixed; }
    .facts td { padding: 14px 18px 15px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .facts td + td { padding-left: 24px; } /* under the words of the second box */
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

    <h1>Fish stock <small>#{$row['id']}</small></h1>
    <p class="day">$date</p>

    <table class="big"><tr>$big</tr></table>
    <table class="facts">$lines</table>
    $reason
</body>
</html>
HTML;

// 7. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("change-{$row['id']}.pdf", ['Attachment' => false]);
