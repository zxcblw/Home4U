'use strict';

const burger = document.querySelector('#burger');
const headerMenu = document.querySelector('#header-menu');
const searchForm = document.querySelector('#search-form');
const searchInput = document.querySelector('#search-input');
const listingGrid = document.querySelector('#listing-grid');
const emptyMessage = document.querySelector('#empty-message');
const createModal = document.querySelector('#create-modal');
const contactModal = document.querySelector('#contact-modal');
const profileModal = document.querySelector('#profile-modal');
const toast = document.querySelector('#toast');

let toastTimer;

function showToast(message, type = 'info') {
  toast.textContent = message;
  toast.classList.toggle('error', type === 'error');
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), type === 'error' ? 5000 : 3000);
}

function openModal(modal) {
  if (typeof modal.showModal === 'function') {
    modal.showModal();
    document.body.classList.add('modal-open');
  } else {
    showToast('Ваш браузер не поддерживает модальные окна.');
  }
}

function closeModal(modal) {
  modal.close();
  if (![createModal, contactModal, profileModal].some(item => item.open)) {
    document.body.classList.remove('modal-open');
  }
}

[createModal, contactModal, profileModal].forEach(modal => {
  modal.addEventListener('close', () => {
    if (![createModal, contactModal, profileModal].some(item => item.open)) {
      document.body.classList.remove('modal-open');
    }
  });
  modal.querySelector('.close-modal').addEventListener('click', () => closeModal(modal));
  modal.addEventListener('click', event => {
    if (event.target === modal) closeModal(modal);
  });
});

burger.addEventListener('click', () => {
  const isOpen = headerMenu.classList.toggle('menu-open');
  burger.setAttribute('aria-expanded', String(isOpen));
  burger.setAttribute('aria-label', isOpen ? 'Закрыть меню' : 'Открыть меню');
});

headerMenu.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => {
    headerMenu.classList.remove('menu-open');
    burger.setAttribute('aria-expanded', 'false');
  });
});

document.querySelector('#profile-open').addEventListener('click', () => openModal(profileModal));
document.querySelector('#create-open').addEventListener('click', () => {
  if (!getToken()) {
    showToast('Войдите в аккаунт, чтобы создать объявление.');
    openModal(profileModal);
  } else {
    openModal(createModal);
  }
});

searchForm.addEventListener('submit', event => {
  event.preventDefault();
  const query = searchInput.value.trim().toLocaleLowerCase('ru');
  let visibleCount = 0;

  listingGrid.querySelectorAll('.listing-card').forEach(card => {
    const matches = card.dataset.title.includes(query) ||
      card.textContent.toLocaleLowerCase('ru').includes(query);
    card.hidden = !matches;
    if (matches) visibleCount += 1;
  });

  emptyMessage.hidden = visibleCount !== 0;
  if (query && visibleCount === 0) showToast('Подходящие объявления не найдены.');
  else if (query) showToast(`Найдено объявлений: ${visibleCount}.`);
});

searchInput.addEventListener('input', () => {
  if (!searchInput.value.trim()) {
    listingGrid.querySelectorAll('.listing-card').forEach(card => { card.hidden = false; });
    emptyMessage.hidden = true;
  }
});

listingGrid.addEventListener('click', event => {
  const favorite = event.target.closest('.favorite-button');
  if (favorite) {
    const isFavorite = favorite.getAttribute('aria-pressed') !== 'true';
    favorite.setAttribute('aria-pressed', String(isFavorite));
    favorite.textContent = isFavorite ? '♥' : '♡';
    favorite.setAttribute('aria-label', isFavorite ? 'Убрать из избранного' : 'Добавить в избранное');
    showToast(isFavorite ? 'Добавлено в избранное.' : 'Удалено из избранного.');
    return;
  }

  const contactButton = event.target.closest('.contact-button');
  if (contactButton) {
    document.querySelector('#contact-context').textContent = contactButton.dataset.listing;
    document.querySelector('#contact-form').dataset.listingId = contactButton.dataset.listingId;
    openModal(contactModal);
  }
});

