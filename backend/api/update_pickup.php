<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, date }. Only the date changes here
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$date = $data['date'] ?? '';

// 3. Check it. A date is like 2026-12-25, and it is a real day
$isDate = fn ($date) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $part)
    && checkdate($part[2], $part[3], $part[1]);

$error = '';
if (!$id) $error = 'Choose the pickup to change.';
elseif (!$isDate($date)) $error = 'The date is required.';
elseif ($date > date('Y-m-d')) $error = 'The date is after today.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();

// 4. The lot and the sale of this pickup never change, so we read them before the locks
$stmt = $pdo->prepare(
    'SELECT si.lot_id, si.sale_id, s.sale_type FROM pickups pk
     JOIN sale_items si ON si.id = pk.sale_item_id
     JOIN sales s ON s.id = si.sale_id
     WHERE pk.id = ?'
);
$stmt->execute([$id]);
$pickup = $stmt->fetch();

$pdo->beginTransaction();
try {
    if (!$pickup) throw new Exception('This pickup does not exist.');
    if ($pickup['sale_type'] === 'direct') {
        throw new Exception('The cartons of a direct sale leave on the day of the sale. Change the sale date.');
    }

    // 5. Lock the lot, then read the date of the sale
    $pdo->prepare('SELECT id FROM stock_lots WHERE id = ? FOR UPDATE')->execute([$pickup['lot_id']]);
    $stmt = $pdo->prepare('SELECT sale_date FROM sales WHERE id = ?');
    $stmt->execute([$pickup['sale_id']]);
    $saleDate = $stmt->fetchColumn();
    if ($date < $saleDate) {
        $day = date('j M Y', strtotime($saleDate));
        throw new Exception("The sale was on $day. The date can't be before it.");
    }

    // 6. The pickup and its movement have the same date.
    //    A fixed number keeps the day of its fix, but it is never before the pickup
    $pdo->prepare('UPDATE pickups SET pickup_date = ? WHERE id = ?')->execute([$date, $id]);
    $pdo->prepare(
        "UPDATE stock_movements SET movement_date = IF(type = 'out', ?, GREATEST(DATE(created_at), ?)) WHERE pickup_id = ?"
    )->execute([$date, $date, $id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
