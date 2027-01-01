<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, action }. action = archive, restore or edit.
//    Edit also sends { name, fuel, model, oil_days, oil_from }. No oil_days = no reminder
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$action = $data['action'] ?? '';
$name = trim($data['name'] ?? '');
$fuel = $data['fuel'] ?? '';
$model = trim($data['model'] ?? '');
$hasOil = ($data['oil_days'] ?? '') !== '';
$oilDays = $hasOil ? filter_var($data['oil_days'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 1000]]) : null;
$oilFrom = $hasOil ? ($data['oil_from'] ?? '') : null;

// 3. Check it, like in create_forklift.php
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $oilFrom ?? '', $day) && checkdate($day[2], $day[3], $day[1]);

$error = '';
if (!in_array($action, ['edit', 'archive', 'restore'], true)) $error = 'Choose edit, archive or restore.';
elseif ($action === 'edit') {
    if ($name === '') $error = 'Write the name of the forklift.';
    elseif (mb_strlen($name) > 100) $error = 'The name is too long, 100 letters at most.';
    elseif (!in_array($fuel, ['diesel', 'gas'], true)) $error = 'Choose diesel or gas.';
    elseif (mb_strlen($model) > 100) $error = 'The model is too long, 100 letters at most.';
    elseif ($oilDays === false) $error = 'The days must be a whole number, from 1 to 1000.';
    elseif ($hasOil && (!$isDate || $oilFrom > date('Y-m-d'))) $error = 'Choose the day of the last oil change, today or before.';
}

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$stmt = db()->prepare('SELECT id FROM forklifts WHERE id = ?');
$stmt->execute([$id]);
if (!$stmt->fetch()) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This forklift does not exist.']);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    if ($action === 'edit') {
        // 4. Lock the forklift, so nobody saves a fuel while we change its type
        $stmt = $pdo->prepare('SELECT fuel FROM forklifts WHERE id = ? FOR UPDATE');
        $stmt->execute([$id]);
        $oldFuel = $stmt->fetchColumn();

        // 5. Litres can't become kg: after the first fuel the type stays, also when this fuel was cancelled
        $stmt = $pdo->prepare("SELECT id FROM forklift_records WHERE forklift_id = ? AND kind = 'fuel' LIMIT 1");
        $stmt->execute([$id]);
        if ($fuel !== $oldFuel && $stmt->fetch()) throw new Exception("This forklift already has fuel, so its type can't change.");

        $pdo->prepare('UPDATE forklifts SET name = ?, fuel = ?, model = ?, oil_days = ?, oil_from = ? WHERE id = ?')
            ->execute([$name, $fuel, $model ?: null, $oilDays, $oilFrom, $id]);
    } else {
        // 6. An archived forklift keeps everything, and it can come back any time. Archived twice: the first time stays
        $archivedAt = $action === 'archive' ? 'COALESCE(archived_at, NOW())' : 'NULL';
        $pdo->prepare("UPDATE forklifts SET archived_at = $archivedAt WHERE id = ?")->execute([$id]);
    }
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    $isTaken = !$ours && $e->errorInfo[1] === 1062; // a UNIQUE key of the database: another forklift has this name
    $error = $ours ? $e->getMessage() : 'Not saved. Try again.';
    if ($isTaken) $error = "There is already a forklift with the name \"$name\". Look in the archived ones too.";
    http_response_code($ours || $isTaken ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

echo json_encode(['ok' => true]);
