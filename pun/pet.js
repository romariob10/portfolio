'use strict';

const $ = (selector) => document.querySelector(selector);
const root = document.documentElement;
const room = $('#room');
const stage = $('#stage-touch');
const pet = $('#pet');
const petAnchor = $('#pet-anchor');
const clock = $('#clock');
const dialog = $('#settings');
const themeColor = $('meta[name="theme-color"]');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const tabButtons = [...document.querySelectorAll('[role="tab"]')];

const palette = {
  coral: { label: 'Коралл', color: '#ff7451', light: '#ff9878', dark: '#f25231' },
  lemon: { label: 'Лимон', color: '#ffd456', light: '#ffe990', dark: '#efa821' },
  mint: { label: 'Мята', color: '#79db9e', light: '#b7ecc3', dark: '#42b977' },
  blue: { label: 'Небо', color: '#65b8fa', light: '#a3d8ff', dark: '#3e8ce4' },
  lilac: { label: 'Сирень', color: '#b79bf8', light: '#d8bfff', dark: '#946be4' },
  pink: { label: 'Розовый', color: '#fa8bbd', light: '#ffc0de', dark: '#e565a1' },
};

const defaults = {
  name: 'Пунь', palette: 'coral', shape: 'blob', mood: 'auto', motion: 'soft',
  follow: true, theme: 'dark', invert: 'silhouette', format: '24',
  duration: '15', date: true, seconds: false, hints: true, awake: true,
};

const faces = {
  curious: 'Любопытничает',
  happy: 'Радуется',
  sleepy: 'Дремлет',
};

const storageKey = 'pun-pet-preferences-v1';
const choiceButtons = () => [...document.querySelectorAll('[data-pref]')];
const checkboxes = [...document.querySelectorAll('[data-check]')];

for (const [value, color] of Object.entries(palette)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'swatch';
  button.dataset.pref = 'palette';
  button.dataset.value = value;
  button.setAttribute('aria-label', color.label);
  button.title = color.label;
  button.style.setProperty('--swatch', color.color);
  button.append(document.createElement('span'));
  $('#palette').append(button);
}

const prefs = readPrefs();
let automaticFace = 'curious';
let clickCount = 0;
let clickTimer;
let clockTimer;
let clockTicker;
let blinkTimer;
let blinkEnd;
let glanceTimer;
let gazeReset;
let moodTimer;
let closeTimer;
let wakeLock;
let wakeRequest;
let patAnimation;
let patTimer;
let settingsTrigger;
let lastPointerMove = -Infinity;

const timeFormatters = {
  '24': new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  '12': new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }),
};
const dateFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', month: 'long', day: 'numeric' });

function readPrefs() {
  const result = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) ?? {};
    const validChoices = choiceButtons();
    for (const [key, fallback] of Object.entries(defaults)) {
      const value = saved[key];
      if (key === 'name' && typeof value === 'string') result.name = value.trim().slice(0, 18) || fallback;
      if (typeof fallback === 'boolean' && typeof value === 'boolean') result[key] = value;
      if (validChoices.some((button) => button.dataset.pref === key && button.dataset.value === value)) result[key] = value;
    }
  } catch {
    // The pet still works when storage is unavailable or contains old data.
  }
  return result;
}

function savePrefs() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(prefs));
  } catch {
    // Keep using the current preferences for this session.
  }
}

function announce(message) {
  $('#announcement').textContent = message;
}

function applyName() {
  const name = prefs.name.trim() || defaults.name;
  const wordmark = $('#wordmark-name');
  const period = document.createElement('span');
  period.textContent = '.';
  wordmark.replaceChildren(name.toLocaleLowerCase('ru'), period);
  document.title = name + ' — экранный питомец';
}

function renderPrefs() {
  const color = palette[prefs.palette];
  root.style.setProperty('--accent', color.color);
  root.style.setProperty('--accent-light', color.light);
  root.style.setProperty('--accent-dark', color.dark);
  root.dataset.theme = prefs.theme;
  root.dataset.invert = prefs.invert;
  root.dataset.shape = prefs.shape;
  root.dataset.hints = String(prefs.hints);
  root.dataset.motion = prefs.motion;
  themeColor.content = prefs.theme === 'color' ? color.color : '#131210';
  applyName();
  applyMood();
  for (const button of choiceButtons()) {
    button.setAttribute('aria-pressed', prefs[button.dataset.pref] === button.dataset.value);
  }
  for (const input of checkboxes) input.checked = prefs[input.dataset.check];
  if (document.activeElement !== $('#pet-name')) $('#pet-name').value = prefs.name;
  if (room.dataset.view === 'clock') updateClock();
}

