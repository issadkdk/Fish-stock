<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, name, fuel, model, oil_days, oil_from }. No oil_days = no reminder
$data = json_decode(file_get_contents('php://input'), true);
$requestId = $data['request_id'] ?? '';
$name = trim($data['name'] ?? '');
$fuel = $data['fuel'] ?? '';
$model = trim($data['model'] ?? '');
$hasOil = ($data['oil_days'] ?? '') !== '';
$oilDays = $hasOil ? filter_var($data['oil_days'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 1000]]) : null;
$oilFrom = $hasOil ? ($data['oil_from'] ?? '') : null;

// 3. Check it. A date is like 2026-12-25, and it is a real day
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $oilFrom ?? '', $day) && checkdate($day[2], $day[3], $day[1]);

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif ($name === '') $error = 'Write the name of the forklift.';
elseif (mb_strlen($name) > 100) $error = 'The name is too long, 100 letters at most.';
elseif (!in_array($fuel, ['diesel', 'gas'], true)) $error = 'Choose diesel or gas.';
elseif (mb_strlen($model) > 100) $error = 'The model is too long, 100 letters at most.';
elseif ($oilDays === false) $error = 'The days must be a whole number, from 1 to 1000.';
elseif ($hasOil && (!$isDate || $oilFrom > date('Y-m-d'))) $error = 'Choose the day of the last oil change, today or before.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

// 4. Save it. The table says no to a name or a form that is there already
try {
    db()->prepare('INSERT INTO forklifts (request_id, name, fuel, model, oil_days, oil_from) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$requestId, $name, $fuel, $model ?: null, $oilDays, $oilFrom]);
    $id = (int) db()->lastInsertId();
} catch (PDOException $e) {
    // 5. The same form sent twice is saved once
    $stmt = db()->prepare('SELECT id FROM forklifts WHERE request_id = ?');
    $stmt->execute([$requestId]);
    $id = $stmt->fetchColumn();

    if (!$id) {
        $isTaken = $e->errorInfo[1] === 1062; // a UNIQUE key of the database: another forklift has this name
        http_response_code($isTaken ? 409 : 500);
        echo json_encode(['ok' => false, 'error' => $isTaken
            ? "There is already a forklift with the name \"$name\". Look in the archived ones too."
            : 'Not saved. Try again.']);
        exit;
    }
}

echo json_encode(['ok' => true, 'id' => $id]);
