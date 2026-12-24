<?php
require_once __DIR__ . '/../config/auth.php';

$vessels = db()->query('SELECT id, name FROM vessels ORDER BY name')->fetchAll();

echo json_encode(['ok' => true, 'vessels' => $vessels]);
