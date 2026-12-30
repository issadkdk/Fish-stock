<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent:
// { request_id, type, vessel, reference, arrival, production, expiry,
//   lines: [{ product, group, kg, cartons, places: [{ section, cartons }] }] }
$data = json_decode(file_get_contents('php://input'), true);
$requestId = $data['request_id'] ?? '';
$type = $data['type'] ?? '';
$vessel = trim($data['vessel'] ?? '');
$reference = trim($data['reference'] ?? '');
$arrival = $data['arrival'] ?? '';
$production = $data['production'] ?? '';
$expiry = $data['expiry'] ?? '';

// 3. Check the shipment. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part)
    && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!in_array($type, ['vessel', 'container', 'opening'], true)) $error = 'Choose the type: vessel, container or opening stock.';
elseif ($vessel === '' || mb_strlen($vessel) > 100) $error = 'Write the name of the vessel, up to 100 letters.';
elseif (mb_strlen($reference) > 100) $error = 'The reference number is up to 100 letters.';
elseif (!$isDate($arrival) || !$isDate($production) || !$isDate($expiry)) $error = 'The 3 dates are required: arrival, production and expiry.';
elseif ($arrival > date('Y-m-d')) $error = 'The arrival date is after today.';
elseif ($expiry <= $production) $error = 'The expiry date must be after the production date.';
elseif (empty($data['lines']) || !is_array($data['lines'])) $error = 'Add at least one product.';

