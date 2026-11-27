CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg')),
    image BLOB NOT NULL CHECK (length(image) BETWEEN 1 AND 2097152),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
