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

// 2. The room comes back with the same name and the same sections
$stmt = db()->prepare('UPDATE rooms SET archived_at = NULL WHERE id = ? AND archived_at IS NOT NULL');
$stmt->execute([$id]);

if ($stmt->rowCount() === 0) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This room is not in the archive.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
