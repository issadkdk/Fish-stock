<?php
require __DIR__ . '/../config/config.php';
header('Content-Type: application/json');

try {
    $tables = db()->query('SHOW TABLES')->rowCount();
    echo json_encode(['ok' => true, 'tables' => $tables]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Database connection failed']);
}