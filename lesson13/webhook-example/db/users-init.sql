CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
); 

INSERT INTO users (id, email, name, status)
VALUES ('u1', 'test@example.com', 'Test User', 'ACTIVE')
ON CONFLICT (id) DO NOTHING;
