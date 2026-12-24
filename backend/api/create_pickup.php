<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, item, date, cartons, places: [{ section, cartons }] }
// item = the id of the reserved line (sale_items)
$data = json_decode(file_get_contents('php://input'), true);
$whole = ['options' => ['min_range' => 1, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$date = $data['date'] ?? '';
$itemId = filter_var($data['item'] ?? null, FILTER_VALIDATE_INT, $whole);
$cartons = filter_var($data['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);

// places: section id => cartons. The same section twice = one place with the total
$places = [];
$wrong = false;
foreach ($data['places'] ?? [] as $place) {
    $section = filter_var($place['section'] ?? null, FILTER_VALIDATE_INT, $whole);
    $count = filter_var($place['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
    if (!$section || !$count) $wrong = true;
    else $places[$section] = ($places[$section] ?? 0) + $count;
}

// 3. Check it. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part)
    && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$itemId) $error = 'Choose what the customer collects.';
elseif (!$isDate($date)) $error = 'The date is required.';
elseif ($date > date('Y-m-d')) $error = 'The date is after today.';
elseif (!$cartons) $error = 'The cartons must be a whole number, 1 or more.';
elseif ($wrong) $error = 'Choose a room, a section and the cartons for each place.';
elseif (array_sum($places) !== $cartons) $error = "The cartons from the sections must add up to $cartons.";

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();

// 4. The lot of this line. It never changes, so we read it before the locks
$stmt = $pdo->prepare(
    "SELECT si.lot_id FROM sale_items si JOIN sales s ON s.id = si.sale_id
     WHERE si.id = ? AND s.sale_type = 'reserved'"
);
$stmt->execute([$itemId]);
$lotId = $stmt->fetchColumn();

$pdo->beginTransaction();
try {
    // 5. The request_id first. If it is already there, this pickup is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'pickup')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }
    if (!$lotId) throw new Exception('This reserved line is not there any more.');

    // 6. Lock the lot, then read what is left to collect
    $pdo->prepare('SELECT id FROM stock_lots WHERE id = ? FOR UPDATE')->execute([$lotId]);

    $stmt = $pdo->prepare(
        'SELECT si.cartons, s.sale_date FROM sale_items si JOIN sales s ON s.id = si.sale_id
         WHERE si.id = ? FOR UPDATE'
    );
    $stmt->execute([$itemId]);
    $item = $stmt->fetch();

    $stmt = $pdo->prepare('SELECT SUM(cartons) FROM pickups WHERE sale_item_id = ? FOR UPDATE');
    $stmt->execute([$itemId]);
    $left = $item['cartons'] - $stmt->fetchColumn();

    if ($cartons > $left) throw new Exception("Only $left cartons are left to collect.");
    if ($date < $item['sale_date']) {
        $day = date('j M Y', strtotime($item['sale_date']));
        throw new Exception("The sale was on $day. The date can't be before it.");
    }

    // 7. Lock the places of the cartons. A section can't give more than it has
    $stmt = $pdo->prepare('SELECT section_id, cartons FROM lot_locations WHERE lot_id = ? ORDER BY id FOR UPDATE');
    $stmt->execute([$lotId]);
    $inside = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // section id => cartons
    foreach ($places as $section => $count) {
        $have = $inside[$section] ?? 0;
        if ($count > $have) throw new Exception("A section has only $have of these cartons now. Choose the sections again.");
    }

    // 8. The cartons leave the rooms, one pickup for each section.
    //    cartons_left stays: it dropped on the day of the sale
    $addPickup = $pdo->prepare('INSERT INTO pickups (sale_item_id, section_id, pickup_date, cartons) VALUES (?, ?, ?, ?)');
    $dropPlace = $pdo->prepare('UPDATE lot_locations SET cartons = cartons - ? WHERE lot_id = ? AND section_id = ?');
    $addMovement = $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, from_section_id, cartons, pickup_id, movement_date)
         VALUES (?, 'out', ?, ?, ?, ?)"
    );
    $id = null; // the first pickup
    foreach ($places as $section => $count) {
        $addPickup->execute([$itemId, $section, $date, $count]);
        $pickupId = (int) $pdo->lastInsertId();
        $id ??= $pickupId;
        $dropPlace->execute([$count, $lotId, $section]);
        $addMovement->execute([$lotId, $section, $count, $pickupId, $date]);
    }

    $pdo->prepare('UPDATE requests SET ref_id = ? WHERE request_id = ?')->execute([$id, $requestId]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
