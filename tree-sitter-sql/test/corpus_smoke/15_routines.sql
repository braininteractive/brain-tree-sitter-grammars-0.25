-- Synthetic stored routines: MySQL with DELIMITER, PostgreSQL PL/pgSQL
DELIMITER //
CREATE PROCEDURE add_item(IN p_name VARCHAR(50), OUT p_id INT)
BEGIN
  DECLARE v_count INT DEFAULT 0;
  SELECT COUNT(*) INTO v_count FROM items WHERE name = p_name;
  IF v_count = 0 THEN
    INSERT INTO items (name) VALUES (p_name);
  END IF;
  SET p_id = LAST_INSERT_ID();
END //
DELIMITER ;

CALL add_item('demo', @new_id);

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'mood') THEN
    CREATE TYPE mood AS ENUM ('sad', 'happy');
  END IF;
END $$;

SET @stmt = (SELECT IF(1 > 0, 'SELECT 1', 'SELECT 2'));
PREPARE run_stmt FROM @stmt;
EXECUTE run_stmt;
DEALLOCATE PREPARE run_stmt;