function validateForm(form, errorElement, rules) {
  let firstInvalid = null;
  let errorMessage = '';

  rules.forEach(rule => {
    const field = form.elements[rule.name];
    const value = field.value.trim();
    let message = '';

    if (rule.required && !value) {
      message = 'Заполните поле «' + rule.label + '».';
    } else if (value && rule.minLength && value.length < rule.minLength) {
      message = `Поле «${rule.label}» должно содержать не менее ${rule.minLength} символов.`;
    } else if (value && rule.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      message = 'Введите корректный адрес электронной почты.';
    } else if (value && rule.type === 'number' && (!Number.isFinite(Number(value)) ||
      Number(value) < rule.min || Number(value) > rule.max)) {
      message = `Цена должна быть от ${rule.min} до ${rule.max}.`;
    }

    field.setAttribute('aria-invalid', String(Boolean(message)));
    if (message && !errorMessage) {
      errorMessage = message;
      firstInvalid = field;
    }
  });

  errorElement.textContent = errorMessage;
  if (firstInvalid) firstInvalid.focus();
  return !errorMessage;
}

// ===== Работа с REST API =====
// Если страница открыта через Express — API на том же домене; иначе (Live Server, file://) — localhost:3000
const isLocalDev = location.protocol === 'file:' ||
  (['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '3000');
const API_URL = window.HOME4U_API || (isLocalDev ? 'http://localhost:3000/api' : '/api');
const REQUEST_TIMEOUT = 45000; // бесплатные хостинги «просыпаются» до минуты

// Пока идёт запрос — блокируем кнопки отправки и показываем спиннер
let pendingRequests = 0;
function trackRequest(delta) {
  pendingRequests += delta;
  document.querySelectorAll('button[type="submit"]').forEach(button => {
    button.disabled = pendingRequests > 0;
    button.classList.toggle('is-loading', pendingRequests > 0);
  });
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  trackRequest(1);
  let response;
  try {
    response = await fetch(API_URL + path, { ...options, headers, signal: controller.signal });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Сервер слишком долго отвечает. Попробуйте ещё раз чуть позже.');
    }
    throw new Error(navigator.onLine
      ? 'Не удалось связаться с сервером. Проверьте, что он запущен, и повторите попытку.'
      : 'Нет подключения к интернету. Проверьте сеть и повторите попытку.');
  } finally {
    clearTimeout(timer);
    trackRequest(-1);
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) setSession(null);
    if (response.status >= 500) throw new Error('Ошибка на сервере. Попробуйте позже.');
    const details = data.details ? ' ' + data.details.join('; ') : '';
    throw new Error((data.error || 'Ошибка запроса') + details);
  }
  return data;
}

// Загруженные фото лежат на сервере API, а не рядом с HTML
function imageSrc(url) {
  if (!url || !url.startsWith('uploads/')) return url;
  return API_URL.replace(/\/api$/, '') + '/' + url;
}

// ===== Загрузка фото =====
const MAX_PHOTO_SIDE = 1200;
const MAX_PHOTO_FILE = 15 * 1024 * 1024;
const photoInput = document.querySelector('#property-photo');
const photoPreview = document.querySelector('#photo-preview');
let previewUrl = null;

photoInput.addEventListener('change', () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const file = photoInput.files[0];
  previewUrl = file ? URL.createObjectURL(file) : null;
  photoPreview.src = previewUrl || '';
  photoPreview.hidden = !file;
});

// Уменьшает фото (до 1200 px) и превращает в JPEG data URL, чтобы запрос был лёгким
function preparePhoto(file) {
  if (!file) return Promise.resolve(null);
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    return Promise.reject(new Error('Фото должно быть в формате JPG, PNG или WebP.'));
  }
  if (file.size > MAX_PHOTO_FILE) {
    return Promise.reject(new Error('Файл слишком большой (максимум 15 МБ).'));
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать изображение.'));
    };
    img.src = url;
  });
}

