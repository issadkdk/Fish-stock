<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { name, sections: [{ code, row, col }] }
$data = json_decode(file_get_contents('php://input'), true);
$name = trim($data['name'] ?? '');
$sections = $data['sections'] ?? [];
$count = count($sections);

// 3. Check it: 2 full rows, and each section with its own name
$codes = [];
$places = [];
foreach ($sections as $section) {
    $codes[] = mb_strtolower(trim($section['code'] ?? ''));
    $places[] = ($section['row'] ?? '') . '-' . ($section['col'] ?? '');
}
$grid = []; // every place that must be there: 1-1, 1-2 ... 2-1, 2-2 ...
for ($col = 1; $col <= $count / 2; $col++) {
    array_push($grid, "1-$col", "2-$col");
}

$error = '';
if ($name === '' || mb_strlen($name) > 50) $error = 'Write the name of the room, up to 50 letters.';
elseif ($count < 2 || $count > 26 || $count % 2 !== 0) $error = 'A room has 2 to 26 sections, always an even number.';
elseif (array_diff($grid, $places)) $error = 'The sections must fill 2 rows with no hole.';
elseif (in_array('', $codes)) $error = 'Write a name for each section.';
elseif (max(array_map('mb_strlen', $codes)) > 30) $error = 'The name of a section is up to 30 letters.';
elseif (count(array_unique($codes)) !== $count) $error = 'Two sections have the same name.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

// 4. Save the room and its sections together
$pdo = db();
$pdo->beginTransaction();
try {
    $pdo->prepare('INSERT INTO rooms (name, grid_cols) VALUES (?, ?)')->execute([$name, $count / 2]);
    $id = (int) $pdo->lastInsertId();

    $add = $pdo->prepare('INSERT INTO room_sections (room_id, code, pos_row, pos_col) VALUES (?, ?, ?, ?)');
    foreach ($sections as $section) {
        $add->execute([$id, trim($section['code']), $section['row'], $section['col']]);
    }
    $pdo->commit();
} catch (PDOException $e) {
    $pdo->rollBack();
    $error = 'Not saved. Try again.';
    if ($e->errorInfo[1] === 1062) { // a UNIQUE key of the database: the name is already there
        $error = str_contains($e->getMessage(), 'uq_section')
            ? 'Two sections have the same name.'
            : 'Another room has this name. Look in the archived rooms too.';
    }
    http_response_code($e->errorInfo[1] === 1062 ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