function applyMood() {
  const face = prefs.mood === 'auto' ? automaticFace : prefs.mood;
  root.dataset.face = face;
  $('#mood-label').textContent = faces[face];
}

function setPref(key, value) {
  prefs[key] = value;
  renderPrefs();
  savePrefs();
  if (key === 'awake') void syncWakeLock();
  if (['mood', 'motion', 'follow'].includes(key)) scheduleIdle();
}

function switchTheme() {
  setPref('theme', prefs.theme === 'dark' ? 'color' : 'dark');
  announce(prefs.theme === 'dark' ? 'Тёмная тема' : 'Цветная тема');
}

function updateClock() {
  const now = new Date();
  const parts = timeFormatters[prefs.format].formatToParts(now);
  const number = (type) => parts.find((part) => part.type === type)?.value ?? '';
  const shownTime = number('hour') + ':' + number('minute');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const extra = [prefs.seconds ? seconds : '', number('dayPeriod')].filter(Boolean).join('\n');
  const time = $('#clock-time');
  const date = $('#clock-date');
  date.hidden = !prefs.date;
  if (prefs.date) date.textContent = dateFormatter.format(now);
  time.dateTime = now.toTimeString().slice(0, 8);
  time.textContent = shownTime;
  time.setAttribute('aria-label', shownTime + (prefs.seconds ? ':' + seconds : '') + ' ' + number('dayPeriod'));
  $('#clock-seconds').textContent = extra;
  return time.getAttribute('aria-label').trim();
}

function showClock() {
  const progress = $('#clock-progress');
  const duration = Number(prefs.duration) * 1000;
  clock.removeAttribute('inert');
  clock.setAttribute('aria-hidden', 'false');
  progress.hidden = !duration;
  progress.removeAttribute('data-counting');
  room.style.setProperty('--clock-duration', duration + 'ms');
  room.dataset.view = 'clock';
  stage.setAttribute('aria-label', 'Питомец. Скрыть время');
  announce('Сейчас ' + updateClock());
  clearTimeout(clockTimer);
  clearInterval(clockTicker);
  clockTicker = setInterval(updateClock, 250);
  if (duration) {
    requestAnimationFrame(() => {
      if (room.dataset.view === 'clock') progress.dataset.counting = '';
    });
    clockTimer = setTimeout(hideClock, duration);
  }
}

function hideClock() {
  room.dataset.view = 'pet';
  clock.setAttribute('aria-hidden', 'true');
  clock.setAttribute('inert', '');
  stage.setAttribute('aria-label', 'Питомец. Показать время');
  clearTimeout(clockTimer);
  clearInterval(clockTicker);
}

function toggleClock() {
  if (room.dataset.view === 'clock') hideClock();
  else showClock();
}

function showTab(name, focus = false) {
  for (const tab of tabButtons) {
    const active = tab.id === 'tab-' + name;
    tab.setAttribute('aria-selected', active);
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    if (active && focus) tab.focus();
  }
  $('#settings-content').scrollTop = 0;
}

function openSettings(trigger = document.activeElement) {
  if (dialog.open) return;
  hideClock();
  settingsTrigger = trigger === document.body ? stage : trigger;
  root.dataset.settings = 'true';
  dialog.showModal();
  $('[role="tab"][aria-selected="true"]').focus({ preventScroll: true });
}

function closeSettings(afterClose) {
  if (!dialog.open || dialog.hasAttribute('data-closing')) return;
  root.dataset.settings = 'false';
  dialog.dataset.closing = '';
  closeTimer = setTimeout(() => {
    dialog.close();
    settingsTrigger?.focus({ preventScroll: true });
    afterClose?.();
  }, reduceMotion.matches ? 0 : 280);
}

function reactToTouch() {
  if (prefs.motion === 'still' || reduceMotion.matches) return;
  patAnimation?.cancel();
  patAnimation = pet.animate(
    [{ scale: '1' }, { scale: '1.045 .93', offset: .36 }, { scale: '.985 1.028', offset: .68 }, { scale: '1' }],
    { duration: 540, easing: 'cubic-bezier(.22, 1, .32, 1)' },
  );
  pet.dataset.pat = '';
  clearTimeout(patTimer);
  patTimer = setTimeout(() => pet.removeAttribute('data-pat'), 360);
}

