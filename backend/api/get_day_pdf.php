<?php
require_once __DIR__ . '/../config/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

// 1. The fish of one day, and nothing else: /api/get_day_pdf.php?date=2026-12-25. It is a real day
$date = $_GET['date'] ?? '';
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part) && checkdate($part[2], $part[3], $part[1]);

if (!$isDate || $date > date('Y-m-d')) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day, today or before.']);
    exit;
}

// 2. Each lot until the end of that day. We count like get_stock.php: a number that was fixed later is right from its own day
//    fixed = found in a count, - missing in a count or damaged. The names with _day are the numbers of this day alone
$stmt = db()->prepare(
    "SELECT p.code AS product, v.name AS vessel, l.carton_kg, l.cartons_received, sh.arrival_date,
            COALESCE(m.fixed, 0) AS fixed, COALESCE(m.fixed_day, 0) AS fixed_day,
            COALESCE(s.sold, 0) AS sold, COALESCE(s.sold_day, 0) AS sold_day,
            COALESCE(c.collected, 0) AS collected
     FROM stock_lots l
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     LEFT JOIN (
         SELECT lot_id, SUM(IF(to_section_id IS NULL, -cartons, cartons)) AS fixed,
                SUM(IF(movement_date = ?, IF(to_section_id IS NULL, -cartons, cartons), 0)) AS fixed_day
         FROM stock_movements WHERE type IN ('count_fix', 'damage') AND movement_date <= ? GROUP BY lot_id
     ) m ON m.lot_id = l.id
     LEFT JOIN (
         SELECT si.lot_id, SUM(si.cartons) AS sold, SUM(IF(sa.sale_date = ?, si.cartons, 0)) AS sold_day
         FROM sale_items si JOIN sales sa ON sa.id = si.sale_id WHERE sa.sale_date <= ? GROUP BY si.lot_id
     ) s ON s.lot_id = l.id
     LEFT JOIN (
         SELECT si.lot_id, SUM(pk.cartons) AS collected
         FROM pickups pk JOIN sale_items si ON si.id = pk.sale_item_id WHERE pk.pickup_date <= ? GROUP BY si.lot_id
     ) c ON c.lot_id = l.id
     WHERE sh.arrival_date <= ?
     ORDER BY p.code, l.carton_kg, sh.arrival_date, l.id"
);
$stmt->execute([$date, $date, $date, $date, $date, $date]);
$lots = $stmt->fetchAll();

// 3. What came in on this day
$stmt = db()->prepare(
    'SELECT s.id, s.type, v.name AS vessel, p.code AS product, l.carton_kg, l.cartons_received AS cartons
     FROM shipments s
     JOIN vessels v ON v.id = s.vessel_id
     JOIN stock_lots l ON l.shipment_id = s.id
     JOIN products p ON p.id = l.product_id
     WHERE s.arrival_date = ?
     ORDER BY s.id, l.id'
);
$stmt->execute([$date]);
$imports = $stmt->fetchAll();

// 4. What was sold. 0 = corrected, so we skip it
$stmt = db()->prepare(
    'SELECT s.id, s.sale_type, c.name AS customer, v.name AS vessel, p.code AS product, l.carton_kg, si.cartons
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN customers c ON c.id = s.customer_id
     JOIN stock_lots l ON l.id = si.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     WHERE s.sale_date = ? AND si.cartons > 0
     ORDER BY s.id, si.id'
);
$stmt->execute([$date]);
$sales = $stmt->fetchAll();

// 5. What the customers collected from their reserved cartons.
//    An archived section says it: a new one may have its name now
$stmt = db()->prepare(
    "SELECT s.id, c.name AS customer, p.code AS product, r.name AS room, pk.cartons,
            CONCAT(rs.code, IF(rs.archived_at IS NULL, '', ' (archived)')) AS section
     FROM pickups pk
     JOIN sale_items si ON si.id = pk.sale_item_id
     JOIN sales s ON s.id = si.sale_id
     JOIN customers c ON c.id = s.customer_id
     JOIN stock_lots l ON l.id = si.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN room_sections rs ON rs.id = pk.section_id
     JOIN rooms r ON r.id = rs.room_id
     WHERE pk.pickup_date = ? AND s.sale_type = 'reserved' AND pk.cartons > 0
     ORDER BY c.name, c.id, pk.id"
);
$stmt->execute([$date]);
$pickups = $stmt->fetchAll();

