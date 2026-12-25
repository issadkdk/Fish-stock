<?php
require_once __DIR__ . '/../config/auth.php';

// The pictures are not here, only a short code of each one, or null when there is none.
// React writes the code in the address of the picture: a new picture has a new address, so it shows right away
$company = db()->query(
    'SELECT name, email, phone, address, MD5(logo) AS logo, MD5(background) AS background FROM company'
)->fetch();

$stmt = db()->prepare('SELECT username, MD5(photo) AS photo FROM users WHERE id = ?');
$stmt->execute([$_SESSION['user']['id']]);

echo json_encode(['ok' => true, 'company' => $company, 'user' => $stmt->fetch()]);
