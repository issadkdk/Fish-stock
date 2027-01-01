<?php
require_once __DIR__ . '/../config/auth.php';

// The next oil change = the last one that is not cancelled + oil_days. Before the first one we count from oil_from.
// From 7 days before there is a reminder too. An archived forklift, or one with no oil_days, waits for nothing
$oil = function ($row) {
    if (!$row['oil_days'] || $row['archived_at']) return ['next_oil' => null, 'oil_alert' => null, 'oil_late' => false];

    $next = strtotime(($row['last_oil'] ?? $row['oil_from']) . " +{$row['oil_days']} days");
    $days = (int) round(($next - strtotime('today')) / 86400); // from today to that day. Less than 0 = late
    $count = abs($days) === 1 ? '1 day' : abs($days) . ' days';
    $alert = match (true) {
        $days > 7 => null,
        $days > 0 => "Oil in $count",
        $days === 0 => 'Change the oil today',
        default => "Oil $count late",
    };
    return ['next_oil' => date('j M Y', $next), 'oil_alert' => $alert, 'oil_late' => $days < 0];
};

// 1. Only the reminders, for the menu and the Dashboard: /api/get_forklifts.php?alerts=1. The latest one comes first
if (isset($_GET['alerts'])) {
    $rows = db()->query(
        "SELECT f.id, f.name, f.oil_days, f.oil_from, f.archived_at, MAX(r.record_date) AS last_oil
         FROM forklifts f
         LEFT JOIN forklift_records r ON r.forklift_id = f.id AND r.kind = 'oil' AND r.cancelled_at IS NULL
         WHERE f.oil_days IS NOT NULL AND f.archived_at IS NULL
         GROUP BY f.id, f.name, f.oil_days, f.oil_from, f.archived_at
         ORDER BY DATE_ADD(COALESCE(MAX(r.record_date), f.oil_from), INTERVAL f.oil_days DAY), f.id"
    )->fetchAll();
    $alerts = array_map(fn ($row) => ['id' => $row['id'], 'name' => $row['name'], ...$oil($row)], $rows);

    echo json_encode(['ok' => true, 'alerts' => array_values(array_filter($alerts, fn ($row) => $row['oil_alert']))]);
    exit;
}

// 2. All the forklifts of one type: /api/get_forklifts.php?fuel=gas. A cancelled record counts nowhere
if (!isset($_GET['id'])) {
    $stmt = db()->prepare(
        "SELECT f.id, f.name, f.model, f.oil_days, f.oil_from, f.archived_at,
             MAX(IF(r.kind = 'oil', r.record_date, NULL)) AS last_oil,
             COUNT(IF(r.kind = 'damage' AND r.fixed_on IS NULL, 1, NULL)) AS broken,
             SUM(IF(r.kind = 'fuel' AND r.record_date >= ?, r.amount, 0)) AS amount
         FROM forklifts f
         LEFT JOIN forklift_records r ON r.forklift_id = f.id AND r.cancelled_at IS NULL
         WHERE f.fuel = ?
         GROUP BY f.id, f.name, f.model, f.oil_days, f.oil_from, f.archived_at
         ORDER BY f.id"
    );
    $stmt->execute([date('Y-m-01'), $_GET['fuel'] ?? '']);
    $forklifts = array_map(fn ($row) => [
        'id' => $row['id'],
        'name' => $row['name'],
        'model' => $row['model'],
        ...$oil($row),
        'broken' => $row['broken'], // the damages that are still open
        'amount' => (float) $row['amount'], // the fuel of this month
        'archived' => $row['archived_at'] !== null,
    ], $stmt->fetchAll());

    echo json_encode(['ok' => true, 'forklifts' => $forklifts]);
    exit;
}

// 3. One forklift and a period: /api/get_forklifts.php?id=5&from=2026-12-01&to=2026-12-31. Both days empty = all the time
$from = $_GET['from'] ?? '';
$to = $_GET['to'] ?? '';
$isDate = fn ($date) => $date === '' || (preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day)
    && checkdate($day[2], $day[3], $day[1]));

if (!$isDate($from) || !$isDate($to)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Choose a day.']);
    exit;
}
$period = [$from ?: '2000-01-01', $to ?: date('Y-m-d')]; // no record is before 2000 or after today

$stmt = db()->prepare(
    "SELECT f.id, f.name, f.fuel, f.model, f.oil_days, f.oil_from, f.archived_at,
         (SELECT MAX(record_date) FROM forklift_records WHERE forklift_id = f.id AND kind = 'oil' AND cancelled_at IS NULL) AS last_oil,
         EXISTS (SELECT 1 FROM forklift_records WHERE forklift_id = f.id AND kind = 'fuel') AS has_fuel
     FROM forklifts f WHERE f.id = ?"
);
$stmt->execute([$_GET['id']]);
$forklift = $stmt->fetch();

