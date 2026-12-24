<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent:
// { request_id, type, date, customer, name, phone, repeated,
//   lines: [{ lot, cartons, places: [{ section, cartons }] }] }
// customer = the id of a saved customer. Without it, the name and the phone are a new customer
$data = json_decode(file_get_contents('php://input'), true);
$requestId = $data['request_id'] ?? '';
$type = $data['type'] ?? '';
$date = $data['date'] ?? '';
$customerId = (int) ($data['customer'] ?? 0);
$name = trim($data['name'] ?? '');
$phone = trim($data['phone'] ?? '');

// 3. Check the sale. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part)
    && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!in_array($type, ['direct', 'reserved'], true)) $error = 'Choose the type: direct or reserved.';
elseif (!$isDate($date)) $error = 'The sale date is required.';
elseif ($date > date('Y-m-d')) $error = 'The sale date is after today.';
elseif (!$customerId && ($name === '' || mb_strlen($name) > 100)) $error = 'Write the name of the customer, up to 100 letters.';
elseif (!$customerId && mb_strlen($phone) > 30) $error = 'The phone number is up to 30 letters.';
elseif (empty($data['lines']) || !is_array($data['lines'])) $error = 'Add at least one product.';

// 4. Check each line, and put it in $lines with real numbers: lot id => line
$whole = ['options' => ['min_range' => 1, 'max_range' => 1000000]];
$lines = [];
foreach ($error ? [] : $data['lines'] as $index => $row) {
    $lotId = filter_var($row['lot'] ?? null, FILTER_VALIDATE_INT, $whole);
    $cartons = filter_var($row['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);

    // places: section id => cartons. Only a direct sale takes cartons out of the sections now
    $places = [];
    $wrong = false;
    foreach ($type === 'direct' ? $row['places'] ?? [] : [] as $place) {
        $section = filter_var($place['section'] ?? null, FILTER_VALIDATE_INT, $whole);
        $count = filter_var($place['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
        if (!$section || !$count) $wrong = true;
        else $places[$section] = ($places[$section] ?? 0) + $count;
    }

    $n = $index + 1;
    if (!$lotId) $error = "Line $n: choose the lot.";
    elseif (isset($lines[$lotId])) $error = "Line $n: this lot is there twice. Put all its cartons in one line.";
    elseif (!$cartons) $error = "Line $n: the cartons must be a whole number, 1 or more.";
    elseif ($wrong) $error = "Line $n: choose a room, a section and the cartons for each place.";
    elseif ($type === 'direct' && array_sum($places) !== $cartons) $error = "Line $n: the cartons from the sections must add up to $cartons.";
    if ($error) break;

    $lines[$lotId] = ['n' => $n, 'cartons' => $cartons, 'places' => $places];
}

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 5. The request_id first. If it is already there, this sale is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'sale')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    // 6. Lock the lots, always by id, and read their numbers after the lock
    $sorted = $lines;
    ksort($sorted);
    $stmt = $pdo->prepare(
        'SELECT l.cartons_left, s.arrival_date FROM stock_lots l
         JOIN shipments s ON s.id = l.shipment_id
         WHERE l.id = ? FOR UPDATE'
    );
    foreach ($sorted as $lotId => $line) {
        $stmt->execute([$lotId]);
        $lot = $stmt->fetch();
        $n = $line['n'];
        if (!$lot) throw new Exception("Line $n: this lot is not there any more. Choose it again.");
        if ($line['cartons'] > $lot['cartons_left']) {
            throw new Exception("Line $n: only {$lot['cartons_left']} cartons are left to sell.");
        }
        if ($date < $lot['arrival_date']) {
            $arrival = date('j M Y', strtotime($lot['arrival_date']));
            throw new Exception("Line $n: these cartons arrived on $arrival, after the sale date.");
        }
    }

    // 7. Then lock the places of the cartons. A section can't give more than it has
    $stmt = $pdo->prepare('SELECT section_id, cartons FROM lot_locations WHERE lot_id = ? ORDER BY id FOR UPDATE');
    foreach ($type === 'direct' ? $sorted : [] as $lotId => $line) {
        $stmt->execute([$lotId]);
        $inside = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // section id => cartons
        foreach ($line['places'] as $section => $cartons) {
            $have = $inside[$section] ?? 0;
            if ($cartons > $have) {
                throw new Exception("Line {$line['n']}: a section has only $have of these cartons now. Choose the sections again.");
            }
        }
    }

    // 8. The customer: a saved one, or a new one. A repeated name needs a yes from the screen
    $stmt = $pdo->prepare('SELECT id FROM customers WHERE ' . ($customerId ? 'id' : 'name') . ' = ?');
    $stmt->execute([$customerId ?: $name]);
    $found = $stmt->fetch();
    if ($customerId && !$found) throw new Exception('This customer is not there any more. Choose the customer again.');
    if (!$customerId) {
        if ($found && empty($data['repeated'])) {
            throw new Exception('There is already a customer with this name. Choose it, or save again to add another one.');
        }
        $pdo->prepare('INSERT INTO customers (name, phone) VALUES (?, ?)')->execute([$name, $phone ?: null]);
        $customerId = $pdo->lastInsertId();
    }

    // 9. The sale and its lines. The cartons to sell drop in both types
    $pdo->prepare('INSERT INTO sales (customer_id, sale_date, sale_type) VALUES (?, ?, ?)')
        ->execute([$customerId, $date, $type]);
    $id = (int) $pdo->lastInsertId();

    $addItem = $pdo->prepare('INSERT INTO sale_items (sale_id, lot_id, cartons) VALUES (?, ?, ?)');
    $dropLot = $pdo->prepare('UPDATE stock_lots SET cartons_left = cartons_left - ? WHERE id = ?');
    $addPickup = $pdo->prepare('INSERT INTO pickups (sale_item_id, section_id, pickup_date, cartons) VALUES (?, ?, ?, ?)');
    $dropPlace = $pdo->prepare('UPDATE lot_locations SET cartons = cartons - ? WHERE lot_id = ? AND section_id = ?');
    $addMovement = $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, from_section_id, cartons, pickup_id, movement_date)
         VALUES (?, 'out', ?, ?, ?, ?)"
    );
    foreach ($lines as $lotId => $line) {
        $addItem->execute([$id, $lotId, $line['cartons']]);
        $itemId = $pdo->lastInsertId();
        $dropLot->execute([$line['cartons'], $lotId]);

        // Direct sale: the cartons leave the rooms now, one pickup for each section
        foreach ($line['places'] as $section => $cartons) {
            $addPickup->execute([$itemId, $section, $date, $cartons]);
            $pickupId = $pdo->lastInsertId();
            $dropPlace->execute([$cartons, $lotId, $section]);
            $addMovement->execute([$lotId, $section, $cartons, $pickupId, $date]);
        }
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
