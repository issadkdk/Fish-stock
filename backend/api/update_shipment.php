<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, type, vessel, reference, arrival, production, expiry }
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$type = $data['type'] ?? '';
$vessel = trim($data['vessel'] ?? '');
$reference = trim($data['reference'] ?? '');
$arrival = $data['arrival'] ?? '';
$production = $data['production'] ?? '';
$expiry = $data['expiry'] ?? '';

// 3. Check it, like a new import. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part)
    && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!$id) $error = 'Choose the import to change.';
elseif (!in_array($type, ['vessel', 'container', 'opening'], true)) $error = 'Choose the type: vessel, container or opening stock.';
elseif ($vessel === '' || mb_strlen($vessel) > 100) $error = 'Write the name of the vessel, up to 100 letters.';
elseif (mb_strlen($reference) > 100) $error = 'The reference number is up to 100 letters.';
elseif (!$isDate($arrival) || !$isDate($production) || !$isDate($expiry)) $error = 'The 3 dates are required: arrival, production and expiry.';
elseif ($arrival > date('Y-m-d')) $error = 'The arrival date is after today.';
elseif ($expiry <= $production) $error = 'The expiry date must be after the production date.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();

// 4. The lots of this import. They are always the same ones, so we read them before the locks
$stmt = $pdo->prepare('SELECT id FROM stock_lots WHERE shipment_id = ? ORDER BY id');
$stmt->execute([$id]);
$lots = $stmt->fetchAll(PDO::FETCH_COLUMN);

$pdo->beginTransaction();
try {
    if (!$lots) throw new Exception('This import does not exist.');

    // 5. Lock the lots, always by id, so nobody sells them while the arrival date changes
    $stmt = $pdo->prepare('SELECT id FROM stock_lots WHERE id = ? FOR UPDATE');
    foreach ($lots as $lot) $stmt->execute([$lot]);

    // 6. The cartons can't arrive after somebody bought them, or did anything with them in the rooms
    $stmt = $pdo->prepare(
        'SELECT s.id, s.sale_date FROM sales s
         JOIN sale_items si ON si.sale_id = s.id
         JOIN stock_lots l ON l.id = si.lot_id
         WHERE l.shipment_id = ? AND s.sale_date < ?
         ORDER BY s.sale_date, s.id LIMIT 1'
    );
    $stmt->execute([$id, $arrival]);
    $sale = $stmt->fetch();
    if ($sale) {
        $day = date('j M Y', strtotime($sale['sale_date']));
        throw new Exception("Sale #{$sale['id']} sold these cartons on $day. The arrival can't be after it.");
    }

    $stmt = $pdo->prepare(
        "SELECT MIN(m.movement_date) FROM stock_movements m
         JOIN stock_lots l ON l.id = m.lot_id
         WHERE l.shipment_id = ? AND m.type <> 'in'"
    );
    $stmt->execute([$id]);
    $first = $stmt->fetchColumn();
    if ($first && $arrival > $first) {
        $day = date('j M Y', strtotime($first));
        throw new Exception("These cartons were moved, damaged, counted or fixed on $day. The arrival can't be after it.");
    }

    // 7. The vessel: the one we have, or a new one
    $stmt = $pdo->prepare('SELECT id FROM vessels WHERE name = ?');
    $stmt->execute([$vessel]);
    $vesselId = $stmt->fetchColumn();
    if (!$vesselId) {
        $pdo->prepare('INSERT INTO vessels (name) VALUES (?)')->execute([$vessel]);
        $vesselId = $pdo->lastInsertId();
    }

    // 8. Save it. The cartons came in on the arrival date, so the date of these movements changes too
    $pdo->prepare(
        'UPDATE shipments SET vessel_id = ?, type = ?, reference = ?, arrival_date = ?, production_date = ?, expiry_date = ?
         WHERE id = ?'
    )->execute([$vesselId, $type, $reference ?: null, $arrival, $production, $expiry, $id]);
    $pdo->prepare(
        "UPDATE stock_movements m JOIN stock_lots l ON l.id = m.lot_id
         SET m.movement_date = ?
         WHERE l.shipment_id = ? AND m.type = 'in'"
    )->execute([$arrival, $id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
