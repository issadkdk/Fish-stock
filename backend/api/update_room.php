<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { id, name, width, length, height, door, sections: [{ id or null, code, x, y, width, length }],
//    known: [4, 5] = the ids of the sections that were in the room when the form was opened }
$data = json_decode(file_get_contents('php://input'), true);
$id = (int) ($data['id'] ?? 0);
$name = trim($data['name'] ?? '');
$sections = $data['sections'] ?? [];

// 3. Check the room, then each section. All the measures are in meters
$measures = fn ($item, $keys) => array_map(fn ($key) => is_numeric($item[$key] ?? null) ? round($item[$key], 2) : -1, $keys);
[$width, $length, $height, $door] = $measures($data, ['width', 'length', 'height', 'door']);

$error = '';
if ($name === '' || mb_strlen($name) > 50) $error = 'Write the name of the room, up to 50 letters.';
elseif ($width < 3 || $width > 100 || $length < 2 || $length > 100) $error = 'A room is 3 to 100 m wide and 2 to 100 m long.';
elseif ($height < 2 || $height > 15) $error = 'The height is 2 to 15 m.';
elseif ($door < 0 || $door + 2.4 > $width + 0.001) $error = 'The door is 2.4 m wide, and it must be inside its wall.';
elseif (count($sections) > 100) $error = 'A room has up to 100 sections.';

$codes = [];
$places = []; // the sections we checked: name, left, front, right, back
foreach ($error ? [] : $sections as $index => $section) {
    $code = trim($section['code'] ?? '');
    [$x, $y, $wide, $long] = $measures($section, ['x', 'y', 'width', 'length']);
    if ($code === '' || mb_strlen($code) > 30) $error = 'Write a name for each section, up to 30 letters.';
    elseif (in_array(mb_strtolower($code), $codes, true)) $error = "Two sections have the name $code.";
    elseif ($wide < 1 || $long < 1) $error = "Section $code is too small. It is 1 m or more on each side.";
    elseif ($x < 0 || $y < 0 || $x + $wide > $width + 0.001 || $y + $long > $length + 0.001) $error = "Section $code goes out of the room.";
    elseif ($y < 1.5 && $x < $door + 2.4 - 0.001 && $x + $wide > $door + 0.001) $error = "Section $code blocks the door. Leave 1.5 m free in front of it.";
    foreach ($places as [$other, $left, $front, $right, $back]) {
        if ($x < $right - 0.001 && $x + $wide > $left + 0.001 && $y < $back - 0.001 && $y + $long > $front + 0.001) {
            $error = $error ?: "Section $code is on section $other.";
        }
    }
    if ($error) break;
    $codes[] = mb_strtolower($code);
    $places[] = [$code, $x, $y, $x + $wide, $y + $long];
}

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
        'SELECT id, code FROM room_sections
         WHERE room_id = ? AND archived_at IS NULL ORDER BY id FOR UPDATE'
    );
    $stmt->execute([$id]);
    $before = array_column($stmt->fetchAll(), null, 'id'); // the key of each section is its id

    // 5. The sections that stay must still be there. They can move with their cartons.
    //    And no new one that the form never showed: another phone or an import added it, and step 6 would take it out
    $stay = array_filter($sections, fn ($section) => $section['id'] ?? null);
    $gone = array_diff_key(array_column($stay, null, 'id'), $before);
    $new = array_diff_key($before, array_flip($data['known'] ?? []));
    if ($gone || $new) throw new Exception('The sections of this room changed. Open the room again.');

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

    // 8. The place and the size of each section, then the new sections, then the room
    $place = $pdo->prepare('UPDATE room_sections SET x_m = ?, y_m = ?, width_m = ?, length_m = ? WHERE id = ?');
    foreach ($stay as $section) {
        $place->execute([$section['x'], $section['y'], $section['width'], $section['length'], $section['id']]);
    }
    $add = $pdo->prepare('INSERT INTO room_sections (room_id, code, x_m, y_m, width_m, length_m) VALUES (?, ?, ?, ?, ?, ?)');
    foreach (array_diff_key($sections, $stay) as $section) {
        $add->execute([$id, trim($section['code']), $section['x'], $section['y'], $section['width'], $section['length']]);
    }
    $pdo->prepare('UPDATE rooms SET name = ?, width_m = ?, length_m = ?, height_m = ?, door_m = ? WHERE id = ?')
        ->execute([$name, $width, $length, $height, $door, $id]);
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
