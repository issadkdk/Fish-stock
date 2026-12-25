<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, product, group, kg }. No carton numbers here.
//    product = a name. The group is only for a product we don't have yet
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$code = trim($data['product'] ?? '');
$group = trim($data['group'] ?? '');
$kg = is_numeric($data['kg'] ?? null) ? round($data['kg'], 2) : 0;

// 3. Check it, like a line of a new import
$error = '';
if (!$id) $error = 'Choose the line to change.';
elseif ($code === '' || mb_strlen($code) > 50) $error = 'Write the product, up to 50 letters.';
elseif (mb_strlen($group) > 100) $error = 'The group is up to 100 letters.';
elseif ($kg <= 0 || $kg >= 10000) $error = 'Write the weight of one carton in kg.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. Lock the lot
    $stmt = $pdo->prepare('SELECT shipment_id FROM stock_lots WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    $shipmentId = $stmt->fetchColumn();
    if (!$shipmentId) throw new Exception('This line does not exist.');

    // 5. The product: the one we have, or a new one
    $stmt = $pdo->prepare('SELECT id FROM products WHERE code = ?');
    $stmt->execute([$code]);
    $productId = $stmt->fetchColumn();
    if (!$productId) {
        $pdo->prepare('INSERT INTO products (code, species) VALUES (?, ?)')->execute([$code, $group ?: null]);
        $productId = $pdo->lastInsertId();
    }

    // 6. One import has the same product with the same weight only once
    $stmt = $pdo->prepare('SELECT id FROM stock_lots WHERE shipment_id = ? AND product_id = ? AND carton_kg = ? AND id <> ?');
    $stmt->execute([$shipmentId, $productId, $kg, $id]);
    if ($stmt->fetch()) throw new Exception("This import already has another line with $code, $kg kg.");

    $pdo->prepare('UPDATE stock_lots SET product_id = ?, carton_kg = ? WHERE id = ?')->execute([$productId, $kg, $id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
