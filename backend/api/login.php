<?php
require_once __DIR__ . '/../config/config.php';
session_start();
header('Content-Type: application/json');

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent
$data = json_decode(file_get_contents('php://input'), true);
$username = trim($data['username'] ?? '');
$password = $data['password'] ?? '';
$ip = $_SERVER['REMOTE_ADDR'];

// 3. Locked after 5 wrong tries in 15 minutes
$stmt = db()->prepare(
    'SELECT COUNT(*) FROM login_attempts
     WHERE ip = ? AND success = 0 AND attempted_at > NOW() - INTERVAL 15 MINUTE'
);
$stmt->execute([$ip]);
if ($stmt->fetchColumn() >= 5) {
    http_response_code(429);
    echo json_encode(['ok' => false, 'error' => 'Too many tries. Wait 15 minutes.']);
    exit;
}

// 4. Find the user and check the password
$stmt = db()->prepare('SELECT id, username, password_hash FROM users WHERE username = ?');
$stmt->execute([$username]);
$user = $stmt->fetch();
$correct = $user && password_verify($password, $user['password_hash']);

// 5. Save this try
$stmt = db()->prepare(
    'INSERT INTO login_attempts (ip, username, attempted_at, success) VALUES (?, ?, NOW(), ?)'
);
$stmt->execute([$ip, mb_substr($username, 0, 50), $correct ? 1 : 0]);

if (!$correct) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'error' => 'Wrong username or password']);
    exit;
}

// 6. Correct: open the session
session_regenerate_id(true);
$_SESSION['user'] = ['id' => $user['id'], 'username' => $user['username']];
echo json_encode(['ok' => true, 'user' => $_SESSION['user']]);