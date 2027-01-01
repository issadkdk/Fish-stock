<?php
require_once __DIR__ . '/../config/auth.php';

// /api/get_image.php?name=logo -> the picture itself, not JSON
$name = $_GET['name'] ?? '';
$image = null;

if ($name === 'profile') {
    $stmt = db()->prepare('SELECT photo AS data, photo_type AS type FROM users WHERE id = ?');
    $stmt->execute([$_SESSION['user']['id']]);
    $image = $stmt->fetch();
}
if ($name === 'logo') {
    $image = db()->query('SELECT logo AS data, logo_type AS type FROM company')->fetch();
}
if ($name === 'background') {
    $image = db()->query('SELECT background AS data, background_type AS type FROM company')->fetch();
}
if ($name === 'pallet') { // the photo of a broken pallet: name=pallet&id=5
    $stmt = db()->prepare('SELECT photo AS data, photo_type AS type FROM pallet_movements WHERE id = ?');
    $stmt->execute([$_GET['id'] ?? 0]);
    $image = $stmt->fetch();
}

if ($name === 'forklift') { // the photo of a damage: name=forklift&id=5
    $stmt = db()->prepare('SELECT photo AS data, photo_type AS type FROM forklift_records WHERE id = ?');
    $stmt->execute([$_GET['id'] ?? 0]);
    $image = $stmt->fetch();
}

if (!$image || !$image['data']) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'No picture']);
    exit;
}

header('Content-Type: ' . $image['type']);
header('Cache-Control: private, max-age=300'); // the browser keeps it 5 minutes
echo $image['data'];
