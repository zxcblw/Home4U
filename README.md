# Home4U — сервис поиска и аренды жилья

Fullstack-приложение: клиент на HTML/CSS/JS (Fetch API, async/await) и REST API на Node.js + Express + SQLite.

**Публичная ссылка на деплой:** _ВСТАВЬТЕ_ССЫЛКУ_ (например, https://home4u.onrender.com или https://home4u.netlify.app)

## Возможности
- Динамическая отрисовка карточек объявлений из БД (GET `/api/listings`).
- Страница объявления `listing.html?id=N` (GET `/api/listings/:id`).
- Создание объявления и отправка сообщения арендодателю без перезагрузки страницы (POST).
- Регистрация и вход, сессии по токену.
- Индикатор загрузки (спиннер), блокировка кнопок на время запроса, всплывающие уведомления при ошибках сети и сервера (`try...catch`), кнопка «Повторить».
- Адаптивная вёрстка (desktop / mobile).

## Структура проекта
```
Home4U2/
├── index.html          # главная: список объявлений
├── listing.html        # страница объявления
├── css/style.css
├── js/
│   ├── config.js       # адрес API (меняется при деплое фронтенда отдельно)
│   └── script.js       # fetch, отрисовка, формы, loader, ошибки
├── image/house.jpg
├── render.yaml         # конфигурация деплоя на Render
└── server/
    ├── server.js       # Express, маршруты, CORS
    ├── auth.js         # хеширование паролей (scrypt), токены
    ├── db.js           # SQLite, миграции
    ├── schema.sql      # схема БД
    ├── seed.js         # тестовые данные
    ├── .env.example    # шаблон переменных окружения
    └── package.json
```

## База данных
```
users (1) ───< listings (1) ───< messages
users (1) ───< sessions
```
| Таблица | Поля |
|---|---|
| users | id PK, name, email UNIQUE, password_hash, created_at |
| listings | id PK, owner_id → users, title, location, price_per_night, description, image_url, rating, created_at |
| messages | id PK, listing_id → listings, name, email, message, created_at |
| sessions | token_hash PK, user_id → users, expires_at, created_at |

## API
| Метод | URL | Описание | Доступ |
|---|---|---|---|
| GET | /api/listings[?search=] | список объявлений | все |
| GET | /api/listings/:id | одно объявление | все |
| POST | /api/listings | создать объявление (необязательное поле `image` — фото в base64, до 3 МБ) | вошедший |
| DELETE | /api/listings/:id | удалить своё объявление | вошедший |
| POST | /api/messages | сообщение арендодателю | все |
| GET | /api/messages | сообщения к моим объявлениям | вошедший |
| DELETE | /api/messages/:id | удалить сообщение | вошедший |
| POST | /api/auth/register | регистрация | все |
| POST | /api/auth/login | вход, возвращает token | все |
| GET | /api/auth/me | текущий пользователь | вошедший |
| POST | /api/auth/logout | выход | вошедший |

Токен передаётся в заголовке `Authorization: Bearer <токен>`.
Демо-аккаунт: `ingrid@home4u.test` / `password123`.

## Локальный запуск
```
cd server
npm install
npm start
```
Откройте http://localhost:3000. Настройки лежат в `server/.env` (образец — `.env.example`): `PORT`, `DB_PATH`, `CORS_ORIGIN`.

## Деплой

### Вариант 1. Всё на Render (самый простой)
Express отдаёт и API, и сайт, поэтому достаточно одной ссылки.
1. Загрузите проект на GitHub.
2. На https://render.com: New → **Blueprint** (или Web Service), выберите репозиторий.
3. Если без Blueprint: Build Command `cd server && npm install`, Start Command `cd server && node server.js`, переменная `NODE_VERSION=22`.
4. После деплоя откройте выданную ссылку вида `https://home4u.onrender.com`.

### Вариант 2. Фронтенд на Netlify / GitHub Pages / Vercel, API на Render
1. Задеплойте API на Render (вариант 1) и скопируйте адрес.
2. В `js/config.js` укажите: `window.HOME4U_API = 'https://ВАШ-СЕРВИС.onrender.com/api';`
3. На Render в переменной `CORS_ORIGIN` задайте адрес фронтенда (например, `https://home4u.netlify.app`) и перезапустите сервис.
4. Фронтенд: на Netlify перетащите папку проекта (без `server`) на https://app.netlify.com/drop, либо включите GitHub Pages (Settings → Pages → ветка `main`, папка `/root`).

### Важно про бесплатный тариф
- Сервис Render «засыпает» после простоя, первый запрос может идти до минуты — на сайте при этом показывается спиннер и пояснение.
- Загруженные фото хранятся в `server/uploads/` и тоже пропадают при перезапуске на бесплатном Render.
- Файловая система бесплатного Render временная: после перезапуска база пересоздаётся и заполняется тестовыми данными заново (новые объявления пропадают). Для постоянного хранения нужен диск Render или внешняя БД.

## Обработка ошибок
Нет сети, таймаут (45 с), ошибки 4xx/5xx — пользователь видит всплывающее уведомление и сообщение с кнопкой «Повторить»; интерфейс не ломается.
