<?php
require_once __DIR__ . '/../config/auth.php';
echo json_encode(['ok' => true, 'user' => $_SESSION['user']]);