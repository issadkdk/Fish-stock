<?php
// Open without a session: the login page shows the company name before anyone logs in.
// Only the name, never the email, phone or address.
require_once __DIR__ . '/../config/config.php';
header('Content-Type: application/json');

$company = db()->query('SELECT name FROM company')->fetch();

echo json_encode(['ok' => true, 'name' => $company['name'] ?? '']);