function clearGesture() {
  clearTimeout(clickTimer);
  clickCount = 0;
}

function handleTap(event) {
  if (event.detail === 0) {
    clearGesture();
    toggleClock();
    return;
  }
  if (prefs.follow && prefs.motion !== 'still' && !reduceMotion.matches) {
    lastPointerMove = performance.now();
    lookAt(event.clientX, event.clientY);
    clearTimeout(gazeReset);
    gazeReset = setTimeout(() => setLook(0, 0), 1150);
  }
  if (clickCount === 0) reactToTouch();
  clickCount += 1;
  clearTimeout(clickTimer);
  if (clickCount === 3) {
    clearGesture();
    switchTheme();
    return;
  }
  clickTimer = setTimeout(() => {
    if (clickCount === 2) openSettings(stage);
    else toggleClock();
    clearGesture();
  }, 310);
}

function setLook(x, y) {
  const size = petAnchor.offsetWidth;
  pet.style.setProperty('--look-x', x * size * .022 + 'px');
  pet.style.setProperty('--look-y', y * size * .018 + 'px');
  pet.style.setProperty('--look-face-x', x * size * .018 + 'px');
  pet.style.setProperty('--look-face-y', y * size * .015 + 'px');
}

function lookAt(x, y) {
  const petRect = petAnchor.getBoundingClientRect();
  const dx = x - (petRect.left + petRect.width / 2);
  const dy = y - (petRect.top + petRect.height / 2);
  const distance = Math.max(Math.hypot(dx, dy), petRect.width * .55, 1);
  setLook(dx / distance, dy / distance);
}

function canMove() {
  return prefs.motion !== 'still' && !reduceMotion.matches && !document.hidden;
}

function blink(delay) {
  blinkTimer = setTimeout(() => {
    pet.dataset.blink = '';
    blinkEnd = setTimeout(() => pet.removeAttribute('data-blink'), root.dataset.face === 'sleepy' ? 270 : 115);
    blink((prefs.motion === 'lively' ? 2300 : 4300) + Math.random() * 4000);
  }, delay);
}

function glance(delay) {
  glanceTimer = setTimeout(() => {
    if (room.dataset.view === 'pet' && !dialog.open && performance.now() - lastPointerMove > 3800) {
      setLook((Math.random() - .5) * 1.55, (Math.random() - .5) * 1.3);
    }
    glance((prefs.motion === 'lively' ? 2800 : 6400) + Math.random() * 4500);
  }, delay);
}

function changeMood(delay) {
  moodTimer = setTimeout(() => {
    if (prefs.mood === 'auto') {
      const next = Object.keys(faces).filter((face) => face !== automaticFace);
      automaticFace = next[Math.floor(Math.random() * next.length)];
      applyMood();
    }
    changeMood((prefs.motion === 'lively' ? 9500 : 20500) + Math.random() * 9000);
  }, delay);
}

function scheduleIdle() {
  for (const timer of [blinkTimer, blinkEnd, glanceTimer, moodTimer, gazeReset, patTimer]) clearTimeout(timer);
  pet.removeAttribute('data-blink');
  pet.removeAttribute('data-pat');
  setLook(0, 0);
  if (!canMove()) return;
  blink(3700);
  glance(prefs.motion === 'lively' ? 3400 : 8300);
  changeMood(prefs.motion === 'lively' ? 12500 : 29000);
}

function wakeNote(message = '') {
  const note = $('#awake-note');
  note.hidden = !message;
  note.textContent = message;
}

async function syncWakeLock() {
  if (!prefs.awake || document.hidden) {
    const currentLock = wakeLock;
    wakeLock = undefined;
    if (currentLock && !currentLock.released) await currentLock.release();
    wakeNote();
    return;
  }
  if (!navigator.wakeLock) {
    wakeNote('Браузер не может удерживать экран включённым.');
    return;
  }
  if (wakeLock && !wakeLock.released || wakeRequest) return;
  try {
    wakeRequest = navigator.wakeLock.request('screen');
    const lock = await wakeRequest;
    if (!prefs.awake || document.hidden) {
      await lock.release();
      return;
    }
    wakeLock = lock;
    wakeNote();
    lock.addEventListener('release', () => {
      if (wakeLock !== lock) return;
      wakeLock = undefined;
      if (prefs.awake && !document.hidden) wakeNote('Устройство снова может выключить экран.');
    }, { once: true });
  } catch {
    if (prefs.awake && !document.hidden) wakeNote('Устройство не разрешило удерживать экран включённым.');
  } finally {
    wakeRequest = undefined;
  }
}

