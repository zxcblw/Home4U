PRAGMA foreign_keys = ON;

-- Пользователи (арендодатели)
CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL UNIQUE,
  password_hash TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Объявления о жилье
CREATE TABLE IF NOT EXISTS listings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT    NOT NULL CHECK (length(title) BETWEEN 3 AND 70),
  location        TEXT    NOT NULL CHECK (length(location) >= 2),
  price_per_night INTEGER NOT NULL CHECK (price_per_night BETWEEN 1 AND 100000),
  description     TEXT    NOT NULL CHECK (length(description) BETWEEN 10 AND 500),
  image_url       TEXT    NOT NULL DEFAULT 'image/house.jpg',
  rating          REAL    CHECK (rating IS NULL OR rating BETWEEN 0 AND 5),
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_listings_owner ON listings(owner_id);

-- Сообщения арендодателю
CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_listing ON messages(listing_id);

-- Сессии входа (в базе хранится только хеш токена)
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
