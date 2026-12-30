-- Pallets: one new table. Nothing in the old tables changes.
--
-- Import it ONE time in a database that was made before the pallets. It is in schema.sql too,
-- so a new database has it already.
--   phpMyAdmin: open the database, then the Import tab.
--
-- One row = one movement of one type. How many we have = the SUM of pallets of this type,
-- without the cancelled rows. It is never saved anywhere.
CREATE TABLE pallet_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id CHAR(36) NOT NULL UNIQUE,
  pallet_type ENUM('vessel','supply','room') NOT NULL,
  kind ENUM('in','out','broken','count') NOT NULL,
  pallets INT NOT NULL,            -- + comes in, - goes out. Broken is always -1. Count = the difference
  counted INT NULL,                -- only for a count: the number I counted
  note VARCHAR(1000) NULL,         -- for broken: the description
  photo MEDIUMBLOB NULL,
  photo_type VARCHAR(50) NULL,
  movement_date DATE NOT NULL,
  cancelled_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pallet_type_date (pallet_type, movement_date),
  CONSTRAINT chk_pallets_in CHECK (kind <> 'in' OR pallets > 0),
  CONSTRAINT chk_pallets_out CHECK (kind <> 'out' OR pallets < 0),
  CONSTRAINT chk_pallets_broken CHECK (kind <> 'broken' OR (pallets = -1 AND note IS NOT NULL AND photo IS NOT NULL AND photo_type IS NOT NULL)),
  CONSTRAINT chk_pallets_count CHECK ((kind = 'count') = (counted IS NOT NULL) AND (counted IS NULL OR counted >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