// 4. Check each line, and put it in $lines with real numbers
$whole = ['options' => ['min_range' => 1, 'max_range' => 1000000]];
$lines = [];
foreach ($error ? [] : $data['lines'] as $index => $row) {
    $code = trim($row['product'] ?? '');
    $group = trim($row['group'] ?? '');
    $kg = is_numeric($row['kg'] ?? null) ? round($row['kg'], 2) : 0;
    $cartons = filter_var($row['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);

    // places: section id => cartons. The same section twice = one place with the total
    $places = [];
    $wrong = false;
    foreach ($row['places'] ?? [] as $place) {
        $section = filter_var($place['section'] ?? null, FILTER_VALIDATE_INT, $whole);
        $count = filter_var($place['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
        if (!$section || !$count) $wrong = true;
        else $places[$section] = ($places[$section] ?? 0) + $count;
    }
    $left = $cartons - array_sum($places);

    $n = $index + 1;
    if ($code === '' || mb_strlen($code) > 50) $error = "Line $n: write the product, up to 50 letters.";
    elseif (mb_strlen($group) > 100) $error = "Line $n: the group is up to 100 letters.";
    elseif ($kg <= 0 || $kg >= 10000) $error = "Line $n: write the weight of one carton in kg.";
    elseif (!$cartons) $error = "Line $n: the cartons must be a whole number, 1 or more.";
    elseif ($wrong) $error = "Line $n: choose a room, a section and the cartons for each place.";
    elseif ($left > 0) $error = "Line $n: $left cartons are not placed in a section yet.";
    elseif ($left < 0) $error = "Line $n: " . -$left . ' cartons too many are placed in the sections.';
    if ($error) break;

    $lines[] = ['code' => $code, 'group' => $group ?: null, 'kg' => $kg, 'cartons' => $cartons, 'places' => $places];
}

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 5. The request_id first. If it is already there, this import is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'import')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    // 6. The sections must be in use, and they stay like this until we finish
    $sections = [];
    foreach ($lines as $line) $sections += $line['places'];
    ksort($sections); // always the same order, by id
    $stmt = $pdo->prepare(
        'SELECT s.id FROM room_sections s JOIN rooms r ON r.id = s.room_id
         WHERE s.id = ? AND s.archived_at IS NULL AND r.archived_at IS NULL FOR UPDATE'
    );
    foreach (array_keys($sections) as $section) {
        $stmt->execute([$section]);
        if (!$stmt->fetch()) throw new Exception('A section you chose is not there any more. Choose the sections again.');
    }

    // 7. The products: the ones we have, or new ones
    $find = $pdo->prepare('SELECT id FROM products WHERE code = ?');
    $add = $pdo->prepare('INSERT INTO products (code, species) VALUES (?, ?)');
    $lots = [];
    foreach ($lines as $line) {
        $find->execute([$line['code']]);
        $productId = $find->fetchColumn();
        if (!$productId) {
            $add->execute([$line['code'], $line['group']]);
            $productId = $pdo->lastInsertId();
        }
        $lot = "$productId-{$line['kg']}"; // one lot = one product with one weight
        if (isset($lots[$lot])) {
            throw new Exception("{$line['code']}, {$line['kg']} kg is there twice. Put all its cartons in one line.");
        }
        $lots[$lot] = ['product_id' => $productId] + $line;
    }

    // 8. A section can't have the same product with other dates.
    // We look after the locks, so nobody can bring other goods there at the same time
    $stmt = $pdo->prepare(
        'SELECT r.name AS room, rs.code, p.code AS product, s.production_date, s.expiry_date
         FROM lot_locations ll
         JOIN room_sections rs ON rs.id = ll.section_id
         JOIN rooms r ON r.id = rs.room_id
         JOIN stock_lots l ON l.id = ll.lot_id
         JOIN products p ON p.id = l.product_id
         JOIN shipments s ON s.id = l.shipment_id
         WHERE ll.section_id = ? AND ll.cartons > 0 AND l.product_id = ?
           AND (s.production_date <> ? OR s.expiry_date <> ?)
         LIMIT 1'
    );
    foreach ($lots as $lot) {
        foreach (array_keys($lot['places']) as $section) {
            $stmt->execute([$section, $lot['product_id'], $production, $expiry]);
            $other = $stmt->fetch();
            if ($other) {
                $made = date('j M Y', strtotime($other['production_date']));
                $expires = date('j M Y', strtotime($other['expiry_date']));
                throw new Exception("Section {$other['code']} in {$other['room']} already has {$other['product']} with other dates (made $made, expires $expires). Choose another section.");
            }
        }
    }

    // 9. The vessel: the one we have, or a new one
    $stmt = $pdo->prepare('SELECT id FROM vessels WHERE name = ?');
    $stmt->execute([$vessel]);
    $vesselId = $stmt->fetchColumn();
    if (!$vesselId) {
        $pdo->prepare('INSERT INTO vessels (name) VALUES (?)')->execute([$vessel]);
        $vesselId = $pdo->lastInsertId();
    }

    // 10. The shipment, its lots, and where each carton is
    $pdo->prepare(
        'INSERT INTO shipments (vessel_id, type, reference, arrival_date, production_date, expiry_date)
         VALUES (?, ?, ?, ?, ?, ?)'
    )->execute([$vesselId, $type, $reference ?: null, $arrival, $production, $expiry]);
    $id = (int) $pdo->lastInsertId();

    $addLot = $pdo->prepare(
        'INSERT INTO stock_lots (shipment_id, product_id, carton_kg, cartons_received, cartons_left)
         VALUES (?, ?, ?, ?, ?)'
    );
    $addPlace = $pdo->prepare('INSERT INTO lot_locations (lot_id, section_id, cartons) VALUES (?, ?, ?)');
    $addMovement = $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, to_section_id, cartons, movement_date)
         VALUES (?, 'in', ?, ?, ?)"
    );
    foreach ($lots as $lot) {
        $addLot->execute([$id, $lot['product_id'], $lot['kg'], $lot['cartons'], $lot['cartons']]);
        $lotId = $pdo->lastInsertId();
        foreach ($lot['places'] as $section => $cartons) {
            $addPlace->execute([$lotId, $section, $cartons]);
            $addMovement->execute([$lotId, $section, $cartons, $arrival]);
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
