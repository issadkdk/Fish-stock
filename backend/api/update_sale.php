<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, date, customer, name, phone, repeated }. No carton numbers here.
//    customer = the id of a saved customer. Without it, the name and the phone are a new customer
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$date = $data['date'] ?? '';
$customerId = (int) ($data['customer'] ?? 0);
$name = trim($data['name'] ?? '');
$phone = trim($data['phone'] ?? '');

// 3. Check it, like a new sale. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part)
    && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!$id) $error = 'Choose the sale to change.';
elseif (!$isDate($date)) $error = 'The sale date is required.';
elseif ($date > date('Y-m-d')) $error = 'The sale date is after today.';
elseif (!$customerId && ($name === '' || mb_strlen($name) > 100)) $error = 'Write the name of the customer, up to 100 letters.';
elseif (!$customerId && mb_strlen($phone) > 30) $error = 'The phone number is up to 30 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();

// 4. The lots of this sale. They are always the same ones, so we read them before the locks
$stmt = $pdo->prepare('SELECT DISTINCT lot_id FROM sale_items WHERE sale_id = ? ORDER BY lot_id');
$stmt->execute([$id]);
$lots = $stmt->fetchAll(PDO::FETCH_COLUMN);

$pdo->beginTransaction();
try {
    if (!$lots) throw new Exception('This sale does not exist.');

    // 5. Lock the lots, always by id, so their arrival and their pickups stay like they are
    $stmt = $pdo->prepare('SELECT id FROM stock_lots WHERE id = ? FOR UPDATE');
    foreach ($lots as $lot) $stmt->execute([$lot]);

    // 6. The dates: arrival, then sale, then pickup
    $stmt = $pdo->prepare(
        'SELECT s.sale_type, MAX(sh.arrival_date) AS arrival, MIN(pk.pickup_date) AS pickup
         FROM sales s
         JOIN sale_items si ON si.sale_id = s.id
         JOIN stock_lots l ON l.id = si.lot_id
         JOIN shipments sh ON sh.id = l.shipment_id
         LEFT JOIN pickups pk ON pk.sale_item_id = si.id
         WHERE s.id = ?
         GROUP BY s.sale_type'
    );
    $stmt->execute([$id]);
    $sale = $stmt->fetch();
    $direct = $sale['sale_type'] === 'direct';
    if ($date < $sale['arrival']) {
        $day = date('j M Y', strtotime($sale['arrival']));
        throw new Exception("Some of these cartons arrived on $day, after this sale date.");
    }
    if (!$direct && $sale['pickup'] && $date > $sale['pickup']) {
        $day = date('j M Y', strtotime($sale['pickup']));
        throw new Exception("The customer already collected on $day. The sale date can't be after it.");
    }

    // 7. The customer: a saved one, or a new one. A repeated name needs a yes from the screen.
    //    When the same save arrives twice, the sale already has this new customer: we don't add another one
    if (!$customerId) {
        $stmt = $pdo->prepare(
            'SELECT c.id FROM customers c JOIN sales s ON s.customer_id = c.id
             WHERE s.id = ? AND c.name = ? AND c.phone <=> ?'
        );
        $stmt->execute([$id, $name, $phone ?: null]);
        $customerId = (int) $stmt->fetchColumn();
    }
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

    $pdo->prepare('UPDATE sales SET customer_id = ?, sale_date = ? WHERE id = ?')->execute([$customerId, $date, $id]);

    // 8. A fixed number keeps the day of its fix, but it is never before the sale
    $pdo->prepare(
        'UPDATE stock_movements m JOIN sale_items si ON si.id = m.sale_item_id
         SET m.movement_date = GREATEST(DATE(m.created_at), ?)
         WHERE si.sale_id = ?'
    )->execute([$date, $id]);

    // 9. The cartons of a direct sale leave on the day of the sale, so the dates of their pickups change with it
    if ($direct) {
        $pdo->prepare(
            "UPDATE stock_movements m
             JOIN pickups pk ON pk.id = m.pickup_id
             JOIN sale_items si ON si.id = pk.sale_item_id
             SET m.movement_date = IF(m.type = 'out', ?, GREATEST(DATE(m.created_at), ?))
             WHERE si.sale_id = ?"
        )->execute([$date, $date, $id]);
        $pdo->prepare(
            'UPDATE pickups pk JOIN sale_items si ON si.id = pk.sale_item_id SET pk.pickup_date = ? WHERE si.sale_id = ?'
        )->execute([$date, $id]);
    }
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
