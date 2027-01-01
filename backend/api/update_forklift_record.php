<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Cancel one record: { id }. The row stays, with the time when it was cancelled
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

$stmt = db()->prepare('SELECT id FROM forklift_records WHERE id = ?');
$stmt->execute([$id]);
if (!$stmt->fetch()) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This record does not exist.']);
    exit;
}

// 3. Already cancelled: the first time stays
db()->prepare('UPDATE forklift_records SET cancelled_at = COALESCE(cancelled_at, NOW()) WHERE id = ?')->execute([$id]);

echo json_encode(['ok' => true]);