if (!$forklift) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This forklift does not exist.']);
    exit;
}

// 4. The numbers of the period. What we paid is not saved: we calculate it for each record, then the sum.
//    records = how many lines the history has, also the cancelled ones
$stmt = db()->prepare(
    "SELECT COUNT(*) AS records,
         SUM(IF(cancelled_at IS NULL AND kind = 'fuel', amount, 0)) AS amount,
         SUM(IF(cancelled_at IS NULL, ROUND(amount * litre_price, 2), 0)) AS ghs,
         SUM(IF(cancelled_at IS NULL, ROUND(amount * litre_price / usd_rate, 2), 0)) AS usd,
         COUNT(IF(cancelled_at IS NULL AND kind = 'oil', 1, NULL)) AS oil,
         COUNT(IF(cancelled_at IS NULL AND kind = 'damage', 1, NULL)) AS damages
     FROM forklift_records WHERE forklift_id = ? AND record_date BETWEEN ? AND ?"
);
$stmt->execute([$forklift['id'], ...$period]);
$numbers = $stmt->fetch();

// 5. The history of the period, the newest first, 200 at most. Only diesel has a price, and the others have null
$stmt = db()->prepare(
    'SELECT id, kind, record_date, amount, litre_price, part, note, cancelled_at,
         ROUND(amount * litre_price, 2) AS ghs, ROUND(amount * litre_price / usd_rate, 2) AS usd
     FROM forklift_records WHERE forklift_id = ? AND record_date BETWEEN ? AND ?
     ORDER BY record_date DESC, id DESC LIMIT 200'
);
$stmt->execute([$forklift['id'], ...$period]);
$records = array_map(fn ($row) => [
    'id' => $row['id'],
    'kind' => $row['kind'],
    'date' => date('j M Y', strtotime($row['record_date'])),
    'amount' => (float) $row['amount'],
    'price' => (float) $row['litre_price'],
    'ghs' => (float) $row['ghs'],
    'usd' => (float) $row['usd'],
    'part' => $row['part'],
    'note' => $row['note'],
    'cancelled' => $row['cancelled_at'] !== null,
], $stmt->fetchAll());

// 6. The damages: the open ones always, whatever the period is. Then the fixed ones that broke or were fixed in the period
$stmt = db()->prepare(
    "SELECT id, record_date, part, note, fixed_on, fix_note, photo IS NOT NULL AS has_photo
     FROM forklift_records
     WHERE forklift_id = ? AND kind = 'damage' AND cancelled_at IS NULL
       AND (fixed_on IS NULL OR record_date BETWEEN ? AND ? OR fixed_on BETWEEN ? AND ?)
     ORDER BY fixed_on IS NOT NULL, record_date DESC, id DESC"
);
$stmt->execute([$forklift['id'], ...$period, ...$period]);
$damages = array_map(fn ($row) => [
    'id' => $row['id'],
    'date' => date('j M Y', strtotime($row['record_date'])),
    'day' => $row['record_date'], // for the form: it can't be fixed before this day
    'part' => $row['part'],
    'note' => $row['note'],
    'has_photo' => (bool) $row['has_photo'], // the photo itself comes from get_image.php
    'fixed_on' => $row['fixed_on'] ? date('j M Y', strtotime($row['fixed_on'])) : null,
    'fix_note' => $row['fix_note'],
], $stmt->fetchAll());

// 7. The form for diesel starts with the last price and the last dollar rate that we wrote, for any forklift
$last = $forklift['fuel'] === 'diesel' ? db()->query(
    'SELECT litre_price, usd_rate FROM forklift_records
     WHERE litre_price IS NOT NULL AND cancelled_at IS NULL ORDER BY id DESC LIMIT 1'
)->fetch() : false;

echo json_encode([
    'ok' => true,
    'forklift' => [
        'id' => $forklift['id'],
        'name' => $forklift['name'],
        'fuel' => $forklift['fuel'],
        'model' => $forklift['model'],
        'oil_days' => $forklift['oil_days'],
        'oil_from' => $forklift['oil_from'],
        ...$oil($forklift),
        'has_oil' => $forklift['last_oil'] !== null, // then the history knows the last oil change
        'has_fuel' => (bool) $forklift['has_fuel'], // then its type can't change
        'last_price' => $last ? (float) $last['litre_price'] : null,
        'last_rate' => $last ? (float) $last['usd_rate'] : null,
        'archived' => $forklift['archived_at'] !== null,
    ],
    'numbers' => [
        'records' => $numbers['records'],
        'amount' => (float) $numbers['amount'],
        'ghs' => (float) $numbers['ghs'],
        'usd' => (float) $numbers['usd'],
        'oil' => $numbers['oil'],
        'damages' => $numbers['damages'],
    ],
    'records' => $records,
    'damages' => $damages,
]);
