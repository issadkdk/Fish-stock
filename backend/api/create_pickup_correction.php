<?php
require_once __DIR__ . '/../config/auth.php';

// 1. POST only
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'POST only']);
    exit;
}

// 2. Read what React sent: { request_id, pickup, old, cartons, reason }
// old = the number the screen showed, cartons = the right number
$data = json_decode(file_get_contents('php://input'), true);
$id = ['options' => ['min_range' => 1]];
$whole = ['options' => ['min_range' => 0, 'max_range' => 1000000]];
$requestId = $data['request_id'] ?? '';
$pickupId = filter_var($data['pickup'] ?? null, FILTER_VALIDATE_INT, $id);
$old = filter_var($data['old'] ?? null, FILTER_VALIDATE_INT, $whole);
$new = filter_var($data['cartons'] ?? null, FILTER_VALIDATE_INT, $whole);
$reason = trim($data['reason'] ?? '');

// 3. Check it
$error = '';
if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $requestId)) $error = 'The form has no id. Open it again.';
elseif (!$pickupId || $old === false) $error = 'Choose the number that is wrong.';
elseif ($new === false) $error = 'The right number must be a whole number, 0 or more.';
elseif ($new === $old) $error = 'This is the same number. Write the right one.';
elseif ($reason === '' || mb_strlen($reason) > 255) $error = 'Write the reason, up to 255 letters.';

if ($error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

$change = $new - $old; // 5 = five cartons more, -5 = five cartons fewer
$pdo = db();

// 4. The section, the line and the lot of a pickup never change, so we read them before the locks
$stmt = $pdo->prepare(
    'SELECT pk.section_id, pk.sale_item_id, si.lot_id, s.sale_type FROM pickups pk
     JOIN sale_items si ON si.id = pk.sale_item_id
     JOIN sales s ON s.id = si.sale_id
     WHERE pk.id = ?'
);
$stmt->execute([$pickupId]);
$pickup = $stmt->fetch();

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
    if (!$pickup) throw new Exception('This pickup does not exist.');
    if ($pickup['sale_type'] === 'direct') {
        throw new Exception('These cartons are from a direct sale. Fix the number of the sale.');
    }
    $lotId = $pickup['lot_id'];
    $section = $pickup['section_id'];

    // 6. Lock the lot, then its places, then the pickup, and read the numbers after the locks
    $pdo->prepare('SELECT id FROM stock_lots WHERE id = ? FOR UPDATE')->execute([$lotId]);

    $stmt = $pdo->prepare('SELECT section_id, cartons FROM lot_locations WHERE lot_id = ? ORDER BY id FOR UPDATE');
    $stmt->execute([$lotId]);
    $inside = $stmt->fetchAll(PDO::FETCH_KEY_PAIR); // section id => cartons
    $have = $inside[$section] ?? 0;

    $stmt = $pdo->prepare('SELECT cartons FROM pickups WHERE id = ? FOR UPDATE');
    $stmt->execute([$pickupId]);
    $now = $stmt->fetchColumn();

    // 7. The number can change after the screen showed it. All the pickups together are never more than the sale line,
    //    and a section can't give more than it has
    if ($now != $old) throw new Exception("This number is $now now. Look at it again, then write the right one.");

    $stmt = $pdo->prepare(
        'SELECT si.cartons - SUM(pk.cartons) FROM sale_items si
         JOIN pickups pk ON pk.sale_item_id = si.id
         WHERE si.id = ?
         GROUP BY si.cartons'
    );
    $stmt->execute([$pickup['sale_item_id']]);
    $waiting = $stmt->fetchColumn();
    if ($change > $waiting) throw new Exception("Only $waiting more cartons are left to collect in this sale.");
    if ($change > $have) throw new Exception("This section has only $have more of these cartons.");

    // 8. Fewer cartons collected = they go back to their section. It must be in use, and nobody can archive it until we finish
    if ($change < 0) {
        $stmt = $pdo->prepare(
            'SELECT s.id FROM room_sections s JOIN rooms r ON r.id = s.room_id
             WHERE s.id = ? AND s.archived_at IS NULL AND r.archived_at IS NULL LOCK IN SHARE MODE'
        );
        $stmt->execute([$section]);
        if (!$stmt->fetch()) throw new Exception("This section is archived, so the cartons can't go back to it.");
    }

    // 9. The pickup, and the section the opposite way. The sale line and the cartons to sell stay
    $pdo->prepare('UPDATE pickups SET cartons = ? WHERE id = ?')->execute([$new, $pickupId]);
    $pdo->prepare('UPDATE lot_locations SET cartons = cartons - ? WHERE lot_id = ? AND section_id = ?')
        ->execute([$change, $lotId, $section]);

    // more = out of the section, fewer = back to it
    $from = $change > 0 ? $section : null;
    $to = $change < 0 ? $section : null;
    $pdo->prepare(
        "INSERT INTO stock_movements
         (lot_id, type, from_section_id, to_section_id, cartons, pickup_id, old_cartons, new_cartons, reason, movement_date)
         VALUES (?, 'correction', ?, ?, ?, ?, ?, ?, ?, ?)"
    )->execute([$lotId, $from, $to, abs($change), $pickupId, $old, $new, $reason, date('Y-m-d')]);
    $id = (int) $pdo->lastInsertId();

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
