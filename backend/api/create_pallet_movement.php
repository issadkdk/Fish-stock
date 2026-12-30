<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, type, kind, pallets, date, note }. kind = in, out or count.
//    For a count, pallets is the number that is really there, and the day is always today
$data = json_decode(file_get_contents('php://input'), true);
$requestId = $data['request_id'] ?? '';
$type = $data['type'] ?? '';
$kind = $data['kind'] ?? '';
$isCount = $kind === 'count';
$pallets = filter_var($data['pallets'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => $isCount ? 0 : 1, 'max_range' => 1000000]]);
$date = $isCount ? date('Y-m-d') : ($data['date'] ?? '');
$note = trim($data['note'] ?? '');

// 3. Check it. A date is like 2026-12-25, and it is a real day
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day) && checkdate($day[2], $day[3], $day[1]);

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!in_array($type, ['vessel', 'supply', 'room'], true)) $error = 'Choose the type of the pallets.';
elseif (!in_array($kind, ['in', 'out', 'count'], true)) $error = 'Choose in, out or count.';
elseif ($pallets === false) $error = 'The pallets must be a whole number, ' . ($isCount ? '0' : '1') . ' or more.';
elseif (!$isDate || $date > date('Y-m-d')) $error = 'Choose a day, today or before.';
elseif (mb_strlen($note) > 1000) $error = 'The note is too long, 1000 letters at most.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. Lock the rows of this type and sum them: this is how many we have
    $stmt = $pdo->prepare('SELECT SUM(pallets) FROM pallet_movements WHERE pallet_type = ? AND cancelled_at IS NULL FOR UPDATE');
    $stmt->execute([$type]);
    $have = (int) $stmt->fetchColumn();

    // 5. The same form sent twice is saved once
    $stmt = $pdo->prepare('SELECT id FROM pallet_movements WHERE request_id = ?');
    $stmt->execute([$requestId]);
    $id = $stmt->fetchColumn();

    if (!$id) {
        // 6. Nothing can go out when it is not here
        if ($kind === 'out' && $have === 0) throw new Exception("You have no $type pallets. Count them first.");
        if ($kind === 'out' && $pallets > $have) {
            throw new Exception("You have only $have $type " . ($have === 1 ? 'pallet.' : 'pallets.'));
        }

        // 7. Save it. A count saves the difference, so the sum becomes the number that is really there
        $change = ['in' => $pallets, 'out' => -$pallets, 'count' => $pallets - $have][$kind];
        $pdo->prepare(
            'INSERT INTO pallet_movements (request_id, pallet_type, kind, pallets, counted, note, movement_date)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([$requestId, $type, $kind, $change, $isCount ? $pallets : null, $note ?: null, $date]);
        $id = (int) $pdo->lastInsertId();
    }
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
