<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, action }. action = cancel, or fix for a damage.
//    Fix also sends { fixed_on, fix_note }: the day, and what was done if we want
$data = json_decode(file_get_contents('php://input'), true);
$id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$action = $data['action'] ?? '';
$fixedOn = $data['fixed_on'] ?? '';
$fixNote = trim($data['fix_note'] ?? '');

// 3. Check it. A date is like 2026-12-25, and it is a real day
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $fixedOn, $day) && checkdate($day[2], $day[3], $day[1]);

$error = '';
if (!in_array($action, ['cancel', 'fix'], true)) $error = 'Choose cancel or fix.';
elseif ($action === 'fix' && (!$isDate || $fixedOn > date('Y-m-d'))) $error = 'Choose the day it was fixed, today or before.';
elseif (mb_strlen($fixNote) > 1000) $error = 'What was done is too long, 1000 letters at most.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$stmt = db()->prepare('SELECT id FROM forklift_records WHERE id = ?');
$stmt->execute([$id]);
if (!$stmt->fetch()) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'This record does not exist.']);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. Lock the record, so 2 people don't change it at the same moment
    $stmt = $pdo->prepare('SELECT kind, record_date, fixed_on, cancelled_at FROM forklift_records WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    $record = $stmt->fetch();

    if ($action === 'cancel') {
        // 5. The row stays, with the time when it was cancelled. Cancelled twice: the first time stays
        $pdo->prepare('UPDATE forklift_records SET cancelled_at = COALESCE(cancelled_at, NOW()) WHERE id = ?')->execute([$id]);
    } else {
        // 6. Only an open damage can be fixed
        if ($record['kind'] !== 'damage') throw new Exception('Only a damage can be fixed.');
        if ($record['cancelled_at']) throw new Exception('This damage is cancelled.');
        if ($record['fixed_on']) throw new Exception('This damage is already fixed.');
        if ($fixedOn < $record['record_date']) throw new Exception('It can\'t be fixed before the day it broke.');

        $pdo->prepare('UPDATE forklift_records SET fixed_on = ?, fix_note = ? WHERE id = ?')->execute([$fixedOn, $fixNote ?: null, $id]);
    }
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true]);
