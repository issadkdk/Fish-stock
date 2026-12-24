<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, name, sections: [{ id or null, code, row, col }] }
$data = json_decode(file_get_contents('php://input'), true);
$id = (int) ($data['id'] ?? 0);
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

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. Lock the room and its sections
    $stmt = $pdo->prepare('SELECT id FROM rooms WHERE id = ? AND archived_at IS NULL FOR UPDATE');
    $stmt->execute([$id]);
    if (!$stmt->fetch()) throw new Exception('This room does not exist, or it is archived.');

    $stmt = $pdo->prepare(
        'SELECT id, code, pos_row, pos_col FROM room_sections
         WHERE room_id = ? AND archived_at IS NULL ORDER BY id FOR UPDATE'
    );
    $stmt->execute([$id]);
    $before = array_column($stmt->fetchAll(), null, 'id'); // the key of each section is its id

    // 5. The sections that stay must still be there, in the same place
    $stay = array_filter($sections, fn ($section) => $section['id'] ?? null);
    foreach ($stay as $section) {
        $old = $before[$section['id']] ?? null;
        if (!$old || $old['pos_row'] != $section['row'] || $old['pos_col'] != $section['col']) {
            throw new Exception('The sections of this room changed. Open the room again.');
        }
    }

    // 6. Archive the sections that are gone, only the empty ones
    $cartons = $pdo->prepare('SELECT SUM(cartons) FROM lot_locations WHERE section_id = ? FOR UPDATE');
    $archive = $pdo->prepare('UPDATE room_sections SET archived_at = NOW() WHERE id = ?');
    foreach (array_diff_key($before, array_column($stay, null, 'id')) as $section) {
        $cartons->execute([$section['id']]);
        if ($cartons->fetchColumn() > 0) {
            throw new Exception("Section {$section['code']} has cartons, so it must stay.");
        }
        $archive->execute([$section['id']]);
    }

    // 7. New names in 2 steps, so A and B can change places: first a name that nobody can type
    //    (it starts with a space), then the real one
    $rename = $pdo->prepare('UPDATE room_sections SET code = ? WHERE id = ?');
    $renamed = array_filter($stay, fn ($section) => $before[$section['id']]['code'] !== trim($section['code']));
    foreach ($renamed as $section) $rename->execute([' ' . $section['id'], $section['id']]);
    foreach ($renamed as $section) $rename->execute([trim($section['code']), $section['id']]);

    // 8. Add the new sections, then the name of the room
    $add = $pdo->prepare('INSERT INTO room_sections (room_id, code, pos_row, pos_col) VALUES (?, ?, ?, ?)');
    foreach (array_diff_key($sections, $stay) as $section) {
        $add->execute([$id, trim($section['code']), $section['row'], $section['col']]);
    }
    $pdo->prepare('UPDATE rooms SET name = ?, grid_cols = ? WHERE id = ?')->execute([$name, $count / 2, $id]);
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
} catch (Exception $e) { // our own sentences, from the checks above
    $pdo->rollBack();
    http_response_code(409);
    echo json_encode(['ok' => false, 'error' => $e->getMessage()]);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
