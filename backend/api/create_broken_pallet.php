<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent. There is a photo, so it is a form and not JSON: the words are in $_POST
$requestId = $_POST['request_id'] ?? '';
$type = $_POST['type'] ?? '';
$date = $_POST['date'] ?? '';
$description = trim(str_replace("\r\n", "\n", $_POST['description'] ?? '')); // a form sends 2 letters for a new line
$file = $_FILES['photo'] ?? null;

// 3. Check it. The type of the photo comes from the file itself, because its name can lie.
//    The PDF opens the photo pixel by pixel, so it can't have too many of them
$isDate = preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/', $date, $day) && checkdate($day[2], $day[3], $day[1]);
$info = $file && $file['size'] > 0 ? @getimagesize($file['tmp_name']) : false; // [width, height, ..., 'mime' => type]

$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!in_array($type, ['vessel', 'supply', 'room'], true)) $error = 'Choose the type of the pallet.';
elseif (!$file || $file['error'] === UPLOAD_ERR_NO_FILE) $error = 'Add a photo of the broken pallet.';
elseif ($file['size'] > 1000000 || $file['error'] === UPLOAD_ERR_INI_SIZE) $error = 'This photo is too big. Choose one under 1 MB.';
elseif (!$info || $info['mime'] !== 'image/jpeg') $error = 'The photo must be a JPG picture.';
elseif ($info[0] * $info[1] > 9000000) $error = 'This photo is too large. Choose one of 3000 x 3000 pixels at most.';
elseif ($description === '') $error = 'Write what happened to the pallet.';
elseif (mb_strlen($description) > 1000) $error = 'The description is too long, 1000 letters at most.';
elseif (!$isDate || $date > date('Y-m-d')) $error = 'Choose a day, today or before.';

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
        if ($have === 0) throw new Exception("You have no $type pallets. Count them first.");

        // 6. One report = 1 pallet. Its photo and its -1 are in the same row, so they are saved together or not at all
        $pdo->prepare(
            "INSERT INTO pallet_movements (request_id, pallet_type, kind, pallets, note, photo, photo_type, movement_date)
             VALUES (?, ?, 'broken', -1, ?, ?, 'image/jpeg', ?)"
        )->execute([$requestId, $type, $description, file_get_contents($file['tmp_name']), $date]);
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
