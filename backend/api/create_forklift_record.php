<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: request_id, forklift_id, kind (fuel or oil), date, amount and note. It's a form, so the words are in $_POST.
//    amount = litres of diesel, kg of gas, or litres of oil. Diesel fuel also has litre_price in GHS, and usd_rate: 1 USD = ... GHS
$requestId = $_POST['request_id'] ?? '';
$forkliftId = filter_var($_POST['forklift_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$kind = $_POST['kind'] ?? '';
$date = $_POST['date'] ?? '';
$amount = $_POST['amount'] ?? '';
$price = $_POST['litre_price'] ?? '';
$rate = $_POST['usd_rate'] ?? '';
$note = trim($_POST['note'] ?? '');

// 3. Check it. A date is like 2026-12-25, and it is a real day. A number is like 45.5, more than 0, and it has a place in its column
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day) && checkdate($day[2], $day[3], $day[1]);
$isNumber = fn ($value, $digits, $decimals) => preg_match("/^\d{1,$digits}(\.\d{1,$decimals})?$/", $value) && $value > 0;

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!in_array($kind, ['fuel', 'oil'], true)) $error = 'Choose fuel or oil.';
elseif ($kind === 'fuel' && $amount === '') $error = 'Write how much fuel it took.';
elseif ($amount !== '' && !$isNumber($amount, 6, 2)) $error = 'The amount must be a number like 45.5, more than 0.';
elseif ($price !== '' && !$isNumber($price, 8, 2)) $error = 'The price of one litre must be a number like 15.20, more than 0.';
elseif ($rate !== '' && !$isNumber($rate, 6, 4)) $error = 'The dollar rate must be a number like 11.5, more than 0.';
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
    // 4. Lock the forklift, so nobody archives it or changes its type while we save
    $stmt = $pdo->prepare('SELECT fuel, archived_at FROM forklifts WHERE id = ? FOR UPDATE');
    $stmt->execute([$forkliftId]);
    $forklift = $stmt->fetch();

    // 5. The same form sent twice is saved once
    $stmt = $pdo->prepare('SELECT id FROM forklift_records WHERE request_id = ?');
    $stmt->execute([$requestId]);
    $id = $stmt->fetchColumn();

    if (!$id) {
        if (!$forklift) throw new Exception('This forklift does not exist.');
        if ($forklift['archived_at']) throw new Exception('This forklift is archived. Restore it first.');

        // 6. Money is only for the fuel of a diesel forklift, and there it must be complete
        $hasPrice = $kind === 'fuel' && $forklift['fuel'] === 'diesel';
        if ($hasPrice && ($price === '' || $rate === '')) throw new Exception('Write the price of one litre, and how many GHS is 1 USD.');
        if (!$hasPrice && ($price !== '' || $rate !== '')) throw new Exception('Only the fuel of a diesel forklift has a price.');

        // 7. Save it. What we paid is not saved: get_forklifts.php calculates it from these numbers
        $pdo->prepare(
            'INSERT INTO forklift_records (request_id, forklift_id, kind, record_date, amount, litre_price, usd_rate, note)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$requestId, $forkliftId, $kind, $date, $amount ?: null, $price ?: null, $rate ?: null, $note ?: null]);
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
