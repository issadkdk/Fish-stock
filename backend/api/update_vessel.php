<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, name }. The new name is in all the imports of this vessel
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$name = trim($data['name'] ?? '');

// 3. Check it
$error = '';
if (!$id) $error = 'Choose the vessel to change.';
elseif ($name === '' || mb_strlen($name) > 100) $error = 'Write the name of the vessel, up to 100 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. Lock the vessel. Two vessels can't have the same name
    $stmt = $pdo->prepare('SELECT id FROM vessels WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    if (!$stmt->fetch()) throw new Exception('This vessel does not exist.');

    $stmt = $pdo->prepare('SELECT name FROM vessels WHERE name = ? AND id <> ?');
    $stmt->execute([$name, $id]);
    $other = $stmt->fetchColumn();
    if ($other) throw new Exception("There is already a vessel named $other.");

    $pdo->prepare('UPDATE vessels SET name = ? WHERE id = ?')->execute([$name, $id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
