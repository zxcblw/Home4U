require('dotenv').config();
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { DEMO_PASSWORD, hashPassword } = require('./auth');

const dbPath = path.resolve(__dirname, process.env.DB_PATH || './data/home4u.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// Миграция для баз, созданных до появления авторизации
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'password_hash')) {
  db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
}
// Тестовым пользователям без пароля ставим демо-пароль
if (db.prepare('SELECT COUNT(*) AS c FROM users WHERE password_hash IS NULL').get().c > 0) {
  db.prepare('UPDATE users SET password_hash = ? WHERE password_hash IS NULL').run(hashPassword(DEMO_PASSWORD));
}
db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();

module.exports = db;
