<?php
require_once __DIR__ . '/../config/auth.php';

$company = db()->query('SELECT name FROM company')->fetch();

echo json_encode([
    'ok' => true,
    'company' => $company['name'] ?? '',
    'user' => $_SESSION['user'],
]);
