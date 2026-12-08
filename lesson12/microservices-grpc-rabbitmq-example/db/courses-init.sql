CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  capacity INT NOT NULL DEFAULT 0,
  enrolled_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
); 

INSERT INTO courses (id, title, capacity, enrolled_count, is_active)
VALUES ('c1', 'Course 1', 10, 0, TRUE)
ON CONFLICT (id) DO NOTHING;
