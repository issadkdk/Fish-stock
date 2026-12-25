<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent. There is a picture, so it is a form and not JSON: the words are in $_POST
$username = trim($_POST['username'] ?? '');

$error = '';
if ($username === '') $error = 'Write your login name.';
elseif (mb_strlen($username) > 50) $error = 'The login name is too long: 50 letters at most.';

// 3. The new picture. No new picture = the old one stays.
//    The type comes from the file itself, because its name can lie
$photo = null;
$file = $_FILES['photo'] ?? null;
if (!$error && $file && $file['error'] !== UPLOAD_ERR_NO_FILE) {
    $info = $file['size'] > 0 ? @getimagesize($file['tmp_name']) : false; // [width, height, ..., 'mime' => type]
    if ($file['size'] > 1000000 || $file['error'] === UPLOAD_ERR_INI_SIZE) $error = 'Choose a picture under 1 MB.';
    elseif (!$info || !in_array($info['mime'], ['image/jpeg', 'image/png', 'image/webp'])) $error = 'Your picture must be a JPG, PNG or WebP picture.';
    else $photo = file_get_contents($file['tmp_name']);
}

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

// 4. Save
$id = $_SESSION['user']['id'];
$pdo = db();
$pdo->beginTransaction();
try {
    $pdo->prepare('UPDATE users SET username = ? WHERE id = ?')->execute([$username, $id]);
    if ($photo) {
        $pdo->prepare('UPDATE users SET photo = ?, photo_type = ? WHERE id = ?')->execute([$photo, $info['mime'], $id]);
    }
    $pdo->commit();
} catch (PDOException $e) {
    $pdo->rollBack();
    $taken = $e->errorInfo[1] === 1062; // a UNIQUE key of the database: another user has this name
    http_response_code($taken ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $taken ? 'Another user has this login name.' : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true]);
