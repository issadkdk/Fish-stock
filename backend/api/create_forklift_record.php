<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent. A damage can have a photo, so it is a form and not JSON: the words are in $_POST.
//    All of them: request_id, forklift_id, kind (fuel, oil or damage), date and note.
//    Fuel and oil: amount = litres of diesel, kg of gas, or litres of oil. Diesel fuel also has litre_price in GHS, and usd_rate: 1 USD = ... GHS.
//    Damage: the note says what broke. If we want: part, photo, and fixed_on with fix_note = what was done
$requestId = $_POST['request_id'] ?? '';
$forkliftId = filter_var($_POST['forklift_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$kind = $_POST['kind'] ?? '';
$date = $_POST['date'] ?? '';
$amount = $_POST['amount'] ?? '';
$price = $_POST['litre_price'] ?? '';
$rate = $_POST['usd_rate'] ?? '';
$note = trim(str_replace("\r\n", "\n", $_POST['note'] ?? '')); // a form sends 2 letters for a new line
$part = trim($_POST['part'] ?? '');
$fixedOn = $_POST['fixed_on'] ?? '';
$fixNote = trim(str_replace("\r\n", "\n", $_POST['fix_note'] ?? ''));
$file = $_FILES['photo'] ?? null;
$hasPhoto = $file && $file['error'] !== UPLOAD_ERR_NO_FILE;

// 3. Check it. A date is like 2026-12-25: a real day, today or before. A number is like 45.5, more than 0, and it has a place in its column.
//    The type of the photo comes from the file itself, because its name can lie. The PDF opens it pixel by pixel, so it can't have too many of them
$isDamage = $kind === 'damage';
$info = $hasPhoto && $file['size'] > 0 ? @getimagesize($file['tmp_name']) : false; // [width, height, ..., 'mime' => type]
$isDate = fn ($value) => preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $value, $day)
    && checkdate($day[2], $day[3], $day[1]) && $value <= date('Y-m-d');
$isNumber = fn ($value, $digits, $decimals) => preg_match("/^\d{1,$digits}(\.\d{1,$decimals})?$/", $value) && $value > 0;

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!in_array($kind, ['fuel', 'oil', 'damage'], true)) $error = 'Choose fuel, oil or damage.';
elseif ($kind === 'fuel' && $amount === '') $error = 'Write how much fuel it took.';
elseif ($amount !== '' && !$isNumber($amount, 6, 2)) $error = 'The amount must be a number like 45.5, more than 0.';
elseif ($price !== '' && !$isNumber($price, 8, 2)) $error = 'The price of one litre must be a number like 15.20, more than 0.';
elseif ($rate !== '' && !$isNumber($rate, 6, 4)) $error = 'The dollar rate must be a number like 11.5, more than 0.';
elseif (!$isDate($date)) $error = 'Choose a day, today or before.';
elseif ($isDamage && !$note) $error = 'Write what broke.';
elseif (mb_strlen($note) > 1000) $error = 'The ' . ($isDamage ? 'description' : 'note') . ' is too long, 1000 letters at most.';
elseif ($isDamage && $amount !== '') $error = 'A damage has no litres.';
elseif (!$isDamage && ($part !== '' || $hasPhoto || $fixedOn !== '' || $fixNote !== '')) $error = 'Only a damage has a part, a photo and a day when it was fixed.';
elseif (mb_strlen($part) > 100) $error = 'The part is too long, 100 letters at most.';
elseif ($hasPhoto && ($file['size'] > 1000000 || $file['error'] === UPLOAD_ERR_INI_SIZE)) $error = 'This photo is too big. Choose one under 1 MB.';
elseif ($hasPhoto && (!$info || $info['mime'] !== 'image/jpeg')) $error = 'The photo must be a JPG picture.';
elseif ($hasPhoto && $info[0] * $info[1] > 9000000) $error = 'This photo is too large. Choose one of 3000 x 3000 pixels at most.';
elseif ($fixedOn !== '' && (!$isDate($fixedOn) || $fixedOn < $date)) $error = 'The day it was fixed must be from the day it broke to today.';
elseif ($fixedOn === '' && $fixNote !== '') $error = 'Choose the day it was fixed too.';
elseif (mb_strlen($fixNote) > 1000) $error = 'What was done is too long, 1000 letters at most.';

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
            'INSERT INTO forklift_records (request_id, forklift_id, kind, record_date, amount, litre_price, usd_rate, note,
                 part, photo, photo_type, fixed_on, fix_note)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $requestId, $forkliftId, $kind, $date, $amount ?: null, $price ?: null, $rate ?: null, $note ?: null,
            $part ?: null, $hasPhoto ? file_get_contents($file['tmp_name']) : null, $hasPhoto ? 'image/jpeg' : null,
            $fixedOn ?: null, $fixNote ?: null,
        ]);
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
