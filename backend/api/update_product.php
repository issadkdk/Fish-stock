<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, code, group }. The new name is in all the imports, the sales and the rooms
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$code = trim($data['code'] ?? '');
$group = trim($data['group'] ?? '');

// 3. Check it
$error = '';
if (!$id) $error = 'Choose the product to change.';
elseif ($code === '' || mb_strlen($code) > 50) $error = 'Write the name of the product, up to 50 letters.';
elseif (mb_strlen($group) > 100) $error = 'The group is up to 100 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. Lock the product. Two products can't have the same name
    $stmt = $pdo->prepare('SELECT id FROM products WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    if (!$stmt->fetch()) throw new Exception('This product does not exist.');

    $stmt = $pdo->prepare('SELECT code FROM products WHERE code = ? AND id <> ?');
    $stmt->execute([$code, $id]);
    $other = $stmt->fetchColumn();
    if ($other) throw new Exception("There is already a product named $other.");

    $pdo->prepare('UPDATE products SET code = ?, species = ? WHERE id = ?')->execute([$code, $group ?: null, $id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
