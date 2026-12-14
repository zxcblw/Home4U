const db = require('./db');
const { DEMO_PASSWORD, hashPassword } = require('./auth');

const users = [
  ['Ингрид Нильсен', 'ingrid@home4u.test'],
  ['Эрик Хансен', 'erik@home4u.test'],
  ['Анна Петрова', 'anna@home4u.test']
];

const listings = [
  [1, 'Современный дом', 'Ставангер, Норвегия', 200, 'Современный дом с панорамными окнами и террасой из камня. Тихое место рядом с лесом.', 5.0],
  [1, 'Дом с видом на фьорд', 'Берген, Норвегия', 240, 'Просторный дом на берегу фьорда, две спальни, камин и собственная парковка.', 4.9],
  [2, 'Лесной домик', 'Тромсё, Норвегия', 150, 'Уютный домик в лесу, отличное место для наблюдения за северным сиянием.', 4.8],
  [2, 'Студия в центре', 'Осло, Норвегия', 95, 'Светлая студия в центре города, рядом метро и кафе. Есть кухня и Wi-Fi.', 4.6],
  [3, 'Дом у озера', 'Алматы, Казахстан', 120, 'Современный дом рядом с озером. Три спальни, мангальная зона, вид на горы.', 4.7],
  [3, 'Квартира с балконом', 'Астана, Казахстан', 70, 'Тёплая квартира с большим балконом и видом на реку, новая мебель.', 4.5],
  [1, 'Минималистичный коттедж', 'Копенгаген, Дания', 180, 'Коттедж в скандинавском стиле: много света, дерево, камень и тишина.', 4.9],
  [2, 'Дом в горах', 'Усть-Каменогорск, Казахстан', 85, 'Дом в предгорьях Алтая: баня, чистый воздух и маршруты для прогулок.', null]
];

const messages = [
  [1, 'Мария', 'maria@example.com', 'Здравствуйте! Свободен ли дом на выходные?'],
  [3, 'Олег', 'oleg@example.com', 'Подскажите, можно ли с домашним животным?']
];

const run = db.transaction(() => {
  if (process.argv.includes('--reset')) {
    db.exec('DELETE FROM sessions; DELETE FROM messages; DELETE FROM listings; DELETE FROM users; DELETE FROM sqlite_sequence;');
  }
  if (db.prepare('SELECT COUNT(*) AS c FROM listings').get().c > 0) return false;

  const addUser = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
  const demoHash = hashPassword(DEMO_PASSWORD);
  users.forEach(u => addUser.run(u[0], u[1], demoHash));
  const addListing = db.prepare(
    'INSERT INTO listings (owner_id, title, location, price_per_night, description, rating) VALUES (?,?,?,?,?,?)');
  listings.forEach(l => addListing.run(...l));
  const addMsg = db.prepare('INSERT INTO messages (listing_id, name, email, message) VALUES (?,?,?,?)');
  messages.forEach(m => addMsg.run(...m));
  return true;
});

function seed() {
  const done = run();
  console.log(done ? 'База заполнена тестовыми данными.' : 'База уже содержит данные (используйте npm run reset).');
}

if (require.main === module) seed();
module.exports = seed;
