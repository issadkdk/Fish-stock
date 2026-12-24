<?php
require_once __DIR__ . '/../config/auth.php';

// All the products: the code, and its group (species)
$products = db()->query('SELECT id, code, species FROM products ORDER BY code')->fetchAll();

echo json_encode(['ok' => true, 'products' => $products]);