// 6. What was moved from one section to another
$stmt = db()->prepare(
    "SELECT p.code AS product, v.name AS vessel, m.cartons,
            CONCAT(fr.name, ', ', fs.code, IF(fs.archived_at IS NULL, '', ' (archived)')) AS from_place,
            CONCAT(tr.name, ', ', ts.code, IF(ts.archived_at IS NULL, '', ' (archived)')) AS to_place
     FROM stock_movements m
     JOIN stock_lots l ON l.id = m.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     JOIN room_sections fs ON fs.id = m.from_section_id
     JOIN rooms fr ON fr.id = fs.room_id
     JOIN room_sections ts ON ts.id = m.to_section_id
     JOIN rooms tr ON tr.id = ts.room_id
     WHERE m.movement_date = ? AND m.type = 'move'
     ORDER BY m.id"
);
$stmt->execute([$date]);
$moves = $stmt->fetchAll();

// 7. Damage, count and corrections, all from the movements. A fixed direct sale writes 2 movements,
//    the sale and its pickup, so we show the sale only
$stmt = db()->prepare(
    "SELECT m.type, m.cartons, m.to_section_id, m.reason, m.old_cartons, m.new_cartons, m.sale_item_id, m.pickup_id,
            cl.system_cartons, cl.counted_cartons, sc.note,
            p.code AS product, v.name AS vessel, l.shipment_id, s.id AS sale_id, c.name AS customer,
            CONCAT(r.name, ', ', rs.code, IF(rs.archived_at IS NULL, '', ' (archived)')) AS place
     FROM stock_movements m
     JOIN stock_lots l ON l.id = m.lot_id
     JOIN products p ON p.id = l.product_id
     JOIN shipments sh ON sh.id = l.shipment_id
     JOIN vessels v ON v.id = sh.vessel_id
     LEFT JOIN room_sections rs ON rs.id = COALESCE(m.from_section_id, m.to_section_id)
     LEFT JOIN rooms r ON r.id = rs.room_id
     LEFT JOIN stock_count_lines cl ON cl.id = m.count_line_id
     LEFT JOIN stock_counts sc ON sc.id = cl.count_id
     LEFT JOIN pickups pk ON pk.id = m.pickup_id
     LEFT JOIN sale_items si ON si.id = COALESCE(m.sale_item_id, pk.sale_item_id)
     LEFT JOIN sales s ON s.id = si.sale_id
     LEFT JOIN customers c ON c.id = s.customer_id
     WHERE m.movement_date = ? AND m.type IN ('damage', 'count_fix', 'correction')
       AND NOT (m.type = 'correction' AND m.pickup_id IS NOT NULL AND s.sale_type = 'direct')
     ORDER BY m.id"
);
$stmt->execute([$date]);
$movements = $stmt->fetchAll();

$company = db()->query('SELECT name, email, phone, address, logo, logo_type FROM company')->fetch();

// 8. How we write a text (nobody can put HTML in the page), a number like 1,240 or 67.5,
//    tons with all their decimals, and a product with its vessel under it
$text = fn ($value) => htmlspecialchars($value ?? '');
$number = fn ($value, $decimals = 2) => rtrim(rtrim(number_format($value, $decimals), '0'), '.');
$tons = fn ($kg) => $number($kg / 1000, 5);
$product = fn ($row) => "<b>{$text($row['product'])}</b><br><small>{$text($row['vessel'])}</small>";

// One part: its name, the titles of its table with their widths (the last $right columns are numbers), its lines, and its total.
// The titles come again on each page. Nothing happened = the part does not show
$table = function ($name, $titles, $right, $lines, $total = null) {
    if (!$lines) return '';
    if ($total) $lines[] = $total;
    $words = count($titles) - $right;
    $html = "<h2>$name</h2><table class=\"lines\"><thead><tr>";
    foreach (array_keys($titles) as $i => $title) {
        $html .= "<th width=\"$titles[$title]%\"" . ($i < $words ? '' : ' class="n"') . ">$title</th>";
    }
    $html .= '</tr></thead><tbody>';
    foreach ($lines as $n => $line) {
        $html .= $total && $n === count($lines) - 1 ? '<tr class="total">' : '<tr>';
        foreach ($line as $i => $cell) $html .= ($i < $words ? '<td>' : '<td class="n">') . "$cell</td>";
        $html .= '</tr>';
    }
    return $html . '</tbody></table>';
};

