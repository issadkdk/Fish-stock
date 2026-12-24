<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

$data = json_decode(file_get_contents('php://input'), true);
$id = (int) ($data['id'] ?? 0);

$pdo = db();
$pdo->beginTransaction();
try {
    // 2. Lock the room and its sections, so no carton can come in now
    $stmt = $pdo->prepare('SELECT id FROM rooms WHERE id = ? AND archived_at IS NULL FOR UPDATE');
    $stmt->execute([$id]);
    if (!$stmt->fetch()) throw new Exception('This room does not exist, or it is already archived.');
    $pdo->prepare('SELECT id FROM room_sections WHERE room_id = ? ORDER BY id FOR UPDATE')->execute([$id]);

    // 3. Only an empty room
    $stmt = $pdo->prepare(
        'SELECT SUM(ll.cartons) FROM lot_locations ll
         JOIN room_sections s ON s.id = ll.section_id
         WHERE s.room_id = ? FOR UPDATE'
    );
    $stmt->execute([$id]);
    $cartons = (int) $stmt->fetchColumn();
    if ($cartons > 0) {
        throw new Exception('This room still has ' . number_format($cartons) . ' cartons. Only an empty room can be archived.');
    }

    $pdo->prepare('UPDATE rooms SET archived_at = NOW() WHERE id = ?')->execute([$id]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
