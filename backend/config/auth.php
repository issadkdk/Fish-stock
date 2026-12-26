<?php
require_once __DIR__ . '/config.php';
session_start();
header('Content-Type: application/json');

if (!isset($_SESSION['user'])) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'error' => 'Not logged in']);
    exit;
}

// Accept a write only when it comes from the app itself, not from another site (CSRF).
// Old phone browsers over http send no Sec-Fetch-Site header, so a missing value is allowed.
$site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $site !== '' && $site !== 'same-origin') {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'This request did not come from the app.']);
    exit;
}