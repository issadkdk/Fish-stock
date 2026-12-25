<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent. There are pictures, so it is a form and not JSON: the words are in $_POST
$name = trim($_POST['name'] ?? '');
$email = trim($_POST['email'] ?? '');
$phone = trim($_POST['phone'] ?? '');
$address = trim($_POST['address'] ?? '');

$error = '';
if ($name === '') $error = 'Write the name of the company.';
elseif (mb_strlen($name) > 100) $error = 'The name is too long: 100 letters at most.';
elseif ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) $error = 'This email is not right. Write it like name@company.com.';
elseif (mb_strlen($email) > 100) $error = 'The email is too long: 100 letters at most.';
elseif (mb_strlen($phone) > 30) $error = 'The phone is too long: 30 letters at most.';
elseif (mb_strlen($address) > 255) $error = 'The address is too long: 255 letters at most.';

// 3. The new pictures. No new picture = the old one stays.
//    The type comes from the file itself, because its name can lie
$pictures = [];
foreach (['logo', 'background'] as $picture) {
    $file = $_FILES[$picture] ?? null;
    if ($error || !$file || $file['error'] === UPLOAD_ERR_NO_FILE) continue;

    $info = $file['size'] > 0 ? @getimagesize($file['tmp_name']) : false; // [width, height, ..., 'mime' => type]
    if ($file['size'] > 1000000 || $file['error'] === UPLOAD_ERR_INI_SIZE) $error = "Choose a $picture under 1 MB.";
    elseif (!$info || !in_array($info['mime'], ['image/jpeg', 'image/png', 'image/webp'])) $error = "The $picture must be a JPG, PNG or WebP picture.";
    elseif ($picture === 'logo' && $info[0] * $info[1] > 9000000) $error = 'This logo is too large. Choose one of 3000 x 3000 pixels at most.';
    else $pictures[$picture] = [file_get_contents($file['tmp_name']), $info['mime']];
}

// 4. The PDFs read the logo pixel by pixel, and a big one needs many seconds. So we save a small copy of it,
//    600 x 200 pixels at most. It is a PNG, because a PNG keeps the transparent part
if (!$error && isset($pictures['logo'])) {
    $big = @imagecreatefromstring($pictures['logo'][0]);
    if ($big) {
        $scale = min(1, 600 / imagesx($big), 200 / imagesy($big));
        $width = (int) ceil(imagesx($big) * $scale);
        $height = (int) ceil(imagesy($big) * $scale);
        $small = imagecreatetruecolor($width, $height);
        imagealphablending($small, false);
        imagesavealpha($small, true);
        imagefill($small, 0, 0, 0x7F000000); // all transparent
        // some PNGs have one clear colour in place of a transparent part: only imagecopyresized jumps over it
        $copy = imageistruecolor($big) && imagecolortransparent($big) >= 0 ? 'imagecopyresized' : 'imagecopyresampled';
        $copy($small, $big, 0, 0, 0, 0, $width, $height, imagesx($big), imagesy($big));
        ob_start(); // imagepng writes the picture out: we catch it here
        imagepng($small);
        $pictures['logo'] = [ob_get_clean(), 'image/png'];
    } else {
        $error = "We can't open this logo. Save it again as a PNG or a JPG.";
    }
}

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

// 5. Save. Each picture alone, because the database can refuse more than 1 MB in one time
$pdo = db();
$pdo->beginTransaction();
try {
    $pdo->prepare('UPDATE company SET name = ?, email = ?, phone = ?, address = ?')
        ->execute([$name, $email ?: null, $phone ?: null, $address ?: null]);
    foreach ($pictures as $picture => $data) {
        $pdo->prepare("UPDATE company SET $picture = ?, {$picture}_type = ?")->execute($data);
    }
    $pdo->commit();
} catch (PDOException) {
    $pdo->rollBack();
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true]);
