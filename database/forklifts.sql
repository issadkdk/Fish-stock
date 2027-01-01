-- Forklifts: two new tables. Nothing in the old tables changes.
--
-- Import it ONE time in a database that was made before the forklifts. They are in schema.sql too,
-- so a new database has them already.
--   phpMyAdmin: open the database, then the Import tab.
--
-- One row in forklift_records = one fuel, one oil change or one damage of one forklift.
-- What we paid for diesel is never saved: GHS = ROUND(amount * litre_price, 2), and the dollars are that divided by usd_rate.
CREATE TABLE forklifts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id CHAR(36) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL UNIQUE,
  fuel ENUM('diesel','gas') NOT NULL,
  model VARCHAR(100) NULL,
  oil_days INT NULL,               -- change the oil every ... days. NULL = no reminder
  oil_from DATE NULL,              -- the days are counted from here until the first oil change is written
  archived_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_forklift_oil CHECK ((oil_days IS NULL AND oil_from IS NULL) OR (oil_days IS NOT NULL AND oil_from IS NOT NULL AND oil_days BETWEEN 1 AND 1000))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE forklift_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id CHAR(36) NOT NULL UNIQUE,
  forklift_id INT NOT NULL,
  kind ENUM('fuel','oil','damage') NOT NULL,
  record_date DATE NOT NULL,
  amount DECIMAL(8,2) NULL,        -- fuel: litres of diesel or kg of gas. Oil: litres, optional
  litre_price DECIMAL(10,2) NULL,  -- only for diesel fuel, in GHS
  usd_rate DECIMAL(10,4) NULL,     -- only for diesel fuel: 1 USD = ... GHS on that day
  part VARCHAR(100) NULL,          -- only for a damage, optional
  note VARCHAR(1000) NULL,         -- for a damage: the description
  photo MEDIUMBLOB NULL,           -- only for a damage, optional
  photo_type VARCHAR(50) NULL,
  fixed_on DATE NULL,              -- only for a damage: the day it was fixed
  fix_note VARCHAR(1000) NULL,     -- what was done, the new part. Optional
  cancelled_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_forklift_date (forklift_id, record_date),
  CONSTRAINT fk_forklift_records_forklift FOREIGN KEY (forklift_id) REFERENCES forklifts (id) ON DELETE RESTRICT,
  CONSTRAINT chk_record_amount CHECK (amount IS NULL OR (kind <> 'damage' AND amount > 0)),
  CONSTRAINT chk_record_fuel CHECK (kind <> 'fuel' OR amount IS NOT NULL),
  CONSTRAINT chk_record_price CHECK (litre_price IS NULL OR (kind = 'fuel' AND litre_price > 0)),
  CONSTRAINT chk_record_rate CHECK ((litre_price IS NULL) = (usd_rate IS NULL) AND (usd_rate IS NULL OR usd_rate > 0)),
  CONSTRAINT chk_record_damage CHECK (kind <> 'damage' OR note IS NOT NULL),
  CONSTRAINT chk_record_damage_only CHECK (kind = 'damage' OR (part IS NULL AND photo IS NULL AND fixed_on IS NULL)),
  CONSTRAINT chk_record_photo CHECK ((photo IS NULL) = (photo_type IS NULL)),
  CONSTRAINT chk_record_fixed CHECK ((fixed_on IS NULL OR fixed_on >= record_date) AND (fix_note IS NULL OR fixed_on IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