// 9. The company stock. Opening + in - sold + fixed = closing
$lines = [];
$sum = ['opening' => 0, 'in' => 0, 'sold' => 0, 'fixed' => 0, 'closing' => 0, 'kg' => 0, 'rooms' => 0];
foreach ($lots as $lot) {
    $sum['rooms'] += $lot['cartons_received'] + $lot['fixed'] - $lot['collected'];
    $in = $lot['arrival_date'] === $date ? $lot['cartons_received'] : 0;
    $closing = $lot['cartons_received'] + $lot['fixed'] - $lot['sold'];
    $opening = $closing - $in + $lot['sold_day'] - $lot['fixed_day'];
    if (!$opening && !$in && !$lot['sold_day'] && !$lot['fixed_day'] && !$closing) continue; // sold out before this day

    $sum['opening'] += $opening;
    $sum['in'] += $in;
    $sum['sold'] += $lot['sold_day'];
    $sum['fixed'] += $lot['fixed_day'];
    $sum['closing'] += $closing;
    $sum['kg'] += $closing * $lot['carton_kg'];
    $lines[] = [$product($lot), $number($lot['carton_kg']), $number($opening), $number($in),
        $number($lot['sold_day']), $number($lot['fixed_day']), $number($closing)];
}
$stock = $table(
    'Company stock',
    ['Product' => 29, 'Carton kg' => 12, 'Opening' => 12, 'In' => 10, 'Sold' => 10, 'Damage and count' => 15, 'Closing' => 12],
    6,
    $lines,
    ['Total', '', $number($sum['opening']), $number($sum['in']), $number($sum['sold']), $number($sum['fixed']), $number($sum['closing'])]
);

if ($stock) $stock .= "<p><b>Closing tons: {$tons($sum['kg'])}</b></p>";

// 10. The other parts
$lines = [];
$cartons = 0;
$kg = 0;
foreach ($imports as $row) {
    $cartons += $row['cartons'];
    $kg += $row['cartons'] * $row['carton_kg'];
    $lines[] = ["#{$row['id']}" . ($row['type'] === 'opening' ? '<br><small>Opening stock</small>' : ''), $text($row['vessel']),
        $text($row['product']), $number($row['carton_kg']), $number($row['cartons']), $tons($row['cartons'] * $row['carton_kg'])];
}
$parts = $table(
    'What came in',
    ['Import' => 17, 'Vessel' => 22, 'Product' => 23, 'Carton kg' => 12, 'Cartons' => 12, 'Tons' => 14],
    3,
    $lines,
    ['Total', '', '', '', $number($cartons), $tons($kg)]
);

$lines = [];
$cartons = 0;
$kg = 0;
foreach ($sales as $row) {
    $cartons += $row['cartons'];
    $kg += $row['cartons'] * $row['carton_kg'];
    $lines[] = ["#{$row['id']}", $text($row['customer']), $row['sale_type'] === 'direct' ? 'Direct' : 'Reserved', $product($row),
        $number($row['carton_kg']), $number($row['cartons']), $tons($row['cartons'] * $row['carton_kg'])];
}
$parts .= $table(
    'What was sold',
    ['Sale' => 9, 'Customer' => 20, 'Type' => 12, 'Product' => 22, 'Carton kg' => 12, 'Cartons' => 11, 'Tons' => 14],
    3,
    $lines,
    ['Total', '', '', '', '', $number($cartons), $tons($kg)]
);

$lines = [];
$cartons = 0;
foreach ($pickups as $row) {
    $cartons += $row['cartons'];
    $lines[] = [$text($row['customer']), "#{$row['id']}", $text($row['product']), $text($row['room']),
        $text($row['section']), $number($row['cartons'])];
}
$parts .= $table(
    'Collected from the reserved cartons',
    ['Customer' => 25, 'Sale' => 9, 'Product' => 23, 'Room' => 16, 'Section' => 15, 'Cartons' => 12],
    1,
    $lines,
    ['Total', '', '', '', '', $number($cartons)]
);

$lines = [];
$cartons = 0;
foreach ($moves as $row) {
    $cartons += $row['cartons'];
    $lines[] = [$product($row), $text($row['from_place']), $text($row['to_place']), $number($row['cartons'])];
}
$parts .= $table(
    'Moved between sections',
    ['Product' => 34, 'From' => 27, 'To' => 27, 'Cartons' => 12],
    1,
    $lines,
    ['Total', '', '', $number($cartons)]
);

