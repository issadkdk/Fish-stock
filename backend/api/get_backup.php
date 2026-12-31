<?php
require_once __DIR__ . '/../config/auth.php';
session_write_close(); // the app does not wait for the end of this download

// The whole database in one .sql file: the tables, then all their rows. It is made now and never saved on the server.
// To use it: make a new empty database, and import the file in it
$pdo = db();
$pdo->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT'); // all the tables like they are now, also if someone saves a sale

// How to make each table, and the other tables that it points to (its foreign keys).
// They are read here and not from information_schema, because the free host can refuse it
$create = $pointsTo = [];
foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $table) {
    $create[$table] = $pdo->query("SHOW CREATE TABLE `$table`")->fetch()['Create Table'];
    preg_match_all('/REFERENCES `(.+?)`/', $create[$table], $found);
    $pointsTo[$table] = array_diff($found[1], [$table]);
}

// The order in the file: each table after the tables that it points to, because phpMyAdmin can check the foreign keys
$tables = [];
$waiting = array_keys($create);
while ($waiting) {
    $ready = array_filter($waiting, fn ($table) => !array_intersect($pointsTo[$table], $waiting));
    if (!$ready) $ready = [reset($waiting)]; // two tables point to each other: take one, so the loop always ends
    $tables = array_merge($tables, $ready);
    $waiting = array_diff($waiting, $ready);
}

header('Content-Type: application/sql');
header('Content-Disposition: attachment; filename="fish-stock-' . date('Y-m-d') . '.sql"');

echo '-- Fish stock, ', date('j M Y, H:i'), ". Import this file in an empty database\n";
echo "SET NAMES utf8mb4;\nSET time_zone = '+00:00';\nSET FOREIGN_KEY_CHECKS = 0;\n\n";

// 1. The tables
foreach ($tables as $table) {
    echo $create[$table], ";\n\n";
}

// 2. Read the rows one by one, so a big table does not fill the memory (this setting has a new name since PHP 8.4)
$rowByRow = defined('Pdo\Mysql::ATTR_USE_BUFFERED_QUERY') ? Pdo\Mysql::ATTR_USE_BUFFERED_QUERY : PDO::MYSQL_ATTR_USE_BUFFERED_QUERY;
$pdo->setAttribute($rowByRow, false);

echo "START TRANSACTION;\n";
foreach ($tables as $table) {
    $insert = ''; // many rows in one INSERT: phpMyAdmin is very slow with one INSERT for each row

    foreach ($pdo->query("SELECT * FROM `$table`") as $row) {
        unset($row['active_flag']); // the database makes it by itself

        // A picture goes in after its row, in small parts, because a database can refuse a line of more than 1 MB
        $pictures = '';
        foreach ($row as $name => $value) {
            if ($value === null) $row[$name] = 'NULL';
            elseif (is_int($value)) continue;
            elseif (mb_check_encoding($value, 'UTF-8')) $row[$name] = $pdo->quote($value);
            else {
                $row[$name] = "''";
                foreach (str_split($value, 250000) as $part) {
                    $pictures .= "UPDATE `$table` SET `$name` = CONCAT(`$name`, FROM_BASE64('" . base64_encode($part) . "')) WHERE id = {$row['id']};\n";
                }
            }
        }

        $insert .= $insert ? ",\n" : "INSERT INTO `$table` (`" . implode('`, `', array_keys($row)) . "`) VALUES\n";
        $insert .= '(' . implode(', ', $row) . ')';
        if ($pictures || strlen($insert) > 100000) {
            echo $insert, ";\n", $pictures;
            $insert = '';
        }
    }
    if ($insert) echo $insert, ";\n";
}
echo "COMMIT;\nSET FOREIGN_KEY_CHECKS = 1;\n-- The end. A file without this line is not complete\n";
