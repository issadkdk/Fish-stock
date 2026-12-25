<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, count, lines: [{ section, lot, system, cartons }] }
// system = the number the screen showed, cartons = the number we counted
$data = json_decode(file_get_contents('php://input'), true);
$id = ['options' => ['min_range' => 1]];
$whole = ['options' => ['min_range' => 0, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$countId = filter_var($data['count'] ?? null, FILTER_VALIDATE_INT, $id);

// 3. Check it
$error = '';
$lines = [];
$shown = []; // section id => [lot id => the number the screen showed]
foreach ($data['lines'] ?? [] as $line) {
    $section = filter_var($line['section'] ?? null, FILTER_VALIDATE_INT, $id);
    $lot = filter_var($line['lot'] ?? null, FILTER_VALIDATE_INT, $id);
    $system = filter_var($line['system'] ?? null, FILTER_VALIDATE_INT, $whole);
    $cartons = filter_var($line['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
    if (!$section || !$lot || $system === false) $error = 'Choose the product you found.';
    elseif ($cartons === false) $error = 'Write a whole number for each product, 0 or more.';
    elseif (isset($lines["$section-$lot"])) $error = 'The same product is twice in one section. Put it in one line.';
    if ($error) break;

    $lines["$section-$lot"] = ['section' => $section, 'lot' => $lot, 'system' => $system, 'cartons' => $cartons];
    if ($system > 0) $shown[$section][$lot] = $system;
}

if (!$error && !preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
if (!$error && !$countId) $error = 'Start the count first.';
if (!$error && !$lines) $error = 'There is no number to save.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$pdo = db();
$pdo->beginTransaction();
try {
    // 4. The request_id first. If it is already there, this count is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'count')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }

    $stmt = $pdo->prepare('SELECT room_id, created_at FROM stock_counts WHERE id = ? FOR UPDATE');
    $stmt->execute([$countId]);
    $count = $stmt->fetch();
    if (!$count) throw new Exception('This count is not there any more. Start it again.');

    // 5. Lock the lots by id, then their places. Then the sections: nobody can archive them until we finish
    $lotIds = array_values(array_unique(array_column($lines, 'lot')));
    $marks = implode(', ', array_fill(0, count($lotIds), '?'));
    $stmt = $pdo->prepare("SELECT id, cartons_left FROM stock_lots WHERE id IN ($marks) ORDER BY id FOR UPDATE");
    $stmt->execute($lotIds);
    $free = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // lot id => the cartons that are not reserved
    $pdo->prepare("SELECT id FROM lot_locations WHERE lot_id IN ($marks) ORDER BY id FOR UPDATE")->execute($lotIds);

    $stmt = $pdo->prepare(
        'SELECT s.id FROM room_sections s JOIN rooms r ON r.id = s.room_id
         WHERE s.archived_at IS NULL AND r.archived_at IS NULL AND r.id = COALESCE(?, r.id)
         ORDER BY s.id LOCK IN SHARE MODE'
    );
    $stmt->execute([$count['room_id']]);
    $sections = $stmt->fetchAll(PDO::FETCH_COLUMN); // all the sections of this count

    // 6. A count is saved only once
    $stmt = $pdo->prepare('SELECT id FROM stock_count_lines WHERE count_id = ? LIMIT 1');
    $stmt->execute([$countId]);
    if ($stmt->fetch()) throw new Exception('This count is already saved. Start a new one.');

    // 7. A section that changed after the start must be counted again:
    //    a movement touched it, or its numbers are not the ones the screen showed
    $stmt = $pdo->prepare(
        'SELECT from_section_id FROM stock_movements WHERE created_at >= ?
         UNION SELECT to_section_id FROM stock_movements WHERE created_at >= ?'
    );
    $stmt->execute([$count['created_at'], $count['created_at']]);
    $touched = $stmt->fetchAll(PDO::FETCH_COLUMN);

    $now = []; // section id => [lot id => cartons]
    foreach ($pdo->query('SELECT section_id, lot_id, cartons FROM lot_locations WHERE cartons > 0') as $row) {
        $now[$row['section_id']][$row['lot_id']] = $row['cartons'];
    }

    $changed = [];
    foreach ($sections as $section) {
        if (in_array($section, $touched) || ($now[$section] ?? []) != ($shown[$section] ?? [])) $changed[] = $section;
    }
    if ($changed) {
        $pdo->rollBack();
        http_response_code(409);
        echo json_encode(['ok' => false, 'error' => 'A section changed after you started. Count it again.', 'changed' => $changed]);
        exit;
    }

    // 8. The change of each lot, in all its sections together. Reserved cartons can't go
    $changes = [];
    foreach ($lines as $line) {
        if (!in_array($line['section'], $sections)) throw new Exception('A section is not there any more. Start the count again.');
        if (!isset($free[$line['lot']])) throw new Exception('A product is not there any more. Choose it again.');
        $changes[$line['lot']] = ($changes[$line['lot']] ?? 0) + $line['cartons'] - $line['system'];
    }
    foreach ($changes as $lotId => $change) {
        if ($free[$lotId] + $change >= 0) continue;
        $stmt = $pdo->prepare('SELECT p.code FROM stock_lots l JOIN products p ON p.id = l.product_id WHERE l.id = ?');
        $stmt->execute([$lotId]);
        $name = $stmt->fetchColumn();
        throw new Exception("$name: these cartons are reserved, lower the sale first. Only {$free[$lotId]} of them are not reserved.");
    }

    // 9. Save all the lines. Where the number is different, the section is fixed and the movement says it
    $addLine = $pdo->prepare(
        'INSERT INTO stock_count_lines (count_id, lot_id, section_id, system_cartons, counted_cartons)
         VALUES (?, ?, ?, ?, ?)'
    );
    $setPlace = $pdo->prepare(
        'INSERT INTO lot_locations (lot_id, section_id, cartons) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE cartons = VALUES(cartons)'
    );
    $addMovement = $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, from_section_id, to_section_id, cartons, count_line_id, movement_date)
         VALUES (?, 'count_fix', ?, ?, ?, ?, ?)"
    );
    foreach ($lines as $line) {
        ['section' => $section, 'lot' => $lot, 'system' => $system, 'cartons' => $cartons] = $line;
        $addLine->execute([$countId, $lot, $section, $system, $cartons]);
        $lineId = $pdo->lastInsertId();
        if ($cartons === $system) continue;

        $setPlace->execute([$lot, $section, $cartons]);
        // fewer = out of the section, more = into the section
        $from = $cartons < $system ? $section : null;
        $to = $cartons > $system ? $section : null;
        $addMovement->execute([$lot, $from, $to, abs($cartons - $system), $lineId, date('Y-m-d')]);
    }

    $setLot = $pdo->prepare('UPDATE stock_lots SET cartons_left = cartons_left + ? WHERE id = ?');
    foreach ($changes as $lotId => $change) $setLot->execute([$change, $lotId]);

    $pdo->prepare('UPDATE requests SET ref_id = ? WHERE request_id = ?')->execute([$countId, $requestId]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $countId]);
