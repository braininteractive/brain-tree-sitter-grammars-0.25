-- Synthetic SQLite script
PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  body TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
) WITHOUT ROWID;
INSERT OR REPLACE INTO notes (id, body) VALUES (1, 'hello');
INSERT INTO notes (body) VALUES ('x') ON CONFLICT (body) DO UPDATE SET created_at = excluded.created_at;
CREATE TRIGGER notes_touch AFTER UPDATE ON notes
BEGIN
  UPDATE notes SET created_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;
DROP TABLE IF EXISTS old_notes;
COMMIT;
PRAGMA foreign_keys = ON;
