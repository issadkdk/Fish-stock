<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Cancel one movement: { id }. The row stays, with the time when it was cancelled
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

$pdo = db();
$stmt = $pdo->prepare('SELECT pallet_type FROM pallet_movements WHERE id = ?');
$stmt->execute([$id]);
$type = $stmt->fetchColumn(); // the type of a movement never changes

if (!$type) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This movement does not exist.']);
    exit;
}

$pdo->beginTransaction();
try {
    // 3. Lock the rows of this type, like in create_pallet_movement.php, and read the movement after the lock
    $stmt = $pdo->prepare('SELECT SUM(pallets) FROM pallet_movements WHERE pallet_type = ? AND cancelled_at IS NULL FOR UPDATE');
    $stmt->execute([$type]);
    $have = (int) $stmt->fetchColumn();

    $stmt = $pdo->prepare('SELECT pallets, cancelled_at FROM pallet_movements WHERE id = ?');
    $stmt->execute([$id]);
    $movement = $stmt->fetch();

    // 4. Already cancelled: there is nothing to change
    if (!$movement['cancelled_at']) {
        // 5. A later count saw the real number, so what is before it stays as it is
        $stmt = $pdo->prepare(
            "SELECT id FROM pallet_movements
             WHERE pallet_type = ? AND kind = 'count' AND cancelled_at IS NULL AND id > ? LIMIT 1"
        );
        $stmt->execute([$type, $id]);
        if ($stmt->fetch()) throw new Exception('You counted after this. Write a new count instead.');

        // 6. The number never goes under 0
        if ($have - $movement['pallets'] < 0) {
            throw new Exception("You have only $have $type " . ($have === 1 ? 'pallet' : 'pallets') . " now, so these {$movement['pallets']} can't be taken back.");
        }

        $pdo->prepare('UPDATE pallet_movements SET cancelled_at = NOW() WHERE id = ?')->execute([$id]);
    }
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not cancelled. Try again.']);
    exit;
}

echo json_encode(['ok' => true]);