function syncFullscreen() {
  const label = document.fullscreenElement ? 'Выйти из полноэкранного режима' : 'На весь экран';
  $('#fullscreen').setAttribute('aria-label', label);
  $('#fullscreen').title = label;
  $('#fullscreen-setting').textContent = label;
}

async function toggleFullscreen(trigger) {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await root.requestFullscreen();
    else throw new Error('Fullscreen is unavailable');
    $('#fullscreen-note').hidden = true;
  } catch {
    openSettings(trigger);
    showTab('screen', true);
    const note = $('#fullscreen-note');
    const isAppleTouch = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    note.textContent = isAppleTouch
      ? 'В Safari нажми «Поделиться» → «На экран Домой» и открой питомца с иконки.'
      : 'Открой полноэкранный режим в меню браузера.';
    note.hidden = false;
    note.scrollIntoView({ block: 'nearest' });
  }
}

stage.addEventListener('click', handleTap);
stage.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'mouse' && prefs.follow && canMove()) {
    lastPointerMove = performance.now();
    lookAt(event.clientX, event.clientY);
  }
});
stage.addEventListener('pointerleave', () => setLook(0, 0));
$('.gestures').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  clearGesture();
  if (button.dataset.action === 'clock') toggleClock();
  if (button.dataset.action === 'settings') openSettings(button);
  if (button.dataset.action === 'theme') switchTheme();
});

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeSettings();
  const button = event.target.closest('[data-pref]');
  if (button) setPref(button.dataset.pref, button.dataset.value);
});
dialog.addEventListener('change', (event) => {
  const input = event.target.closest('[data-check]');
  if (input) setPref(input.dataset.check, input.checked);
});
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeSettings();
});
dialog.addEventListener('close', () => {
  clearTimeout(closeTimer);
  dialog.removeAttribute('data-closing');
  root.dataset.settings = 'false';
});
$('.settings-tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) showTab(tab.id.slice(4), true);
});
$('.settings-tabs').addEventListener('keydown', (event) => {
  const index = tabButtons.indexOf(event.target);
  if (index < 0) return;
  const next = {
    ArrowLeft: (index + tabButtons.length - 1) % tabButtons.length,
    ArrowRight: (index + 1) % tabButtons.length,
    Home: 0,
    End: tabButtons.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  showTab(tabButtons[next].id.slice(4), true);
});
$('#pet-name').addEventListener('input', (event) => {
  prefs.name = event.target.value.trim() || defaults.name;
  applyName();
  savePrefs();
});
$('#pet-name').addEventListener('blur', () => { $('#pet-name').value = prefs.name; });
$('#close-settings').addEventListener('click', () => closeSettings());
$('#done-settings').addEventListener('click', () => closeSettings());
$('#preview-clock').addEventListener('click', () => closeSettings(showClock));
$('#reset-settings').addEventListener('click', () => {
  Object.assign(prefs, defaults);
  automaticFace = 'curious';
  renderPrefs();
  scheduleIdle();
  savePrefs();
  void syncWakeLock();
  announce('Настройки сброшены');
});
for (const button of [$('#fullscreen'), $('#fullscreen-setting')]) {
  button.addEventListener('click', () => { void toggleFullscreen(button); });
}
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('visibilitychange', () => {
  scheduleIdle();
  if (room.dataset.view === 'clock') updateClock();
  void syncWakeLock();
});
document.addEventListener('keydown', (event) => {
  if (dialog.open || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input, textarea, select')) return;
  if (event.code === 'KeyS') openSettings();
  if (event.code === 'KeyT') switchTheme();
  if (event.code === 'KeyC') toggleClock();
  if (event.code === 'KeyF') void toggleFullscreen($('#fullscreen'));
  if (event.key === 'Escape' && room.dataset.view === 'clock') hideClock();
});
reduceMotion.addEventListener('change', scheduleIdle);

renderPrefs();
scheduleIdle();
void syncWakeLock();
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => {
    // The page can continue running without an offline cache.
  });
}