function buildCard(item) {
  const card = document.createElement('article');
  card.className = 'listing-card';
  card.dataset.id = item.id;
  card.dataset.title = `${item.title} ${item.location} ${item.description}`.toLocaleLowerCase('ru');

  const imageWrap = document.createElement('div');
  imageWrap.className = 'listing-image-wrap';
  const link = document.createElement('a');
  link.href = `listing.html?id=${item.id}`;
  link.className = 'listing-open';
  const image = document.createElement('img');
  image.className = 'listing-image';
  image.src = imageSrc(item.image_url);
  image.alt = item.title;
  link.append(image);
  const favorite = document.createElement('button');
  favorite.className = 'favorite-button';
  favorite.type = 'button';
  favorite.setAttribute('aria-label', 'Добавить в избранное');
  favorite.setAttribute('aria-pressed', 'false');
  favorite.textContent = '♡';
  imageWrap.append(link, favorite);

  const info = document.createElement('div');
  info.className = 'listing-info';
  const place = document.createElement('div');
  place.className = 'listing-location';
  place.textContent = item.location;
  const bottom = document.createElement('div');
  bottom.className = 'listing-bottom';
  const priceElement = document.createElement('span');
  priceElement.className = 'listing-price';
  priceElement.textContent = `$${item.price} `;
  const small = document.createElement('small');
  small.textContent = '/ ночь';
  priceElement.append(small);
  const rating = document.createElement('span');
  rating.className = 'rating';
  rating.textContent = item.rating == null ? '★ Новое' : `★ ${Number(item.rating).toFixed(2)}`;
  bottom.append(priceElement, rating);
  info.append(place, bottom);

  const contact = document.createElement('button');
  contact.className = 'contact-button';
  contact.type = 'button';
  contact.dataset.listing = `${item.title} — ${item.location}`;
  contact.dataset.listingId = item.id;
  contact.textContent = 'Связаться с арендодателем';

  card.append(imageWrap, info, contact);
  return card;
}

const loader = document.querySelector('#loader');
const loaderText = document.querySelector('#loader-text');
const errorState = document.querySelector('#error-state');
const errorText = document.querySelector('#error-text');

async function loadListings() {
  errorState.hidden = true;
  emptyMessage.hidden = true;
  loaderText.textContent = 'Загрузка объявлений…';
  loader.hidden = false;
  listingGrid.setAttribute('aria-busy', 'true');
  const slowTimer = setTimeout(() => {
    loaderText.textContent = 'Сервер запускается, это может занять до минуты…';
  }, 4000);

  try {
    const items = await api('/listings');
    listingGrid.replaceChildren(...items.map(buildCard));
    emptyMessage.hidden = items.length !== 0;
  } catch (error) {
    listingGrid.replaceChildren();
    errorText.textContent = error.message;
    errorState.hidden = false;
    showToast(error.message, 'error');
  } finally {
    clearTimeout(slowTimer);
    loader.hidden = true;
    listingGrid.removeAttribute('aria-busy');
  }
}

document.querySelector('#retry-button').addEventListener('click', loadListings);
window.addEventListener('offline', () => showToast('Соединение с интернетом потеряно.', 'error'));
window.addEventListener('online', () => {
  showToast('Соединение восстановлено.');
  if (!errorState.hidden) loadListings();
});

const createForm = document.querySelector('#create-form');
createForm.addEventListener('submit', async event => {
  event.preventDefault();
  const isValid = validateForm(createForm, document.querySelector('#create-error'), [
    { name: 'title', label: 'Название жилья', required: true, minLength: 3 },
    { name: 'location', label: 'Город или адрес', required: true, minLength: 2 },
    { name: 'price', label: 'Цена', required: true, type: 'number', min: 1, max: 100000 },
    { name: 'description', label: 'Описание', required: true, minLength: 10 }
  ]);
  if (!isValid) return;

  const data = new FormData(createForm);
  try {
    const image = await preparePhoto(photoInput.files[0]);
    const created = await api('/listings', {
      method: 'POST',
      body: JSON.stringify({
        title: data.get('title'),
        location: data.get('location'),
        price: Number(data.get('price')),
        description: data.get('description'),
        image
      })
    });
    const card = buildCard(created);
    listingGrid.prepend(card);
    emptyMessage.hidden = true;
    createForm.reset();
    photoPreview.hidden = true;
    createForm.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
    document.querySelector('#create-error').textContent = '';
    closeModal(createModal);
    showToast('Объявление опубликовано и сохранено в базе данных.');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (error) {
    document.querySelector('#create-error').textContent = error.message;
    showToast(error.message, 'error');
  }
});

const contactForm = document.querySelector('#contact-form');
contactForm.addEventListener('submit', async event => {
  event.preventDefault();
  const isValid = validateForm(contactForm, document.querySelector('#contact-error'), [
    { name: 'name', label: 'Ваше имя', required: true, minLength: 2 },
    { name: 'email', label: 'Электронная почта', required: true, type: 'email' },
    { name: 'message', label: 'Сообщение', required: true, minLength: 10 }
  ]);
  if (!isValid) return;

  try {
    await api('/messages', {
      method: 'POST',
      body: JSON.stringify({
        listing_id: Number(contactForm.dataset.listingId),
        name: contactForm.elements.name.value,
        email: contactForm.elements.email.value,
        message: contactForm.elements.message.value
      })
    });
    contactForm.reset();
    contactForm.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
    document.querySelector('#contact-error').textContent = '';
    closeModal(contactModal);
    showToast('Сообщение отправлено арендодателю.');
  } catch (error) {
    document.querySelector('#contact-error').textContent = error.message;
    showToast(error.message, 'error');
  }
});

loadListings();

// ===== Вход и регистрация =====
const TOKEN_KEY = 'home4u_token';
let currentUser = null;
let authMode = 'login';

const authForm = document.querySelector('#auth-form');
const authError = document.querySelector('#auth-error');
const profileButton = document.querySelector('#profile-open');

function getToken() {
  try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
}

function setSession(token, user) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (e) { /* хранилище недоступно */ }
  currentUser = user || null;
  renderAuth();
}

