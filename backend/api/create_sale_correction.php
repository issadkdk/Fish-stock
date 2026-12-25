<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, item, pickup, old, cartons, reason }
// item = the line of the sale (sale_items). old = the number the screen showed, cartons = the right number.
// The cartons of a direct sale left from a section, so there we fix the number of one pickup, and the line follows it
$data = json_decode(file_get_contents('php://input'), true);
$id = ['options' => ['min_range' => 1]];
$whole = ['options' => ['min_range' => 0, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$itemId = filter_var($data['item'] ?? null, FILTER_VALIDATE_INT, $id);
$pickupId = filter_var($data['pickup'] ?? null, FILTER_VALIDATE_INT, $id);
$old = filter_var($data['old'] ?? null, FILTER_VALIDATE_INT, $whole);
$new = filter_var($data['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
$reason = trim($data['reason'] ?? '');

// 3. Check it
$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$itemId || $old === false) $error = 'Choose the number that is wrong.';
elseif ($new === false) $error = 'The right number must be a whole number, 0 or more.';
elseif ($new === $old) $error = 'This is the same number. Write the right one.';
elseif ($reason === '' || mb_strlen($reason) > 255) $error = 'Write the reason, up to 255 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$change = $new - $old; // 5 = five cartons more, -5 = five cartons fewer
$today = date('Y-m-d');
$pdo = db();

// 4. The lot of the line and the type of the sale never change, so we read them before the locks
$stmt = $pdo->prepare(
    'SELECT si.lot_id, s.sale_type FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE si.id = ?'
);
$stmt->execute([$itemId]);
$line = $stmt->fetch();

$pdo->beginTransaction();
try {
    // 5. The request_id first. If it is already there, this fix is already saved
    $stmt = $pdo->prepare("INSERT IGNORE INTO requests (request_id, kind) VALUES (?, 'correction')");
    $stmt->execute([$requestId]);
    if ($stmt->rowCount() === 0) {
        $pdo->rollBack();
        $stmt = $pdo->prepare('SELECT ref_id FROM requests WHERE request_id = ?');
        $stmt->execute([$requestId]);
        echo json_encode(['ok' => true, 'id' => $stmt->fetchColumn()]);
        exit;
    }
    if (!$line) throw new Exception('This line of the sale does not exist.');
    $lotId = $line['lot_id'];
    $direct = $line['sale_type'] === 'direct';

    // 6. Lock the lot, then its places, then the line, and read the numbers after the locks
    $stmt = $pdo->prepare('SELECT cartons_left FROM stock_lots WHERE id = ? FOR UPDATE');
    $stmt->execute([$lotId]);
    $free = $stmt->fetchColumn(); // the cartons to sell

    $stmt = $pdo->prepare('SELECT section_id, cartons FROM lot_locations WHERE lot_id = ? ORDER BY id FOR UPDATE');
    $stmt->execute([$lotId]);
    $inside = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // section id => cartons

    $stmt = $pdo->prepare('SELECT cartons FROM sale_items WHERE id = ? FOR UPDATE');
    $stmt->execute([$itemId]);
    $sold = $stmt->fetchColumn();
    $now = $sold;

    if ($direct) {
        $stmt = $pdo->prepare('SELECT section_id, cartons FROM pickups WHERE id = ? AND sale_item_id = ? FOR UPDATE');
        $stmt->execute([$pickupId, $itemId]);
        $pickup = $stmt->fetch();
        if (!$pickup) throw new Exception('Choose the section of these cartons.');
        $section = $pickup['section_id'];
        $now = $pickup['cartons'];
    }

    // 7. The number can change after the screen showed it. And no number can go below zero
    if ($now != $old) throw new Exception("This number is $now now. Look at it again, then write the right one.");
    if ($change > $free) throw new Exception("Only $free more cartons are left to sell.");

    if ($direct) {
        $have = $inside[$section] ?? 0;
        if ($change > $have) throw new Exception("This section has only $have more of these cartons.");

        // Fewer cartons sold = they go back to their section. It must be in use, and nobody can archive it until we finish
        if ($change < 0) {
            $stmt = $pdo->prepare(
                'SELECT s.id FROM room_sections s JOIN rooms r ON r.id = s.room_id
                 WHERE s.id = ? AND s.archived_at IS NULL AND r.archived_at IS NULL LOCK IN SHARE MODE'
            );
            $stmt->execute([$section]);
            if (!$stmt->fetch()) throw new Exception("This section is archived, so the cartons can't go back to it.");
        }
    } else {
        $stmt = $pdo->prepare('SELECT SUM(cartons) FROM pickups WHERE sale_item_id = ?');
        $stmt->execute([$itemId]);
        $collected = (int) $stmt->fetchColumn();
        if ($new < $collected) {
            throw new Exception("The customer already collected $collected of these cartons. The number can't be less.");
        }
    }

    // 8. The line of the sale, and the cartons to sell the opposite way
    $pdo->prepare('UPDATE sale_items SET cartons = cartons + ? WHERE id = ?')->execute([$change, $itemId]);
    $pdo->prepare('UPDATE stock_lots SET cartons_left = cartons_left - ? WHERE id = ?')->execute([$change, $lotId]);
    $pdo->prepare(
        "INSERT INTO stock_movements (lot_id, type, cartons, sale_item_id, old_cartons, new_cartons, reason, movement_date)
         VALUES (?, 'correction', ?, ?, ?, ?, ?, ?)"
    )->execute([$lotId, abs($change), $itemId, $sold, $sold + $change, $reason, $today]);
    $id = (int) $pdo->lastInsertId();

    // 9. Direct sale: the pickup too, and the section the opposite way. More = out of the section, fewer = back to it
    if ($direct) {
        $pdo->prepare('UPDATE pickups SET cartons = ? WHERE id = ?')->execute([$new, $pickupId]);
        $pdo->prepare('UPDATE lot_locations SET cartons = cartons - ? WHERE lot_id = ? AND section_id = ?')
            ->execute([$change, $lotId, $section]);
        $from = $change > 0 ? $section : null;
        $to = $change < 0 ? $section : null;
        $pdo->prepare(
            "INSERT INTO stock_movements
             (lot_id, type, from_section_id, to_section_id, cartons, pickup_id, old_cartons, new_cartons, reason, movement_date)
             VALUES (?, 'correction', ?, ?, ?, ?, ?, ?, ?, ?)"
        )->execute([$lotId, $from, $to, abs($change), $pickupId, $old, $new, $reason, $today]);
    }

    $pdo->prepare('UPDATE requests SET ref_id = ? WHERE request_id = ?')->execute([$id, $requestId]);
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    $ours = !($e instanceof PDOException); // our own sentence, never the text of the database
    http_response_code($ours ? 409 : 500);
    echo json_encode(['ok' => false, 'error' => $ours ? $e->getMessage() : 'Not saved. Try again.']);
    exit;
}

echo json_encode(['ok' => true, 'id' => $id]);
