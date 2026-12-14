require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const db = require('./db');
const { hashPassword, verifyPassword, sha256, newToken } = require('./auth');
require('./seed')();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.join(__dirname, '..');

// ---------- CORS ----------
const allowed = (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
app.use((req, res, next) => {
  cors({
    origin(origin, cb) {
      // запросы без Origin (curl) и из списка CORS_ORIGIN пропускаем
      if (!origin || allowed.includes(origin)) return cb(null, true);
      // запросы с того же адреса, где работает сервер (сайт и API на одном хостинге)
      try { if (new URL(origin).host === req.get('host')) return cb(null, true); } catch (e) { /* неверный Origin */ }
      cb(new Error('Origin не разрешён политикой CORS'));
    },
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })(req, res, next);
});
app.use(express.json({ limit: '5mb' })); // фото приходит как base64

// ---------- Статика фронтенда (только публичные папки, .env недоступен) ----------
['css', 'js', 'image'].forEach(dir => app.use('/' + dir, express.static(path.join(ROOT, dir))));

// Загруженные пользователями фото
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/listing.html', (req, res) => res.sendFile(path.join(ROOT, 'listing.html')));

// ---------- Вспомогательные функции ----------
const parseId = v => (/^\d+$/.test(v) ? Number(v) : null);
const str = v => (typeof v === 'string' ? v.trim() : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Принимает фото в виде data URL, проверяет тип, размер и «магические» байты, сохраняет в uploads/
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

function saveImage(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return { error: 'image: допустимы только JPG, PNG или WebP' };
  const type = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > MAX_IMAGE_BYTES) return { error: 'image: размер фото не более 3 МБ' };

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const isWebp = buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP';
  const valid = (type === 'image/jpeg' && isJpeg) || (type === 'image/png' && isPng) || (type === 'image/webp' && isWebp);
  if (!valid) return { error: 'image: файл не является изображением' };

  const name = `${crypto.randomBytes(12).toString('hex')}.${IMAGE_TYPES[type]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buffer);
  return { url: `uploads/${name}` };
}

const LISTING_SELECT = `
  SELECT l.id, l.owner_id, u.name AS owner_name, l.title, l.location,
         l.price_per_night AS price, l.description, l.image_url, l.rating, l.created_at
  FROM listings l JOIN users u ON u.id = l.owner_id`;

// ---------- Авторизация ----------
const SESSION_DAYS = 7;

function createSession(userId) {
  const token = newToken();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at)
              VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`).run(sha256(token), userId);
  return token;
}

function requireAuth(req, res, next) {
  const match = (req.headers.authorization || '').match(/^Bearer (.+)$/);
  const user = match && db.prepare(`
    SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > datetime('now')`).get(sha256(match[1]));
  if (!user) return res.status(401).json({ error: 'Требуется вход в аккаунт' });
  req.user = user;
  req.tokenHash = sha256(match[1]);
  next();
}

// POST /api/auth/register
app.post('/api/auth/register', (req, res) => {
  const name = str(req.body.name);
  const email = str(req.body.email).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const errors = [];
  if (name.length < 2 || name.length > 50) errors.push('name: от 2 до 50 символов');
  if (!EMAIL_RE.test(email)) errors.push('email: некорректный адрес');
  if (password.length < 6 || password.length > 100) errors.push('password: от 6 до 100 символов');
  if (errors.length) return res.status(400).json({ error: 'Ошибка валидации', details: errors });

  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
    return res.status(409).json({ error: 'Пользователь с такой почтой уже существует' });
  }
  const info = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run(name, email, hashPassword(password));
  res.status(201).json({
    token: createSession(info.lastInsertRowid),
    user: { id: info.lastInsertRowid, name, email }
  });
});

// POST /api/auth/login
app.post('/api/auth/login', (req, res) => {
  const email = str(req.body.email).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверная почта или пароль' });
  }
  res.json({ token: createSession(user.id), user: { id: user.id, name: user.name, email: user.email } });
});

// GET /api/auth/me
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));

// POST /api/auth/logout
app.post('/api/auth/logout', requireAuth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
  res.status(204).end();
});

// ---------- Объявления ----------
// GET /api/listings?search=текст
app.get('/api/listings', (req, res) => {
  const search = str(req.query.search).toLowerCase();
  let rows;
  if (search) {
    const like = `%${search}%`;
    rows = db.prepare(`${LISTING_SELECT}
      WHERE lower(l.title) LIKE ? OR lower(l.location) LIKE ? OR lower(l.description) LIKE ?
      ORDER BY l.id DESC`).all(like, like, like);
  } else {
    rows = db.prepare(`${LISTING_SELECT} ORDER BY l.id DESC`).all();
  }
  res.json(rows);
});

