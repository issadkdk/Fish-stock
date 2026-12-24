<?php
require_once __DIR__ . '/../config/auth.php';

$customers = db()->query('SELECT id, name, phone FROM customers ORDER BY name, id')->fetchAll();

echo json_encode(['ok' => true, 'customers' => $customers]);
