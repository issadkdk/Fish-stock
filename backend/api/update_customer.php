<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, name, phone, repeated }. The new name is in all the sales of this customer.
//    repeated = the screen already said that another customer has this name
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$name = trim($data['name'] ?? '');
$phone = trim($data['phone'] ?? '');

// 3. Check it
$error = '';
if (!$id) $error = 'Choose the customer to change.';
elseif ($name === '' || mb_strlen($name) > 100) $error = 'Write the name of the customer, up to 100 letters.';
elseif (mb_strlen($phone) > 30) $error = 'The phone number is up to 30 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. Lock the customer. Two customers may have the same name, but only after a yes from the screen
    $stmt = $pdo->prepare('SELECT id FROM customers WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    if (!$stmt->fetch()) throw new Exception('This customer does not exist.');

    $stmt = $pdo->prepare('SELECT id FROM customers WHERE name = ? AND id <> ? LIMIT 1');
    $stmt->execute([$name, $id]);
    if ($stmt->fetch() && empty($data['repeated'])) {
        throw new Exception('Another customer has this name. Save again to keep both.');
    }

    $pdo->prepare('UPDATE customers SET name = ?, phone = ? WHERE id = ?')->execute([$name, $phone ?: null, $id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