// GET /api/listings/:id
app.get('/api/listings/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Некорректный ID' });
  const row = db.prepare(`${LISTING_SELECT} WHERE l.id = ?`).get(id);
  if (!row) return res.status(404).json({ error: 'Объявление не найдено' });
  res.json(row);
});

// POST /api/listings
app.post('/api/listings', requireAuth, (req, res) => {
  const title = str(req.body.title);
  const location = str(req.body.location);
  const description = str(req.body.description);
  const price = Number(req.body.price);

  const errors = [];
  if (title.length < 3 || title.length > 70) errors.push('title: от 3 до 70 символов');
  if (location.length < 2) errors.push('location: не менее 2 символов');
  if (!Number.isInteger(price) || price < 1 || price > 100000) errors.push('price: целое число от 1 до 100000');
  if (description.length < 10 || description.length > 500) errors.push('description: от 10 до 500 символов');
  if (errors.length) return res.status(400).json({ error: 'Ошибка валидации', details: errors });

  // Необязательное фото
  let imageUrl = 'image/house.jpg';
  if (typeof req.body.image === 'string' && req.body.image) {
    const saved = saveImage(req.body.image);
    if (saved.error) return res.status(400).json({ error: 'Ошибка валидации', details: [saved.error] });
    imageUrl = saved.url;
  }

  // Владелец — вошедший пользователь
  const info = db.prepare(
    'INSERT INTO listings (owner_id, title, location, price_per_night, description, image_url) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(req.user.id, title, location, price, description, imageUrl);

  const created = db.prepare(`${LISTING_SELECT} WHERE l.id = ?`).get(info.lastInsertRowid);
  res.status(201).location(`/api/listings/${created.id}`).json(created);
});

// DELETE /api/listings/:id
app.delete('/api/listings/:id', requireAuth, (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Некорректный ID' });
  const row = db.prepare('SELECT owner_id, image_url FROM listings WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Объявление не найдено' });
  if (row.owner_id !== req.user.id) return res.status(403).json({ error: 'Можно удалять только свои объявления' });
  db.prepare('DELETE FROM listings WHERE id = ?').run(id);
  if (row.image_url && row.image_url.startsWith('uploads/')) {
    fs.unlink(path.join(UPLOAD_DIR, path.basename(row.image_url)), () => {});
  }
  res.status(204).end();
});

// ---------- Сообщения арендодателю ----------
// Владелец видит только сообщения к своим объявлениям
app.get('/api/messages', requireAuth, (req, res) => {
  res.json(db.prepare(`SELECT m.* FROM messages m JOIN listings l ON l.id = m.listing_id
                       WHERE l.owner_id = ? ORDER BY m.id DESC`).all(req.user.id));
});

app.post('/api/messages', (req, res) => {
  const listingId = parseId(String(req.body.listing_id));
  const name = str(req.body.name);
  const email = str(req.body.email);
  const message = str(req.body.message);

  const errors = [];
  if (!listingId || !db.prepare('SELECT 1 FROM listings WHERE id = ?').get(listingId)) errors.push('listing_id: объявление не найдено');
  if (name.length < 2) errors.push('name: не менее 2 символов');
  if (!EMAIL_RE.test(email)) errors.push('email: некорректный адрес');
  if (message.length < 10) errors.push('message: не менее 10 символов');
  if (errors.length) return res.status(400).json({ error: 'Ошибка валидации', details: errors });

  const info = db.prepare('INSERT INTO messages (listing_id, name, email, message) VALUES (?,?,?,?)')
    .run(listingId, name, email, message);
  res.status(201).json(db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/messages/:id', requireAuth, (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Некорректный ID' });
  const info = db.prepare(`DELETE FROM messages WHERE id = ?
    AND listing_id IN (SELECT id FROM listings WHERE owner_id = ?)`).run(id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Сообщение не найдено' });
  res.status(204).end();
});

// ---------- Ошибки ----------
app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден' }));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });
  console.error(err.message);
  res.status(err.message.includes('CORS') ? 403 : 500).json({ error: err.message.includes('CORS') ? err.message : 'Внутренняя ошибка сервера' });
});

app.listen(PORT, () => console.log(`Home4U: http://localhost:${PORT}  (API: /api/listings)`));
