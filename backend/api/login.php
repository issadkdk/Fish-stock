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

// 2. Read what React sent. A value that is not text (a list) counts as empty, so it never errors
$data = json_decode(file_get_contents('php://input'), true);
$username = is_string($data['username'] ?? null) ? trim($data['username']) : '';
$password = is_string($data['password'] ?? null) ? $data['password'] : '';
$ip = $_SERVER['REMOTE_ADDR'];

// 3. Find the user and check the password. We always check against a hash of the same cost,
//    even for an unknown user, so the answer takes the same time and never shows which names exist
$dummy = '$2y$10$CRik0iOzBzDcgWxPkj2cm..mylM/y.HO6kMzmf8EIAS4etrudljO.';
$stmt = db()->prepare('SELECT id, username, password_hash FROM users WHERE username = ?');
$stmt->execute([$username]);
$user = $stmt->fetch();
$correct = password_verify($password, $user ? $user['password_hash'] : $dummy) && (bool) $user;

// 4. Save this try first, so many tries at the same moment see each other and the lock can't be passed
db()->prepare('INSERT INTO login_attempts (ip, username, attempted_at, success) VALUES (?, ?, NOW(), ?)')
    ->execute([$ip, mb_substr($username, 0, 50), $correct ? 1 : 0]);

// 5. Locked after 5 wrong tries from this IP in 15 minutes (this try is already counted above)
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

if (!$correct) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'error' => 'Wrong username or password']);
    exit;
}

// 6. Correct: open the session
session_regenerate_id(true);
$_SESSION['user'] = ['id' => $user['id'], 'username' => $user['username']];
echo json_encode(['ok' => true, 'user' => $_SESSION['user']]);