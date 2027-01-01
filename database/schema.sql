-- Fish Stock schema, 22 tables (MariaDB 10.4 or newer).
-- Built in stage 3 from the approved list in SPEC.md (v3). All foreign keys are ON DELETE RESTRICT:
-- nothing is ever deleted, and corrections are new stock movements.
--
-- How to import: select the target database first, then import this file.
--   phpMyAdmin: open the database, then the Import tab.
--   Terminal:   mysql -u root -p fish_stock < database/schema.sql
-- There is no CREATE DATABASE / USE line on purpose: on the host the database is made in the panel.
-- The database itself should use utf8mb4 / utf8mb4_unicode_ci. Every table also says it, so the
-- host's default charset never matters.

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  photo MEDIUMBLOB NULL,
  photo_type VARCHAR(50) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE vessels (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  origin VARCHAR(100) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One arrival. One production date and one expiry date for all its cartons, both required (A4).
CREATE TABLE shipments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  vessel_id INT NOT NULL,
  type ENUM('vessel','container','opening') NOT NULL,
  reference VARCHAR(100) NULL,
  arrival_date DATE NOT NULL,
  production_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (vessel_id) REFERENCES vessels(id) ON DELETE RESTRICT,
  INDEX idx_arrival_date (arrival_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  species VARCHAR(100) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Lot = shipment + product + carton weight. cartons_left = available to sell.
-- A count may find more than was received, so cartons_left has no upper limit (D3).
CREATE TABLE stock_lots (
  id INT AUTO_INCREMENT PRIMARY KEY,
  shipment_id INT NOT NULL,
  product_id INT NOT NULL,
  carton_kg DECIMAL(6,2) NOT NULL,
  cartons_received INT NOT NULL,
  cartons_left INT NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE RESTRICT,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_lot (shipment_id, product_id, carton_kg),
  CONSTRAINT chk_lots_carton_kg CHECK (carton_kg > 0),
  CONSTRAINT chk_lots_received CHECK (cartons_received > 0),
  CONSTRAINT chk_lots_left CHECK (cartons_left >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cold rooms, with their real measures in meters, from the inside. Never deleted; an empty room can be
-- archived (archived_at set) and restored (archived_at back to NULL) (D2).
-- width_m = the wall of the door. length_m = from the door to the end wall.
-- door_m = from the left corner to the door, when we stand outside and look in. A door is 2.4 m wide.
CREATE TABLE rooms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  width_m DECIMAL(5,2) NOT NULL,
  length_m DECIMAL(5,2) NOT NULL,
  height_m DECIMAL(4,2) NOT NULL DEFAULT 5,
  door_m DECIMAL(5,2) NOT NULL,
  archived_at DATETIME NULL,
  CONSTRAINT chk_rooms_size CHECK (width_m BETWEEN 3 AND 100 AND length_m BETWEEN 2 AND 100 AND height_m BETWEEN 2 AND 15),
  CONSTRAINT chk_rooms_door CHECK (door_m >= 0 AND door_m + 2.4 <= width_m)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sections of a room: a rectangle on the floor, anywhere in the room. Free names up to 30 characters (D1, A2).
-- x_m = from the left wall to the section, y_m = from the wall of the door to the section.
-- A section is never deleted, only archived. active_flag is 1 for an active section and NULL for an archived
-- one; a UNIQUE key never clashes on NULL, so names are unique only among active sections.
-- "Inside the walls", "not on another section" and "not in front of the door" are checked by the app.
CREATE TABLE room_sections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  code VARCHAR(30) NOT NULL,
  x_m DECIMAL(5,2) NOT NULL,
  y_m DECIMAL(5,2) NOT NULL,
  width_m DECIMAL(5,2) NOT NULL,
  length_m DECIMAL(5,2) NOT NULL,
  archived_at DATETIME NULL,
  active_flag TINYINT AS (IF(archived_at IS NULL, 1, NULL)) PERSISTENT,
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_section (room_id, code, active_flag),
  CONSTRAINT chk_sections_size CHECK (x_m >= 0 AND y_m >= 0 AND width_m >= 1 AND length_m >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- How many cartons of each lot sit in each section right now
CREATE TABLE lot_locations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  lot_id INT NOT NULL,
  section_id INT NOT NULL,
  cartons INT NOT NULL,
  FOREIGN KEY (lot_id) REFERENCES stock_lots(id) ON DELETE RESTRICT,
  FOREIGN KEY (section_id) REFERENCES room_sections(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_lot_section (lot_id, section_id),
  CONSTRAINT chk_locations_cartons CHECK (cartons >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Names are not unique: the app warns about a repeated name but still saves it (A10).
CREATE TABLE customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  sale_date DATE NOT NULL,
  sale_type ENUM('direct','reserved') NOT NULL DEFAULT 'direct',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
  INDEX idx_sale_date (sale_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- cartons may be 0 only after a correction; the app refuses 0 on a normal sale (A9)
CREATE TABLE sale_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  lot_id INT NOT NULL,
  cartons INT NOT NULL,
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE RESTRICT,
  FOREIGN KEY (lot_id) REFERENCES stock_lots(id) ON DELETE RESTRICT,
  CONSTRAINT chk_sale_items_cartons CHECK (cartons >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cartons physically leaving a room section. A direct sale gets its pickup(s) on the sale day;
-- a reserved sale gets one per collection. Stock (cartons_left) drops at the sale itself.
-- Left to collect = sale_items.cartons - SUM(pickups.cartons).
-- cartons may be 0 only after a correction; the app refuses 0 on a normal pickup (A9).
CREATE TABLE pickups (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_item_id INT NOT NULL,
  section_id INT NOT NULL,
  pickup_date DATE NOT NULL,
  cartons INT NOT NULL,
  FOREIGN KEY (sale_item_id) REFERENCES sale_items(id) ON DELETE RESTRICT,
  FOREIGN KEY (section_id) REFERENCES room_sections(id) ON DELETE RESTRICT,
  CONSTRAINT chk_pickups_cartons CHECK (cartons >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stock counts: the row is created when counting starts; created_at is the start time (D3).
CREATE TABLE stock_counts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NULL,                -- NULL = whole store
  count_date DATE NOT NULL,
  note VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One line per lot per section counted. difference = counted_cartons - system_cartons
CREATE TABLE stock_count_lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  count_id INT NOT NULL,
  lot_id INT NOT NULL,
  section_id INT NOT NULL,
  system_cartons INT NOT NULL,
  counted_cartons INT NOT NULL,
  FOREIGN KEY (count_id) REFERENCES stock_counts(id) ON DELETE RESTRICT,
  FOREIGN KEY (lot_id) REFERENCES stock_lots(id) ON DELETE RESTRICT,
  FOREIGN KEY (section_id) REFERENCES room_sections(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_count_line (count_id, lot_id, section_id),
  CONSTRAINT chk_count_lines_cartons CHECK (system_cartons >= 0 AND counted_cartons >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- History of every carton movement, never deleted.
--   in        : cartons placed in a section (to_section_id)
--   out       : cartons picked up by a customer (from_section_id, pickup_id)
--   move      : from one section to another
--   damage    : damaged cartons thrown away (from_section_id, reason required); cartons_left drops too
--   count_fix : correction after a stock count; from_section_id = fewer than the system, to_section_id = more
--   correction: a fixed carton number, with a reason and the number before and after (D4, A5):
--               stock correction : one section side, no link (old/new = the lot's cartons in that section)
--               sale-line        : sale_item_id, no section (old/new = sale_items.cartons)
--               pickup           : pickup_id, one section side (old/new = pickups.cartons)
CREATE TABLE stock_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  lot_id INT NOT NULL,
  type ENUM('in','out','move','damage','count_fix','correction') NOT NULL,
  from_section_id INT NULL,
  to_section_id INT NULL,
  cartons INT NOT NULL,
  pickup_id INT NULL,
  sale_item_id INT NULL,
  count_line_id INT NULL,
  old_cartons INT NULL,
  new_cartons INT NULL,
  reason VARCHAR(255) NULL,
  movement_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (lot_id) REFERENCES stock_lots(id) ON DELETE RESTRICT,
  FOREIGN KEY (from_section_id) REFERENCES room_sections(id) ON DELETE RESTRICT,
  FOREIGN KEY (to_section_id) REFERENCES room_sections(id) ON DELETE RESTRICT,
  FOREIGN KEY (pickup_id) REFERENCES pickups(id) ON DELETE RESTRICT,
  FOREIGN KEY (sale_item_id) REFERENCES sale_items(id) ON DELETE RESTRICT,
  FOREIGN KEY (count_line_id) REFERENCES stock_count_lines(id) ON DELETE RESTRICT,
  INDEX idx_movement_date (movement_date),
  CONSTRAINT chk_movements_cartons CHECK (cartons > 0),
  CONSTRAINT chk_movements_damage CHECK (type <> 'damage' OR (from_section_id IS NOT NULL AND to_section_id IS NULL AND reason IS NOT NULL)),
  CONSTRAINT chk_movements_count_fix CHECK (type <> 'count_fix' OR (count_line_id IS NOT NULL AND (from_section_id IS NULL) <> (to_section_id IS NULL))),
  -- The IS NOT NULL terms matter: a CHECK that comes out NULL counts as passed.
  CONSTRAINT chk_movements_correction CHECK (type <> 'correction' OR (
        reason IS NOT NULL
    AND count_line_id IS NULL
    AND old_cartons IS NOT NULL AND new_cartons IS NOT NULL
    AND old_cartons >= 0 AND new_cartons >= 0
    AND cartons = ABS(new_cartons - old_cartons)
    AND NOT (sale_item_id IS NOT NULL AND pickup_id IS NOT NULL)
    AND IF(sale_item_id IS NOT NULL,
           from_section_id IS NULL AND to_section_id IS NULL,
           (from_section_id IS NULL) <> (to_section_id IS NULL))
  )),
  CONSTRAINT chk_movements_sale_item_link CHECK (sale_item_id IS NULL OR type = 'correction'),
  -- Direction = side. Stock correction: more -> to_section_id. Pickup correction: more picked up -> from_section_id.
  CONSTRAINT chk_movements_correction_side CHECK (type <> 'correction' OR sale_item_id IS NOT NULL
    OR (new_cartons > old_cartons) = (IF(pickup_id IS NULL, to_section_id, from_section_id) IS NOT NULL)),
  -- The count rule finds movements by their section columns, so in / out / move must always have them.
  CONSTRAINT chk_movements_shape CHECK (
        (type <> 'in'   OR (to_section_id IS NOT NULL AND from_section_id IS NULL))
    AND (type <> 'out'  OR (from_section_id IS NOT NULL AND to_section_id IS NULL AND pickup_id IS NOT NULL))
    AND (type <> 'move' OR (from_section_id IS NOT NULL AND to_section_id IS NOT NULL AND from_section_id <> to_section_id)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Room temperature log, twice a day (morning / evening)
CREATE TABLE room_temperatures (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  reading_at DATETIME NOT NULL,
  temp_c DECIMAL(4,1) NOT NULL,
  note VARCHAR(255) NULL,
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT,
  INDEX idx_room_time (room_id, reading_at),
  CONSTRAINT chk_temperatures_range CHECK (temp_c BETWEEN -60 AND 30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The pallets, counted by type. Have = the SUM of pallets of this type without the cancelled rows, never saved.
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

-- The forklifts. One that we do not use any more is archived. The next oil change is counted from oil_days, never saved.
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

-- One row = one fuel, one oil change or one damage of a forklift. The only place with money: the diesel.
-- What we paid is never saved: GHS = ROUND(amount * litre_price, 2), and the dollars are that divided by usd_rate.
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

-- One row per saved write operation, so a repeated request is never saved twice (D7, A6, A8, A10).
-- The app inserts the request_id first, inside the operation's transaction. A duplicate key means
-- "already saved": roll back and answer with the saved result (ref_id).
CREATE TABLE requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id CHAR(36) NOT NULL UNIQUE,
  kind ENUM('import','sale','pickup','move','damage','count','correction','temperature','customer') NOT NULL,
  ref_id INT NULL,                 -- the main row saved: shipment, sale, pickup, movement, count, reading or customer id
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Login tries, read per IP (D13, A3). No foreign key: the username may not exist.
CREATE TABLE login_attempts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ip VARCHAR(45) NOT NULL,
  username VARCHAR(50) NULL,
  attempted_at DATETIME NOT NULL,
  success TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_ip_time (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The company: one row, with everything about it
CREATE TABLE company (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NULL,
  phone VARCHAR(30) NULL,
  address VARCHAR(255) NULL,
  logo MEDIUMBLOB NULL,
  logo_type VARCHAR(50) NULL,
  background MEDIUMBLOB NULL,
  background_type VARCHAR(50) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO company (name) VALUES ('Fish Stock');

-- Reserved list (no table needed): per customer, cartons still to collect
-- SELECT c.name, si.id, si.cartons - COALESCE(SUM(p.cartons),0) AS left_to_collect
-- FROM sales s JOIN customers c ON c.id=s.customer_id JOIN sale_items si ON si.sale_id=s.id
-- LEFT JOIN pickups p ON p.sale_item_id=si.id WHERE s.sale_type='reserved'
-- GROUP BY si.id HAVING left_to_collect > 0;

-- No rooms and no admin are inserted here: the admin is added by hand once, and rooms from the app.