function renderAuth() {
  const loggedIn = Boolean(currentUser);
  const isRegister = authMode === 'register';
  document.querySelector('#auth-guest').hidden = loggedIn;
  document.querySelector('#auth-user').hidden = !loggedIn;
  document.querySelector('#profile-title').textContent = loggedIn ? 'Профиль' : (isRegister ? 'Регистрация' : 'Вход');
  document.querySelector('.register-only').hidden = !isRegister;
  document.querySelector('#auth-submit').textContent = isRegister ? 'Создать аккаунт' : 'Войти';
  document.querySelector('#auth-password').autocomplete = isRegister ? 'new-password' : 'current-password';
  document.querySelectorAll('.auth-tab').forEach(tab => {
    const active = tab.dataset.mode === authMode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  profileButton.classList.toggle('logged-in', loggedIn);
  profileButton.setAttribute('aria-label', loggedIn ? `Профиль: ${currentUser.name}` : 'Войти в аккаунт');
  if (loggedIn) {
    document.querySelector('#auth-user-name').textContent = currentUser.name;
    document.querySelector('#auth-user-email').textContent = currentUser.email;
  }
}

function setAuthMode(mode) {
  authMode = mode;
  authError.textContent = '';
  authForm.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
  renderAuth();
}

document.querySelectorAll('.auth-tab').forEach(tab => {
  tab.addEventListener('click', () => setAuthMode(tab.dataset.mode));
});

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  const isRegister = authMode === 'register';
  const rules = [
    { name: 'email', label: 'Электронная почта', required: true, type: 'email' },
    { name: 'password', label: 'Пароль', required: true, minLength: isRegister ? 6 : 1 }
  ];
  if (isRegister) rules.unshift({ name: 'name', label: 'Имя', required: true, minLength: 2 });
  if (!validateForm(authForm, authError, rules)) return;

  const body = { email: authForm.elements.email.value, password: authForm.elements.password.value };
  if (isRegister) body.name = authForm.elements.name.value;

  try {
    const data = await api(isRegister ? '/auth/register' : '/auth/login', {
      method: 'POST',
      body: JSON.stringify(body)
    });
    setSession(data.token, data.user);
    authForm.reset();
    authError.textContent = '';
    closeModal(profileModal);
    showToast(`Здравствуйте, ${data.user.name}!`);
  } catch (error) {
    authError.textContent = error.message;
    showToast(error.message, 'error');
  }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  try { await api('/auth/logout', { method: 'POST' }); } catch (e) { /* токен уже недействителен */ }
  setSession(null);
  closeModal(profileModal);
  showToast('Вы вышли из аккаунта.');
});

profileButton.addEventListener('click', () => { authError.textContent = ''; renderAuth(); });

// Восстановить вход после перезагрузки страницы
renderAuth();
if (getToken()) {
  api('/auth/me').then(data => setSession(getToken(), data.user)).catch(() => setSession(null));
}
