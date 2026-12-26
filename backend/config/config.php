<?php
// Never show a PHP error to the browser: the message can leak the server path. Answer JSON instead.
ini_set('display_errors', '0');
set_exception_handler(function () {
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode(['ok' => false, 'error' => 'Something went wrong. Try again.']);
    }
});

require_once __DIR__ . '/db_settings.php';
date_default_timezone_set('Africa/Accra');
session_set_cookie_params([
    'httponly' => true,
    'samesite' => 'Lax',
    'secure' => !empty($_SERVER['HTTPS']),
]);

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO(
            'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER,
            DB_PASS,
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );
        $pdo->exec("SET SESSION sql_mode = CONCAT(@@sql_mode, ',STRICT_TRANS_TABLES')");
        $pdo->exec("SET time_zone = '+00:00'"); // Africa/Accra = UTC+0, no DST
    }
    return $pdo;
}