$fixes = [];
$corrections = [];
foreach ($movements as $row) {
    if ($row['type'] === 'correction') {
        $what = "Import #{$row['shipment_id']}, in {$row['place']}";
        if ($row['sale_item_id']) $what = "Sale #{$row['sale_id']}, {$row['customer']}";
        if ($row['pickup_id']) $what = "Collected, sale #{$row['sale_id']}, {$row['customer']}, from {$row['place']}";
        $corrections[] = [$text($what), $product($row), $text($row['reason']), $number($row['old_cartons']), $number($row['new_cartons'])];
        continue;
    }
    $damage = $row['type'] === 'damage';
    $reason = $damage ? $row['reason'] : "Counted {$row['counted_cartons']}, the system had {$row['system_cartons']}. {$row['note']}";
    $fixes[] = [$damage ? 'Damage' : 'Count', $product($row), $text($row['place']), $text($reason),
        $row['to_section_id'] ? '+' . $number($row['cartons']) : '-' . $number($row['cartons'])];
}
$parts .= $table(
    'Damage and count',
    ['Type' => 12, 'Product' => 24, 'Place' => 20, 'Reason' => 32, 'Cartons' => 12],
    1,
    $fixes,
    ['Total', '', '', '', $number($sum['fixed'])]
);
$parts .= $table(
    'Corrections written on this day <small>Only a note. The numbers above are already right.</small>',
    ['What' => 28, 'Product' => 23, 'Reason' => 21, 'Old number' => 14, 'New number' => 14],
    2,
    $corrections
);
$quiet = $parts ? '' : '<p>Nothing was done on this day.</p>';

// 11. The page. The logo is written inside it, so dompdf never opens another file
$logo = $company['logo']
    ? "<td class=\"logo\"><img src=\"data:{$text($company['logo_type'])};base64," . base64_encode($company['logo']) . '"></td>'
    : '';
$contact = implode('<br>', array_map($text, array_filter([$company['address'], $company['phone'], $company['email']])));
$day = date('j M Y', strtotime($date)) . ($date === date('Y-m-d') ? ', <b>Until now</b>' : '');

$html = <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Fish stock, daily report</title>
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
    .boxes td { padding: 12px 16px 15px; background: #e8f0fd; }
    .boxes td + td { border-left: 10px solid white; }
    .boxes small { font-size: 12px; }
    .boxes b { font-size: 22px; }
    h2 { margin: 32px 0 14px; font-size: 20px; page-break-after: avoid; }
    h2 small { margin-left: 8px; font-weight: normal; }
    .lines { border-collapse: separate; border-spacing: 0; } /* dompdf needs less memory for a long table like this */
    .lines th { padding: 9px 8px; color: white; background: #2b6cd4; }
    .lines td { padding: 8px; border-bottom: 1px solid #c5dafa; overflow-wrap: anywhere; }
    .lines .n { text-align: right; }
    .lines td.n { white-space: nowrap; } /* a number never goes on 2 lines */
    .lines tbody tr:first-child, .total { page-break-before: avoid; } /* the titles and the total are never alone on a page */
    .lines .total td { font-size: 14px; font-weight: bold; background: #e8f0fd; }
</style>
</head>
<body>
    <table class="company">
        <tr>$logo<td><b>{$text($company['name'])}</b></td><td class="contact">$contact</td></tr>
    </table>

    <h1>Fish stock, daily report</h1>
    <p class="day">$day</p>

    <table class="boxes">
        <tr>
            <td><small>Company stock</small><br><b>{$number($sum['closing'])}</b></td>
            <td><small>Reserved for customers</small><br><b>{$number($sum['rooms'] - $sum['closing'])}</b></td>
            <td><small>All in the rooms</small><br><b>{$number($sum['rooms'])}</b></td>
        </tr>
    </table>

    $quiet
    $stock
    $parts
</body>
</html>
HTML;

// 12. Make the PDF now and send it to the browser. It is never saved as a file
$pdf = new Dompdf\Dompdf(['isRemoteEnabled' => false, 'defaultPaperSize' => 'a4']);
$pdf->loadHtml($html);
$pdf->render();
$pdf->stream("day-$date.pdf", ['Attachment' => false]);
