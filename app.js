/* ZGames Workdesk — application */
(() => {
'use strict';

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const STORAGE_KEY = 'zgames-workdesk-state-v1';
const KEY_SESSION = 'zgames-workdesk-session-key-v1';
const KEY_LOCAL = 'zgames-workdesk-local-key-v1';

const ICON_PATHS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4Z"/>',
  checks: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/>',
  video: '<path d="m16 13 5.2 3.3a.5.5 0 0 0 .8-.4V8.1a.5.5 0 0 0-.8-.4L16 11"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.98 19.35a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 8.98a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9c.24.63.82 1.06 1.56 1.06H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  check: '<path d="m5 12 4.5 4.5L19 6.5"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l2.7 2.7H6.3L9 10.8Z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 21h16"/>',
  upload: '<path d="M12 21V9m0 0 4 4m-4-4-4 4M4 3h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2 0-2.8-.8-.7-2-.7-2.8 0Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.9A12.8 12.8 0 0 1 22 2c0 2.7-.8 7.4-6.1 11a22 22 0 0 1-3.9 2Z"/><path d="M9 12H4s.5-2.8 2-4c1.7-1.4 5 0 5 0M12 15v5s2.8-.5 4-2c1.4-1.7 0-5 0-5"/>',
  film: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M7 3v18M17 3v18M2 8h5M2 16h5M17 8h5M17 16h5M2 12h20"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l2.9-2.9a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-2.9 2.9a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  play: '<path d="m8 5 11 7-11 7V5Z"/>',
  alert: '<path d="M10.3 3.8 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  tag: '<path d="M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".7" fill="currentColor"/>',
  youtube: '<path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2C2 9 2 12 2 12s0 3 .4 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9C22 15 22 12 22 12s0-3-.4-4.8Z"/><path d="m10 15 5-3-5-3v6Z" fill="currentColor" stroke="none"/>',
  telegram: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  store: '<path d="M3 9 4.5 3h15L21 9"/><path d="M4 9h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/><path d="M8 21v-7h8v7"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>'
};
function ic(name, cls) {
  return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[name] || '') + '</svg>';
}
function iconForChannel(id) {
  if (id === 'vk') return '<span class="letter">VK</span>';
  const map = { instagram: 'instagram', youtube: 'youtube', telegram: 'telegram', rustore: 'store', site: 'globe', landing: 'link' };
  return ic(map[id] || 'globe');
}
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function attr(v) { return esc(v); }
function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {} if (typeof searchIndexCache !== 'undefined') searchIndexCache = null; }
function blankState() { return { checks: {}, calendar: {}, film: {}, pr: {}, notes: null, customLists: [], extraItems: {}, theme: 'dark' }; }
function readState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') return Object.assign(blankState(), raw);
  } catch (e) {}
  return blankState();
}
let state = readState();
let data = null;
let vaultObj = null;
let currentView = 'overview';
let ui = { cal: { week: 'all', type: 'all', status: 'all', search: '' }, notes: { search: '', selectedId: null, justCreated: false }, media: { search: '' }, channels: { type: 'all', priority: 'all', search: '' }, docs: { search: '', folder: 'all' }, checklistId: 'release', searchIndex: 0, searchResults: [] };

const VIEW_META = {
  overview: { title: 'Обзор', eyebrow: 'РАБОЧИЙ СТОЛ', icon: 'grid' },
  publications: { title: 'Публикации', eyebrow: 'КОНТЕНТ И РЕЛИЗЫ', icon: 'send' },
  checklists: { title: 'Чек-листы', eyebrow: 'КОНТРОЛЬ ЗАДАЧ', icon: 'checks' },
  notes: { title: 'Заметки', eyebrow: 'ИДЕИ И ПАМЯТКИ', icon: 'note' },
  media: { title: 'Медиатека', eyebrow: 'ВИДЕО И ФАЙЛЫ', icon: 'video' },
  channels: { title: 'Каналы и PR', eyebrow: 'ПЛОЩАДКИ И СВЯЗИ', icon: 'globe' },
  docs: { title: 'Документы', eyebrow: 'ИСХОДНИКИ И ОТЧЁТЫ', icon: 'file' },
  settings: { title: 'Настройки', eyebrow: 'ДОСТУП И ДАННЫЕ', icon: 'settings' }
};
const NAV_MAIN = [
  { id: 'overview', label: 'Обзор', icon: 'grid' },
  { id: 'publications', label: 'Публикации', icon: 'send' },
  { id: 'checklists', label: 'Чек-листы', icon: 'checks' },
  { id: 'notes', label: 'Заметки', icon: 'note' }
];
const NAV_RES = [
  { id: 'media', label: 'Медиатека', icon: 'video' },
  { id: 'channels', label: 'Каналы и PR', icon: 'globe' },
  { id: 'docs', label: 'Документы', icon: 'file' }
];
const STAGES = {
  planned: { label: 'Запланировано', tone: 'muted', cls: '' },
  need_edit: { label: 'Нужен монтаж', tone: 'orange', cls: 's-edit' },
  need_design: { label: 'Нужен дизайн', tone: 'violet', cls: 's-design' },
  need_layout: { label: 'Нужна вёрстка', tone: 'blue', cls: 's-layout' },
  in_progress: { label: 'В работе', tone: 'teal', cls: 's-progress' },
  ready: { label: 'Готово к публикации', tone: 'green', cls: 's-ready' },
  published: { label: 'Опубликовано', tone: 'green', cls: 's-published' },
  skipped: { label: 'Пропущено', tone: 'muted', cls: 's-skipped' }
};
const STAGE_ORDER = ['need_edit', 'need_design', 'need_layout', 'in_progress', 'ready', 'published', 'skipped'];
const PR_STATUSES = {
  not_sent: { label: 'Не отправлено', cls: '' },
  awaiting: { label: 'Ждём ответ', cls: 's-awaiting' },
  replied: { label: 'Ответили', cls: 's-replied' },
  declined: { label: 'Отказ', cls: 's-declined' },
  blocked: { label: 'Недоступно', cls: 's-blocked' }
};
const FILM_PLATFORMS = [ { id: 'youtube', label: 'YouTube' }, { id: 'vk', label: 'VK' }, { id: 'instagram', label: 'Instagram' }, { id: 'telegram', label: 'Telegram' } ];

function toast(msg, type) {
  const root = $('#toast-root'); if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.innerHTML = ic(type === 'error' ? 'alert' : 'check') + '<span>' + esc(msg) + '</span>';
  root.appendChild(el);
  setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 240); }, 2300);
}
async function copyText(text, okMsg) {
  const val = String(text == null ? '' : text);
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(val);
    else throw new Error('no clipboard');
  } catch (e) {
    try {
      const ta = document.createElement('textarea'); ta.value = val; ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.focus(); ta.select(); document.execCommand('copy'); ta.remove();
    } catch (err) { toast('Не удалось скопировать', 'error'); return; }
  }
  toast(okMsg || 'Скопировано');
}

/* ---------- encryption / auth ---------- */
function b64ToBuf(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
function bufToB64(buf) { const bytes = new Uint8Array(buf); let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
let vaultPromise = null;
function getVault() {
  if (!vaultPromise) vaultPromise = fetch('vault.json', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('vault fetch ' + r.status); return r.json(); });
  return vaultPromise;
}
function storedKey() { try { return sessionStorage.getItem(KEY_SESSION) || localStorage.getItem(KEY_LOCAL) || ''; } catch (e) { return ''; } }
function saveKey(rawB64, remember) {
  try {
    sessionStorage.setItem(KEY_SESSION, rawB64);
    if (remember) localStorage.setItem(KEY_LOCAL, rawB64); else localStorage.removeItem(KEY_LOCAL);
  } catch (e) {}
}
function clearStoredKey() { try { sessionStorage.removeItem(KEY_SESSION); localStorage.removeItem(KEY_LOCAL); } catch (e) {} }
async function deriveKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
async function decryptVault(key, vault) {
  const buf = b64ToBuf(vault.ciphertext);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(vault.iv), tagLength: 128 }, key, buf);
  return JSON.parse(new TextDecoder().decode(plain));
}
async function unlockWithPassword(password, remember) {
  const vault = await getVault();
  const salt = b64ToBuf(vault.kdf.salt);
  const key = await deriveKey(password, salt, vault.kdf.iterations);
  const parsed = await decryptVault(key, vault);
  const raw = await crypto.subtle.exportKey('raw', key);
  saveKey(bufToB64(raw), remember);
  await enterApp(parsed);
}
async function tryStoredKey() {
  const raw = storedKey(); if (!raw) return false;
  try {
    const vault = await getVault();
    const key = await crypto.subtle.importKey('raw', b64ToBuf(raw), 'AES-GCM', true, ['decrypt']);
    const parsed = await decryptVault(key, vault);
    await enterApp(parsed, true);
    return true;
  } catch (e) { clearStoredKey(); return false; }
}
function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  state.theme = t;
  const themeBtn = $('#theme-btn');
  if (themeBtn) themeBtn.innerHTML = ic(t === 'light' ? 'moon' : 'sun');
}
async function enterApp(parsed, fromStored) {
  data = parsed;
  state = readState();
  if (!state.theme) state.theme = 'dark';
  applyTheme(state.theme);
  $('#gate').hidden = true; $('#gate').classList.add('hidden');
  $('#app').hidden = false; $('#app').classList.remove('hidden');
  renderChrome();
  if (!location.hash || !VIEW_META[location.hash.replace(/^#\//, '').split('?')[0]]) history.replaceState(null, '', '#/overview');
  currentView = location.hash.replace(/^#\//, '').split('?')[0] || 'overview';
  if (!VIEW_META[currentView]) currentView = 'overview';
  renderView();
  $$('.gate-main input, .gate-submit').forEach(el => { el.disabled = false; });
}
function lockApp() {
  data = null; vaultObj = null; searchIndexCache = null;
  clearStoredKey();
  state = blankState(); ui.searchResults = []; ui.notes.selectedId = null; ui.cal.week = 'all';
  $('#modal-root').innerHTML = '';
  $('#search-root').innerHTML = '';
  $('#view').innerHTML = '';
  $('#app').hidden = true; $('#app').classList.add('hidden');
  $('#app').classList.remove('sidebar-open');
  document.body.style.overflow = '';
  const gate = $('#gate'); gate.hidden = false; gate.classList.remove('hidden', 'loading');
  const pw = $('#unlock-password'); if (pw) { pw.value = ''; }
  const err = $('#unlock-error'); if (err) err.hidden = true;
  setTimeout(() => { try { pw.focus(); } catch (e) {} }, 60);
}


/* ---------- formatting helpers ---------- */
const MONTHS_SHORT = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
const WEEKDAYS = ['вс','пн','вт','ср','чт','пт','сб'];
function pad2(n) { return String(n).padStart(2, '0'); }
function parseYmd(s) { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function todayKey() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function formatCalDate(s) { const d = parseYmd(s); return d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()]; }
function formatCalDay(s) { const d = parseYmd(s); return { day: pad2(d.getDate()), month: MONTHS_SHORT[d.getMonth()], weekday: WEEKDAYS[d.getDay()] }; }
function formatUpdated(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function formatShortUpdated(iso) { const d = new Date(iso); if (isNaN(d)) return ''; return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function formatLongDate(d) {
  const months = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear() + ', ' + WEEKDAYS[d.getDay()];
}
function greeting() { const h = new Date().getHours(); if (h < 5) return 'Доброй ночи'; if (h < 12) return 'Доброе утро'; if (h < 18) return 'Добрый день'; return 'Добрый вечер'; }
function daysUntil(iso) { const d = new Date(iso); const ms = d.getTime() - Date.now(); return Math.ceil(ms / 86400000); }
function reminderCountdown(iso) {
  const d = new Date(iso); const ms = d.getTime() - Date.now();
  if (ms <= 0) return 'уже наступило';
  const days = Math.floor(ms / 86400000); const hours = Math.floor((ms % 86400000) / 3600000);
  if (days > 0) return 'через ' + days + ' ' + plural(days, 'день', 'дня', 'дней') + (hours > 0 ? ' ' + hours + ' ч' : '');
  return 'через ' + Math.max(1, hours) + ' ч';
}
function plural(n, one, few, many) { const m10 = n % 10, m100 = n % 100; if (m10 === 1 && m100 !== 11) return one; if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few; return many; }
function noteDate(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const now = new Date(); const same = d.toDateString() === now.toDateString();
  if (same) return 'сегодня, ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'вчера';
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1);
}

/* ---------- markdown (lightweight, safe) ---------- */
function mdInline(s) {
  let out = esc(s);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  return out;
}
function mdToHtml(md) {
  let s = String(md || '').replace(/\r\n/g, '\n');
  const blocks = [];
  s = s.replace(/```[^\n]*\n([\s\S]*?)```/g, (m, code) => { blocks.push(code.replace(/\s+$/, '')); return '\n\n@@CODE' + (blocks.length - 1) + '@@\n\n'; });
  const lines = s.split('\n');
  let html = ''; let list = null; let para = []; let quote = [];
  function inline(t) { return mdInline(t.trim()).replace(/`([^`]+)`/g, '<code>$1</code>'); }
  function closeList() { if (list) { html += '</' + list + '>'; list = null; } }
  function flushPara() { if (para.length) { html += '<p>' + para.map(inline).join(' ') + '</p>'; para = []; } }
  function flushQuote() { if (quote.length) { html += '<blockquote>' + quote.map(inline).join('<br>') + '</blockquote>'; quote = []; } }
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    const codeM = line.match(/^@@CODE(\d+)@@$/);
    if (codeM) { flushPara(); flushQuote(); closeList(); html += '<pre class="script-block">' + esc(blocks[Number(codeM[1])]) + '</pre>'; continue; }
    if (!line.trim()) { flushPara(); flushQuote(); closeList(); continue; }
    const h = line.match(/^(#{2,4})\s+(.+)$/);
    if (h) { flushPara(); flushQuote(); closeList(); const lv = h[1].length; html += '<h' + lv + '>' + inline(h[2]) + '</h' + lv + '>'; continue; }
    if (/^---+$/.test(line.trim())) { flushPara(); flushQuote(); closeList(); html += '<hr>'; continue; }
    const q = line.match(/^>\s?(.*)$/);
    if (q) { flushPara(); closeList(); quote.push(q[1]); continue; }
    flushQuote();
    const ul = line.match(/^\s*[-*]\s+(.+)$/);
    if (ul) { flushPara(); if (list !== 'ul') { closeList(); list = 'ul'; html += '<ul>'; } html += '<li>' + inline(ul[1]) + '</li>'; continue; }
    const ol = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (ol) { flushPara(); if (list !== 'ol') { closeList(); list = 'ol'; html += '<ol>'; } html += '<li>' + inline(ol[1]) + '</li>'; continue; }
    closeList(); para.push(line);
  }
  flushPara(); flushQuote(); closeList();
  return html;
}

/* ---------- state accessors ---------- */
function isChecked(item) {
  if (Object.prototype.hasOwnProperty.call(state.checks, item.id)) return !!state.checks[item.id];
  return !!item.done;
}
function setChecked(id, val) { state.checks[id] = !!val; saveState(); }
function calState(item) {
  const s = state.calendar[item.id] || {};
  return { stage: s.stage || item.initialStage || 'planned', url: s.url || '', note: s.note || '' };
}
function setCalState(id, patch) {
  const cur = Object.assign({}, state.calendar[id] || {});
  Object.assign(cur, patch); state.calendar[id] = cur; saveState();
}
function filmState(part) {
  const s = state.film[part.id] || {};
  return { youtube: !!s.youtube, vk: !!s.vk, instagram: !!s.instagram, telegram: !!s.telegram };
}
function setFilmState(id, patch) {
  const cur = Object.assign({}, state.film[id] || {});
  Object.assign(cur, patch); state.film[id] = cur; saveState();
}
function filmDoneCount(part) { const s = filmState(part); return FILM_PLATFORMS.reduce((a, p) => a + (s[p.id] ? 1 : 0), 0); }
function filmTotalDone() { return data.filmParts.reduce((a, p) => a + filmDoneCount(p), 0); }
function getNotes() {
  if (!Array.isArray(state.notes)) return data.notes.map(n => Object.assign({}, n, { tags: (n.tags || []).slice() }));
  return state.notes;
}
function ensureNotes() {
  if (!Array.isArray(state.notes)) state.notes = data.notes.map(n => Object.assign({}, n, { tags: (n.tags || []).slice() }));
  return state.notes;
}
function getChecklists() {
  const out = data.checklists.map(c => {
    const extra = (state.extraItems && state.extraItems[c.id]) || [];
    return Object.assign({}, c, { items: c.items.concat(extra), custom: false });
  });
  const custom = (state.customLists || []).map(l => ({ id: l.id, title: l.title, description: l.description || 'Пользовательский чек-лист', icon: 'check', items: l.items || [], custom: true }));
  return out.concat(custom);
}
function checklistProgress(list) {
  const done = list.items.filter(i => isChecked(i)).length;
  return { done, total: list.items.length, pct: list.items.length ? Math.round(done / list.items.length * 100) : 0 };
}
function noteSelectedId() {
  const notes = getNotes();
  if (!notes.length) return null;
  if (ui.notes.selectedId && notes.some(n => n.id === ui.notes.selectedId)) return ui.notes.selectedId;
  state.notes = notes; // ensure stable list
  return notes[0].id;
}
function prState(item) {
  const s = state.pr[item.id] || {};
  return { status: s.status || item.status || 'not_sent', reply: s.reply || '' };
}
function setPrState(id, patch) {
  const cur = Object.assign({}, state.pr[id] || {});
  Object.assign(cur, patch); state.pr[id] = cur; saveState();
}

/* ---------- navigation / chrome ---------- */
function navBadge(id) {
  if (id === 'publications') return String(data.calendar.length);
  if (id === 'channels') return String(data.channels.length + data.prDirectory.length);
  if (id === 'docs') return String(data.docs.length);
  return '';
}
function renderNav() {
  const itemHtml = (it) => {
    const badge = navBadge(it.id);
    return '<button class="nav-item' + (currentView === it.id ? ' active' : '') + '" type="button" data-nav="' + it.id + '">' + ic(it.icon) + '<span>' + esc(it.label) + '</span>' + (badge ? '<span class="nav-badge">' + badge + '</span>' : '') + '</button>';
  };
  $('#nav-main').innerHTML = NAV_MAIN.map(itemHtml).join('');
  $('#nav-resources').innerHTML = NAV_RES.map(itemHtml).join('');
}
function updateNavActive() {
  $$('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.nav === currentView));
}
function renderChrome() {
  renderNav();
  $('#search-ic').innerHTML = ic('search');
  $('#quick-plus').innerHTML = ic('plus');
  $('#menu-btn').innerHTML = ic('menu');
  $('#sidebar-close').innerHTML = ic('x');
  $('#vault-icon').innerHTML = ic('shield');
  $('#settings-ic').innerHTML = ic('settings');
  $('#lock-ic').innerHTML = ic('lock');
  const mob = $$('.mobile-lock'); mob.forEach(el => el.innerHTML = ic('lock'));
  $('#vault-updated').textContent = formatShortUpdated(data.meta.updatedAt);
  $('#foot-updated').textContent = formatUpdated(data.meta.updatedAt);
  applyTheme(state.theme);
}
function navigate(view) {
  if (!VIEW_META[view]) view = 'overview';
  if (location.hash === '#/' + view) { currentView = view; renderView(); updateNavActive(); window.scrollTo(0, 0); }
  else location.hash = '#/' + view;
  $('#app').classList.remove('sidebar-open');
}
function handleHash() {
  if (!data) return;
  const v = location.hash.replace(/^#\//, '').split('?')[0] || 'overview';
  currentView = VIEW_META[v] ? v : 'overview';
  closeSearchInternal();
  closeModalInternal();
  renderView();
  updateNavActive();
  window.scrollTo(0, 0);
}
function rerender(keepScroll) {
  if (!data) return;
  const y = window.scrollY;
  renderView();
  if (keepScroll) requestAnimationFrame(() => window.scrollTo(0, y));
}
function renderView() {
  if (!data) return;
  const meta = VIEW_META[currentView] || VIEW_META.overview;
  $('#page-title').textContent = meta.title;
  $('#page-eyebrow').textContent = meta.eyebrow;
  document.title = meta.title + ' · ZGames Workdesk';
  let html = '';
  if (currentView === 'overview') html = viewOverview();
  else if (currentView === 'publications') html = viewPublications();
  else if (currentView === 'checklists') html = viewChecklists();
  else if (currentView === 'notes') html = viewNotes();
  else if (currentView === 'media') html = viewMedia();
  else if (currentView === 'channels') html = viewChannels();
  else if (currentView === 'docs') html = viewDocs();
  else html = viewSettings();
  $('#view').innerHTML = html;
  updateNavActive();
  if (currentView === 'notes') wireNotesView();
}
function toggleTheme() {
  applyTheme(state.theme === 'light' ? 'dark' : 'light');
  state.theme = document.documentElement.getAttribute('data-theme');
  saveState();
  rerender(true);
}


/* ---------- overview ---------- */
function typeInfo(type) {
  const t = String(type || '');
  if (/Reel/i.test(t)) return { label: 'Reel', cls: 'reel' };
  if (/Stories/i.test(t)) return { label: 'Stories', cls: 'story' };
  if (/разработ/i.test(t)) return { label: 'Разработка', cls: 'dev' };
  return { label: 'Пост', cls: 'post' };
}
function nextReminders() { return data.reminders.slice().sort((a, b) => new Date(a.date) - new Date(b.date)); }
function upcomingItems(n) {
  const tk = todayKey();
  const all = data.calendar.slice().sort((a, b) => (a.date + ' ' + a.timeMsk).localeCompare(b.date + ' ' + b.timeMsk));
  const future = all.filter(x => x.date >= tk);
  return (future.length ? future : all).slice(0, n);
}
function calCounts() {
  let published = 0, ready = 0, todo = 0;
  data.calendar.forEach(item => {
    const s = calState(item).stage;
    if (s === 'published') published++; else if (s === 'ready') ready++; else if (s !== 'skipped') todo++;
  });
  return { published, ready, todo, total: data.calendar.length };
}
function kpiCard(k) {
  const iconMap = { rustore: 'store', instagram: 'instagram', pr: 'globe', release: 'rocket' };
  return `<button class="kpi ${esc(k.accent)}" type="button" data-nav="${esc(k.view)}"><div class="kpi-top"><span class="kpi-label">${esc(k.label)}</span><span class="kpi-ico">${ic(iconMap[k.id] || 'grid')}</span></div><div class="kpi-value"><span>${esc(k.value)}</span>${k.unit ? '<span class="kpi-unit">' + esc(k.unit) + '</span>' : ''}</div><div class="kpi-sub">${esc(k.sub)}</div><span class="kpi-arrow">${ic('arrowUpRight')}</span></button>`;
}
function focusCard(f, i) {
  return `<button class="focus-card ${esc(f.accent)}" type="button" data-focus="${esc(f.view)}" data-focus-action="${esc(f.action)}"><span class="focus-num">0${i + 1}</span><span class="focus-body"><span class="focus-title">${esc(f.title)}<span class="focus-tag">${esc(f.tag)}</span></span><span class="focus-desc">${esc(f.desc)}</span></span><span class="focus-arrow">${ic('right')}</span></button>`;
}
function overviewUpRow(item) {
  const d = formatCalDay(item.date); const st = STAGES[calState(item).stage] || STAGES.planned; const ti = typeInfo(item.type);
  const isToday = item.date === todayKey();
  return `<button class="up-row" type="button" data-calendar-id="${esc(item.id)}"><span class="up-date"><b>${d.day}</b><span>${d.month}</span></span><span class="up-body"><div class="up-title">${esc(item.title)}</div><div class="up-meta"><span class="type-badge ${ti.cls}">${esc(ti.label)}</span><span>${esc(item.timeMsk)} МСК</span><span class="dot-sep"></span><span class="pill pill-${st.tone}">${esc(st.label)}</span>${isToday ? '<span class="up-today">сегодня</span>' : ''}</div></span><span class="up-arrow">${ic('right')}</span></button>`;
}
function viewOverview() {
  const now = new Date();
  const rem = nextReminders()[0];
  const remDate = new Date(rem.date);
  const up = upcomingItems(6);
  const kpis = data.kpis.map(kpiCard).join('');
  const focus = data.focus.map(focusCard).join('');
  const upHtml = up.map(overviewUpRow).join('');
  const notes = getNotes().slice().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 3);
  const rel = data.checklists.find(c => c.id === 'release');
  const relProg = checklistProgress(rel);
  const filmDone = filmTotalDone(); const filmPct = Math.round(filmDone / 16 * 100);
  const quickIds = ['rustore', 'site', 'landing', 'instagram', 'vk'];
  const quick = quickIds.map(id => data.channels.find(c => c.id === id)).filter(Boolean).map(c => `<a class="quick-link" href="${attr(c.url)}" target="_blank" rel="noopener noreferrer"><span class="quick-ico" style="--qc:${esc(c.accent)}">${iconForChannel(c.id)}</span><span class="quick-body"><span class="quick-name">${esc(c.name)}</span><span class="quick-url">${esc(c.handle)}</span></span><span class="quick-arrow">${ic('arrowUpRight')}</span></a>`).join('');
  const recentNotes = notes.map(n => `<button class="recent-note" type="button" data-open-note="${esc(n.id)}"><span class="recent-note-dot"></span><span class="recent-note-body"><span class="recent-note-title">${esc(n.title)}</span><span class="recent-note-snip">${esc((n.body || '').replace(/\n/g, ' '))}</span></span></button>`).join('');
  return `
  <section class="hero">
    <div class="hero-copy">
      <div class="eyebrow">${greeting()} · ${formatLongDate(now)}</div>
      <h2>Всё важное —<br><span>на одном столе.</span></h2>
      <p>Публикации, дедлайны, чек-листы и материалы для продвижения Safe Zone Runner. Ничего не потеряется.</p>
      <div class="hero-actions">
        <button class="btn btn-primary" type="button" data-nav="publications">${ic('send')} Что публикуем</button>
        <button class="btn btn-ghost" type="button" data-action="new-note">${ic('plus')} Новая заметка</button>
        <button class="btn btn-ghost" type="button" data-nav="media">${ic('video')} Медиатека</button>
      </div>
    </div>
    <div class="hero-visual" style="background-image:url('assets/hero-sky.jpg')">
      <div class="hero-next">
        <span class="next-ico">${ic('calendar')}</span>
        <span class="next-body"><span class="next-kicker">Ближайшее напоминание</span><span class="next-title">${esc(rem.title)}</span><span class="next-time">${formatCalDate(rem.date.slice(0,10))} · ${rem.date.slice(11,16)} · ${reminderCountdown(rem.date)}</span></span>
      </div>
    </div>
  </section>
  <div class="kpi-grid">${kpis}</div>
  <div class="overview-grid">
    <div class="col-main">
      <section class="section section-tight">
        <div class="sec-head">
          <div><div class="eyebrow">ПРИОРИТЕТЫ</div><h2>Фокус на сегодня</h2></div>
          <span class="pill pill-orange">${data.focus.length} задачи</span>
        </div>
        <div class="focus-list">${focus}</div>
      </section>
      <section class="section section-tight">
        <div class="sec-head">
          <div><div class="eyebrow">КОНТЕНТ-ПЛАН</div><h2>Ближайшие публикации</h2></div>
          <button class="sec-link" type="button" data-nav="publications">Весь план ${ic('right')}</button>
        </div>
        <div class="upcoming-list">${upHtml}</div>
      </section>
    </div>
    <div class="col-side">
      <section class="side-panel reminder-card">
        <div class="panel-head"><span class="panel-title">${ic('calendar')} Напоминание</span><span class="pill pill-orange">${reminderCountdown(rem.date)}</span></div>
        <div class="reminder-date-row"><span class="reminder-day">${pad2(remDate.getDate())}</span><span class="reminder-month">${['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'][remDate.getMonth()]}</span><span class="reminder-time">${pad2(remDate.getHours())}:${pad2(remDate.getMinutes())}</span></div>
        <div class="reminder-title">${esc(rem.title)}</div>
        <div class="reminder-note">${esc(rem.note)}</div>
      </section>
      <section class="side-panel panel">
        <div class="panel-head"><span class="panel-title">${ic('link')} Быстрые ссылки</span><button class="sec-link" type="button" data-nav="channels">Все ${ic('right')}</button></div>
        <div class="quick-links">${quick}</div>
      </section>
      <section class="side-panel panel">
        <div class="panel-head"><span class="panel-title">${ic('note')} Заметки</span><button class="sec-link" type="button" data-action="new-note">${ic('plus')} Новая</button></div>
        <div class="recent-notes">${recentNotes || '<div class="empty-state">Заметок пока нет</div>'}</div>
      </section>
      <section class="side-panel panel release-mini">
        <div class="panel-head"><span class="panel-title">${ic('rocket')} Релиз 1.0.3</span><button class="sec-link" type="button" data-nav="checklists">Чек-лист ${ic('right')}</button></div>
        <div class="rel-top"><span class="rel-label">Готовность чек-листа</span><span class="rel-count">${relProg.done} / ${relProg.total}</span></div>
        <div class="progress"><div class="progress-bar" style="width:${relProg.pct}%"></div></div>
        <p>APK ждёт пароль keystore. После сборки — загрузка в RuStore и проверка метрик.</p>
      </section>
      <section class="side-panel panel release-mini">
        <div class="panel-head"><span class="panel-title">${ic('film')} Фильм «История одного забега»</span><button class="sec-link" type="button" data-nav="publications">Открыть ${ic('right')}</button></div>
        <div class="rel-top"><span class="rel-label">Отмечено площадок</span><span class="rel-count">${filmDone} / 16</span></div>
        <div class="progress"><div class="progress-bar green" style="width:${filmPct}%"></div></div>
        <p>4 части · вертикаль и горизонталь · готовы к публикации.</p>
      </section>
    </div>
  </div>`;
}

/* ---------- publications ---------- */
function filmCard(part) {
  const fs = filmState(part); const cnt = filmDoneCount(part);
  const poster = part.poster ? '<img src="' + part.poster + '" alt="Кадр из части ' + part.n + '">' : '';
  const plats = FILM_PLATFORMS.map(p => '<button class="plat-btn' + (fs[p.id] ? ' active' : '') + '" type="button" data-action="toggle-film" data-film-id="' + part.id + '" data-platform="' + p.id + '" title="Отметить публикацию: ' + p.label + '"><span class="check">' + (fs[p.id] ? ic('check') : '') + '</span>' + esc(p.label) + '</button>').join('');
  const pathRow = (label, value) => '<div class="path-row"><span class="path-label">' + label + '</span><span class="path-value" title="' + attr(value) + '">' + esc(value) + '</span><button class="copy-btn" type="button" data-copy="' + attr(value) + '" data-copy-msg="Путь скопирован — вставь в Проводник" title="Скопировать путь">' + ic('copy') + '</button></div>';
  return `<article class="film-card">
    <div class="film-poster">${poster}<span class="film-num">ЧАСТЬ ${part.n} / 4</span></div>
    <div class="film-info">
      <div class="film-kicker"><span class="pill pill-green">${ic('check')} Готово</span><span class="pill">${esc(part.duration)}</span></div>
      <h3 class="film-title">${esc(part.title)}</h3>
      <div class="film-platforms">${plats}</div>
      <div class="film-paths">${pathRow('Вертикаль', part.verticalPath)}${pathRow('Горизонт', part.horizontalPath)}</div>
      <div class="film-actions">
        <button class="btn btn-soft" type="button" data-action="open-film" data-film-id="${esc(part.id)}">${ic('file')} Подписи и файлы</button>
        <span class="film-count">${cnt}/4 площадок</span>
      </div>
    </div>
  </article>`;
}
function filteredCalendar() {
  const q = (ui.cal.search || '').trim().toLowerCase();
  return data.calendar.filter(item => {
    if (ui.cal.week !== 'all' && item.week !== ui.cal.week) return false;
    if (ui.cal.type !== 'all' && item.type !== ui.cal.type) return false;
    if (ui.cal.status !== 'all' && calState(item).stage !== ui.cal.status) return false;
    if (q) {
      const hay = [item.id, item.title, item.body, item.notes, item.source, item.cta, item.pillar, item.platforms.join(' ')].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
function calendarRow(item) {
  const d = formatCalDay(item.date); const st = STAGES[calState(item).stage] || STAGES.planned; const ti = typeInfo(item.type);
  const options = STAGE_ORDER.map(k => '<option value="' + k + '"' + (calState(item).stage === k ? ' selected' : '') + '>' + STAGES[k].label + '</option>').join('');
  return `<div class="cal-row" data-calendar-id="${esc(item.id)}" role="button" tabindex="0" aria-label="${attr(item.id + ': ' + item.title)}">
    <div class="cal-date"><b>${d.day}</b><span>${d.month}</span><em>${esc(item.timeMsk)}</em></div>
    <div class="cal-body">
      <div class="cal-top"><span class="type-badge ${ti.cls}">${esc(ti.label)}</span><span class="pill">${esc(item.week)}</span><span class="pill pill-cream">${esc(item.pillar)}</span></div>
      <div class="cal-title">${esc(item.title)}</div>
      <div class="cal-sub"><span>${esc(item.id)}</span><span class="dot"></span><span>${esc(item.platforms.slice(0, 3).join(' · '))}${item.platforms.length > 3 ? ' +' + (item.platforms.length - 3) : ''}</span>${calState(item).url ? '<span class="dot"></span><span class="pill pill-green">ссылка есть</span>' : ''}</div>
    </div>
    <div class="cal-actions">
      <select class="stage-select ${st.cls}" data-calendar-stage="${esc(item.id)}" aria-label="Статус публикации">${options}</select>
      <span class="cal-arrow">${ic('right')}</span>
    </div>
  </div>`;
}
function viewPublications() {
  const weeks = ['all'].concat(Array.from(new Set(data.calendar.map(x => x.week))).sort());
  const types = Array.from(new Set(data.calendar.map(x => x.type)));
  const weekCounts = (w) => w === 'all' ? data.calendar.length : data.calendar.filter(x => x.week === w).length;
  const weekTabs = weeks.map(w => '<button class="week-tab' + (ui.cal.week === w ? ' active' : '') + '" type="button" data-week="' + esc(w) + '">' + (w === 'all' ? 'Все' : esc(w)) + '<small>' + weekCounts(w) + '</small></button>').join('');
  const typeOpts = '<option value="all">Все типы</option>' + types.map(t => '<option value="' + attr(t) + '"' + (ui.cal.type === t ? ' selected' : '') + '>' + esc(typeInfo(t).label) + '</option>').join('');
  const stageOpts = '<option value="all">Все статусы</option>' + STAGE_ORDER.map(k => '<option value="' + k + '"' + (ui.cal.status === k ? ' selected' : '') + '>' + STAGES[k].label + '</option>').join('');
  const filtered = filteredCalendar();
  const counts = calCounts();
  const rows = filtered.length ? filtered.map(calendarRow).join('') : '<div class="empty-state"><strong>Ничего не нашлось</strong>Попробуй изменить фильтр или поисковый запрос.</div>';
  const filmDone = filmTotalDone(); const filmPct = Math.round(filmDone / 16 * 100);
  return `
  <section class="section">
    <div class="sec-head">
      <div><div class="eyebrow">ГЛАВНЫЙ КОНТЕНТ</div><h2>Фильм «История одного забега»</h2><p>4 части · вертикальные и горизонтальные нарезки · подписи и UTM из релиз-кита. Отмечай площадки по мере публикации.</p></div>
      <div class="sec-side"><span class="pill">${filmDone}/16 площадок</span><div class="progress" style="width:110px"><div class="progress-bar green" style="width:${filmPct}%"></div></div></div>
    </div>
    <div class="film-grid">${data.filmParts.map(filmCard).join('')}</div>
  </section>
  <section class="section" id="calendar">
    <div class="sec-head">
      <div><div class="eyebrow">30 ДНЕЙ · 22.12.2026 — 20.01.2027</div><h2>Контент-план</h2><p>44 публикации: Reels, посты, сторис и заметки о разработке. Клик по карточке открывает полный сценарий, подпись и заметки.</p></div>
      <div class="sec-side"><span class="pill pill-green">${counts.published} опубликовано</span><span class="pill">${counts.ready} готово</span></div>
    </div>
    <div class="cal-toolbar">
      <div class="week-tabs" role="tablist" aria-label="Недели">${weekTabs}</div>
      <select class="filter-select" id="cal-type" aria-label="Тип публикации">${typeOpts}</select>
      <select class="filter-select" id="cal-stage" aria-label="Статус">${stageOpts}</select>
      <label class="search-field">${ic('search')}<input id="cal-search" type="search" placeholder="Найти пост или сценарий…" value="${attr(ui.cal.search)}"></label>
    </div>
    <div class="cal-summary"><span>Показано <b>${filtered.length}</b> из <b>${data.calendar.length}</b></span><span class="dot-sep"></span><span>В плане: <b>${counts.todo}</b></span><span class="dot-sep"></span><span>Готово: <b>${counts.ready}</b></span><span class="dot-sep"></span><span>Опубликовано: <b>${counts.published}</b></span></div>
    <div class="cal-list">${rows}</div>
    <div class="cal-note"><b>Как это работает:</b> статус можно менять прямо в строке — он сохранится в этом браузере. В карточке публикации — сценарий, подпись, площадки, UTM и ссылка на опубликованный пост. Без отдельного «да» владельца ничего не публикуем.</div>
  </section>`;
}


/* ---------- checklists ---------- */
function viewChecklists() {
  const lists = getChecklists();
  if (!lists.some(l => l.id === ui.checklistId)) ui.checklistId = lists[0].id;
  const active = lists.find(l => l.id === ui.checklistId) || lists[0];
  const prog = checklistProgress(active);
  const nav = lists.map(l => {
    const p = checklistProgress(l);
    return `<button class="check-nav-item ${l.id === active.id ? 'active' : ''}" type="button" data-checklist-id="${esc(l.id)}"><span class="check-nav-ico">${ic(l.icon || 'check')}</span><span class="check-nav-body"><span class="check-nav-title">${esc(l.title)}</span><span class="check-nav-sub">${p.done} из ${p.total} выполнено</span><span class="check-nav-progress"><i style="width:${p.pct}%"></i></span></span></button>`;
  }).join('');
  const groups = [];
  const map = new Map();
  active.items.forEach(item => {
    const g = item.group || '';
    if (!map.has(g)) { map.set(g, []); groups.push(g); }
    map.get(g).push(item);
  });
  const groupsHtml = groups.map(g => {
    const its = map.get(g).map(item => {
      const done = isChecked(item);
      const removable = /^(extra:|custom:)/.test(item.id);
      return `<label class="check-item ${done ? 'done' : ''}"><input type="checkbox" data-check-id="${attr(item.id)}" ${done ? 'checked' : ''}><span class="check-box">${ic('check')}</span><span class="check-text">${esc(item.text)}${item.hint ? '<span class="check-hint">' + esc(item.hint) + '</span>' : ''}</span>${removable ? '<button class="check-remove" type="button" data-action="remove-check" data-checklist-id="' + attr(active.id) + '" data-item-id="' + attr(item.id) + '" title="Убрать пункт" aria-label="Убрать пункт">' + ic('x') + '</button>' : ''}</label>`;
    }).join('');
    return `<div class="check-group">${g ? '<div class="check-group-title">' + esc(g) + '</div>' : ''}<div class="check-items">${its}</div></div>`;
  }).join('');
  const allLists = lists.reduce((a, l) => { const p = checklistProgress(l); return { done: a.done + p.done, total: a.total + p.total }; }, { done: 0, total: 0 });
  return `
  <div class="page-lead">${allLists.done} из ${allLists.total} пунктов отмечено. Чек-листы сохраняются в этом браузере; можно добавлять свои пункты и списки.</div>
  <div class="check-layout">
    <aside class="check-nav" aria-label="Списки чек-листов">${nav}<button class="check-new" type="button" data-action="new-checklist">${ic('plus')} Новый чек-лист</button></aside>
    <section class="check-section">
      <div class="check-head">
        <span class="check-ico">${ic(active.icon || 'check')}</span>
        <div style="flex:1;min-width:0"><div class="check-title">${esc(active.title)}</div><div class="check-desc">${esc(active.description || '')}</div></div>
        <button class="btn btn-ghost btn-sm" type="button" data-action="reset-checklist" data-checklist-id="${attr(active.id)}" title="Сбросить отметки в этом списке">${ic('refresh')} Сбросить</button>
      </div>
      <div class="check-progress-row"><span class="check-count"><b>${prog.done}</b> / ${prog.total}</span><div class="progress"><div class="progress-bar ${prog.pct === 100 ? 'green' : ''}" style="width:${prog.pct}%"></div></div><span class="check-count">${prog.pct}%</span></div>
      ${active.items.length ? '<div class="check-groups">' + groupsHtml + '</div>' : '<div class="check-empty">В этом списке пока нет пунктов — добавь первый ниже.</div>'}
      <form class="check-add" data-form="add-check" data-checklist-id="${attr(active.id)}">
        <input id="check-add-input" type="text" placeholder="Добавить пункт в «${attr(active.title)}»…" autocomplete="off">
        <button class="btn btn-soft" type="submit">${ic('plus')} Добавить</button>
      </form>
    </section>
  </div>`;
}

/* ---------- notes ---------- */
function noteListInner() {
  const notes = getNotes();
  const q = (ui.notes.search || '').trim().toLowerCase();
  const sorted = notes.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.updatedAt) - new Date(a.updatedAt));
  const filtered = sorted.filter(n => !q || [n.title, n.body, (n.tags || []).join(' ')].join(' ').toLowerCase().includes(q));
  if (!filtered.length) return '<div class="note-item-empty">' + (notes.length ? 'По запросу ничего не найдено' : 'Заметок пока нет.<br>Создай первую — она появится здесь.') + '</div>';
  return filtered.map(n => {
    const tags = (n.tags || []).slice(0, 2).map(t => '<span class="note-item-tag">' + esc(t) + '</span>').join('');
    return `<button class="note-item ${noteSelectedId() === n.id ? 'active' : ''}" type="button" data-note-select="${attr(n.id)}"><div class="note-item-top"><span class="note-item-title">${esc(n.title || 'Без названия')}</span>${n.pinned ? '<span class="note-pin">' + ic('pin') + '</span>' : ''}</div><div class="note-item-snip">${esc((n.body || '').replace(/\s+/g, ' ').slice(0, 150) || 'Пустая заметка')}</div><div class="note-item-meta"><span>${noteDate(n.updatedAt)}</span>${tags}</div></button>`;
  }).join('');
}
function viewNotes() {
  const notes = getNotes();
  if (!notes.length) {
    return `<div class="panel note-empty"><div>${ic('note')}</div><strong>Пока ни одной заметки</strong><p>Здесь можно хранить идеи, черновики подписей, чек-листы и важные договорённости.</p><button class="btn btn-primary" type="button" data-action="new-note">${ic('plus')} Создать первую заметку</button></div>`;
  }
  let selId = ui.notes.selectedId;
  if (!selId || !notes.some(n => n.id === selId)) { selId = notes.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.updatedAt) - new Date(a.updatedAt))[0].id; ui.notes.selectedId = selId; }
  const note = notes.find(n => n.id === selId);
  const listHtml = noteListInner();
  const editor = note ? `
    <div class="note-editor-head">
      <input class="note-title-input" id="note-title" type="text" value="${attr(note.title)}" placeholder="Заголовок заметки" autocomplete="off">
      <div class="note-actions">
        <button class="icon-btn ${note.pinned ? 'active' : ''}" type="button" data-action="pin-note" data-note-id="${attr(note.id)}" title="${note.pinned ? 'Открепить' : 'Закрепить'}" aria-label="Закрепить заметку" style="${note.pinned ? 'color:var(--accent-2)' : ''}">${ic('pin')}</button>
        <button class="icon-btn" type="button" data-action="copy-note" data-note-id="${attr(note.id)}" title="Скопировать заметку" aria-label="Скопировать заметку">${ic('copy')}</button>
        <button class="icon-btn danger" type="button" data-action="delete-note" data-note-id="${attr(note.id)}" title="Удалить заметку" aria-label="Удалить заметку">${ic('trash')}</button>
      </div>
    </div>
    <div class="note-tags-row"><span class="tag-ico">${ic('tag')}</span><input class="note-tags-input" id="note-tags" type="text" value="${attr((note.tags || []).join(', '))}" placeholder="теги через запятую…" autocomplete="off"></div>
    <textarea class="note-body" id="note-body" placeholder="Пиши здесь… Заметка сохраняется автоматически.">${esc(note.body || '')}</textarea>
    <div class="note-foot"><span class="saved" id="note-save-status">${ic('check')} Сохранено в этом браузере</span><span>${note.pinned ? 'Закреплена · ' : ''}изменена ${noteDate(note.updatedAt)}</span></div>` : '';
  return `
  <div class="notes-layout">
    <aside class="notes-side">
      <div class="notes-tools">
        <label class="notes-search">${ic('search')}<input id="notes-search" type="search" placeholder="Поиск по заметкам…" value="${attr(ui.notes.search)}"></label>
        <button class="btn btn-soft" type="button" data-action="new-note" title="Новая заметка" aria-label="Новая заметка">${ic('plus')}</button>
      </div>
      <div class="note-list" id="note-list">${listHtml}</div>
    </aside>
    <section class="note-editor" id="note-editor">${editor}</section>
  </div>`;
}
function wireNotesView() {
  if (ui.notes.justCreated) {
    ui.notes.justCreated = false;
    setTimeout(() => { const t = $('#note-title'); if (t) { t.focus(); t.select(); } }, 50);
  }
}
function noteFieldSave() {
  const notes = ensureNotes();
  const id = ui.notes.selectedId;
  const note = notes.find(n => n.id === id); if (!note) return;
  const titleEl = $('#note-title'); const bodyEl = $('#note-body'); const tagsEl = $('#note-tags');
  if (titleEl) note.title = titleEl.value;
  if (bodyEl) note.body = bodyEl.value;
  if (tagsEl) note.tags = tagsEl.value.split(',').map(s => s.trim()).filter(Boolean);
  note.updatedAt = new Date().toISOString();
  state.notes = notes; saveState();
  const listEl = $('#note-list'); if (listEl) listEl.innerHTML = noteListInner();
  const st = $('#note-save-status'); if (st) st.innerHTML = ic('check') + ' Сохранено в этом браузере';
}
function createNote() {
  const notes = ensureNotes();
  const now = new Date().toISOString();
  const n = { id: 'note-' + Date.now(), title: 'Новая заметка', body: '', tags: [], pinned: false, createdAt: now, updatedAt: now };
  notes.unshift(n); state.notes = notes; saveState();
  ui.notes.selectedId = n.id; ui.notes.justCreated = true; ui.notes.search = '';
  if (currentView === 'notes') { rerender(true); } else navigate('notes');
  if (currentView === 'notes') wireNotesView();
}
function deleteSelectedNote(id) {
  const notes = ensureNotes();
  const note = notes.find(n => n.id === id); if (!note) return;
  if (!window.confirm('Удалить заметку «' + (note.title || 'Без названия') + '»? Это действие нельзя отменить.')) return;
  state.notes = notes.filter(n => n.id !== id); saveState();
  ui.notes.selectedId = state.notes.length ? state.notes[0].id : null;
  renderView();
  toast('Заметка удалена');
}
function togglePinNote(id) {
  const notes = ensureNotes(); const n = notes.find(x => x.id === id); if (!n) return;
  n.pinned = !n.pinned; n.updatedAt = new Date().toISOString(); state.notes = notes; saveState();
  rerender(true);
  toast(n.pinned ? 'Заметка закреплена' : 'Заметка откреплена');
}

/* ---------- media ---------- */
function mediaGroupHtml(g, q) {
  const groupMatch = !q || (g.title + ' ' + g.note + ' ' + (g.eyebrow || '')).toLowerCase().includes(q);
  const items = (g.items || []).filter(it => groupMatch || [it.label, it.path, it.meta, it.note, it.badge].join(' ').toLowerCase().includes(q));
  if (q && !groupMatch && !items.length) return '';
  const previews = (g.previews || (g.preview ? [{ label: 'Превью', src: g.preview }] : [])).filter(p => p.src);
  const links = (g.links || []).filter(l => l.url).map(l => '<a class="media-link" href="' + attr(l.url) + '" target="_blank" rel="noopener noreferrer">' + ic('external') + esc(l.label) + '</a>').join('');
  const itemsHtml = items.map(it => `<div class="media-item"><span class="media-badge">${esc(it.badge || 'Файл')}</span><div class="media-item-main"><div class="media-item-title">${esc(it.label)}${it.meta ? '<span class="file-meta">' + esc(it.meta) + '</span>' : ''}${it.exists === false ? '<span class="media-missing">файл не найден</span>' : ''}</div>${it.note ? '<div class="media-item-note">' + esc(it.note) + '</div>' : ''}<div class="media-path-row"><span class="media-path" title="${attr(it.path)}">${esc(it.path)}</span><button class="media-copy" type="button" data-copy="${attr(it.path)}" data-copy-msg="Путь скопирован — вставь в Проводник">${ic('copy')} Копировать путь</button></div></div></div>`).join('');
  return `<article class="media-group">
    <div class="media-group-head">
      <div><div class="eyebrow">${esc(g.eyebrow || 'МЕДИА')}</div><h3 class="media-group-title">${esc(g.title)}</h3><p class="media-group-note">${esc(g.note || '')}</p></div>
      ${links ? '<div class="media-links">' + links + '</div>' : ''}
    </div>
    ${previews.length ? '<div class="media-previews">' + previews.map(p => '<div class="media-preview-tile">' + (p.src ? '<img src="' + p.src + '" alt="">' : '') + '<span>' + esc(p.label || '') + '</span></div>').join('') + '</div>' : ''}
    <div class="media-items">${itemsHtml || '<div class="empty-state">Файлы не найдены</div>'}</div>
  </article>`;
}
function viewMedia() {
  const q = (ui.media.search || '').trim().toLowerCase();
  const filmMatch = p => !q || [p.title, p.verticalPath, p.horizontalPath, p.shortCaption].join(' ').toLowerCase().includes(q);
  const films = data.filmParts.filter(filmMatch);
  const filmHtml = films.map(p => `<article class="media-film-card">
    ${p.poster ? '<img class="media-film-poster" src="' + p.poster + '" alt="Часть ' + p.n + '">' : '<div class="media-film-poster"></div>'}
    <div class="media-film-info">
      <div class="media-film-kicker">Часть ${p.n} / 4</div>
      <h4>${esc(p.title)}</h4>
      <div class="meta">${esc(p.duration)} · 1080×1920 / 1920×1080</div>
      <div class="path-row"><span class="path-label">Верт.</span><span class="path-value" title="${attr(p.verticalPath)}">${esc(p.verticalPath)}</span><button class="copy-btn" type="button" data-copy="${attr(p.verticalPath)}" data-copy-msg="Путь скопирован — вставь в Проводник" title="Скопировать вертикальный путь">${ic('copy')}</button></div>
      <div class="path-row"><span class="path-label">Гориз.</span><span class="path-value" title="${attr(p.horizontalPath)}">${esc(p.horizontalPath)}</span><button class="copy-btn" type="button" data-copy="${attr(p.horizontalPath)}" data-copy-msg="Путь скопирован — вставь в Проводник" title="Скопировать горизонтальный путь">${ic('copy')}</button></div>
    </div>
  </article>`).join('');
  const groupsHtml = data.media.groups.map(g => mediaGroupHtml(g, q)).filter(Boolean).join('');
  const basePath = 'D:\\IT\\ZGames\\Safe Zone Runner\\18.12.2026';
  return `
  <div class="media-section-head">
    <div><div class="eyebrow">ВИДЕО И ФАЙЛЫ</div><h2>Всё готово к публикации</h2><p>Точные пути к роликам, обложкам, постам и сторис. Копируй путь и вставляй в Проводник (Ctrl+L) или в окно загрузки.</p></div>
    <label class="search-field" style="flex:none;width:280px">${ic('search')}<input id="media-search" type="search" placeholder="Найти файл или папку…" value="${attr(ui.media.search)}"></label>
  </div>
  <div class="media-tip">${ic('info')}<span>Нарезки фильма лежат в <code>${esc(basePath)}</code><button class="copy-btn" type="button" data-copy="${attr(basePath)}" data-copy-msg="Папка скопирована" title="Скопировать базовую папку">${ic('copy')}</button> · для публикации бери файлы из «Нарезки», а не тяжёлые оригиналы.</span></div>
  ${films.length || groupsHtml ? '' : '<div class="empty-state"><strong>Ничего не нашлось</strong>Попробуй другое слово.</div>'}
  ${films.length ? '<div class="eyebrow" style="margin-bottom:9px">ФИЛЬМ «ИСТОРИЯ ОДНОГО ЗАБЕГА» · 4 ЧАСТИ</div><div class="media-film-grid">' + filmHtml + '</div>' : ''}
  <div class="eyebrow" style="margin:24px 0 10px">ГОТОВЫЕ ПАКЕТЫ И ИСХОДНИКИ</div>
  ${groupsHtml}`;
}


/* ---------- channels & PR ---------- */
function channelCard(c) {
  const extra = c.extraUrl ? '<button class="btn btn-ghost btn-xs" type="button" data-copy="' + attr(c.extraUrl) + '" data-copy-msg="Ссылка для шапки скопирована">' + ic('copy') + ' ' + esc(c.extraLabel || 'Доп. ссылка') + '</button>' : '';
  return `<article class="channel-card" style="--cc:${esc(c.accent)}">
    <div class="channel-top"><span class="channel-ico">${iconForChannel(c.id)}</span><div><div class="channel-name">${esc(c.name)}</div><div class="channel-handle">${esc(c.handle)}</div></div></div>
    <div class="channel-metric">${esc(c.metric)}</div>
    <div class="channel-sub">${esc(c.sub)}</div>
    <div class="channel-note">${esc(c.note)}</div>
    <div class="channel-actions">
      <a class="btn btn-ghost btn-xs" href="${attr(c.url)}" target="_blank" rel="noopener noreferrer">${ic('external')} Открыть</a>
      <button class="copy-btn" type="button" data-copy="${attr(c.url)}" data-copy-msg="Ссылка на канал скопирована" title="Скопировать ссылку" aria-label="Скопировать ссылку">${ic('copy')}</button>
      ${extra}
    </div>
  </article>`;
}
function viewChannels() {
  const channelsHtml = data.channels.map(channelCard).join('');
  const pubHtml = data.published.map(p => `<div class="published-row"><span class="pub-status ${p.status === 'warn' ? 'warn' : ''}" title="${p.status === 'warn' ? 'Есть замечание' : 'Опубликовано'}"></span><span class="pub-platform ${esc(p.platform.toLowerCase())}">${esc(p.platform)}</span><div class="pub-main"><div class="pub-title">${esc(p.title)}</div><div class="pub-note">${esc(p.note)}</div><div class="pub-actions"><a class="pub-link" href="${attr(p.url)}" target="_blank" rel="noopener noreferrer">Открыть ${ic('external')}</a><button class="copy-btn" type="button" data-copy="${attr(p.url)}" data-copy-msg="Ссылка скопирована" title="Скопировать ссылку">${ic('copy')}</button></div></div></div>`).join('');
  const pr = data.prWave.map(item => Object.assign({}, item, { current: prState(item) }));
  const sentCount = pr.filter(p => ['awaiting', 'replied', 'declined'].includes(p.current.status)).length;
  const repliedCount = pr.filter(p => p.current.status === 'replied').length;
  const prHtml = pr.map(p => {
    const st = PR_STATUSES[p.current.status] || PR_STATUSES.not_sent;
    const opts = Object.keys(PR_STATUSES).map(k => '<option value="' + k + '"' + (p.current.status === k ? ' selected' : '') + '>' + PR_STATUSES[k].label + '</option>').join('');
    const contactHtml = /^https?:/.test(p.contact) ? '<a href="' + attr(p.contact) + '" target="_blank" rel="noopener noreferrer">' + esc(p.contact) + '</a>' : (p.contact.indexOf('@') > 0 ? '<a href="mailto:' + attr(p.contact) + '">' + esc(p.contact) + '</a>' : esc(p.contact || ''));
    return `<article class="pr-card">
      <div class="pr-head"><span class="pr-id">${esc(p.id)}</span><span class="pr-name">${esc(p.name)}</span><span class="pr-target">${esc(p.target)}</span></div>
      <div class="pr-meta"><span>${ic('send')} ${esc(p.channel)}</span><span class="dot-sep"></span><span>${contactHtml}</span>${p.sentAt ? '<span class="dot-sep"></span><span>отправлено ' + esc(p.sentAt) + '</span>' : ''}</div>
      <div class="pr-note">${esc(p.note)}</div>
      <div class="pr-controls">
        <select class="pr-status-select ${st.cls}" data-pr-id="${attr(p.id)}" data-pr-status aria-label="Статус PR-касания">${opts}</select>
        <input class="pr-reply" type="text" data-pr-reply="${attr(p.id)}" value="${attr(p.current.reply)}" placeholder="Ответ / заметка после follow-up…">
        ${/^https?:/.test(p.contact) ? '<a class="copy-btn" href="' + attr(p.contact) + '" target="_blank" rel="noopener noreferrer" title="Открыть контакт">' + ic('external') + '</a>' : ''}
      </div>
    </article>`;
  }).join('');
  const articles = data.prArticles.map(a => { const stLabel = a.status === 'not_published' ? 'Не опубликовано' : 'Черновик / статусы'; const stClass = a.status === 'not_published' ? 'pill-yellow' : 'pill-blue'; return `<div class="pr-article"><span class="doc-ico">${ic('file')}</span><div style="flex:1;min-width:0"><div class="pr-article-title">${esc(a.title)}</div><div class="pr-article-note">${esc(a.note)}</div><div class="dir-actions"><span class="pill ${stClass}">${stLabel}</span><button class="btn btn-ghost btn-xs" type="button" data-copy="${attr(a.path)}" data-copy-msg="Путь к файлу скопирован">${ic('copy')} Путь</button><button class="btn btn-ghost btn-xs" type="button" data-open-doc-path="${attr(a.path)}">${ic('external')} GitHub</button></div></div></div>`; }).join('');
  const dtypes = Array.from(new Set(data.prDirectory.map(d => d.type).filter(Boolean)));
  const typeOpts = '<option value="all">Все типы</option>' + dtypes.map(t => '<option value="' + attr(t) + '"' + (ui.channels.type === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  const prioOpts = '<option value="all">Любой приоритет</option>' + ['A', 'B', 'C', 'D'].map(p => '<option value="' + p + '"' + (ui.channels.priority === p ? ' selected' : '') + '>Приоритет ' + p + '</option>').join('');
  const dq = (ui.channels.search || '').trim().toLowerCase();
  const dir = data.prDirectory.filter(d => {
    if (ui.channels.type !== 'all' && d.type !== ui.channels.type) return false;
    if (ui.channels.priority !== 'all' && d.priority !== ui.channels.priority) return false;
    if (dq && ![d.id, d.name, d.type, d.audience, d.note, d.contact].join(' ').toLowerCase().includes(dq)) return false;
    return true;
  });
  const dirHtml = dir.map(d => `<article class="dir-card">
    <span class="priority prio-${esc((d.priority || 'C').slice(0, 1))}">${esc((d.priority || 'C').slice(0, 1))}</span>
    <div class="dir-body">
      <div class="dir-top"><span class="dir-name">${esc(d.id)} · ${esc(d.name)}</span><span class="dir-type">${esc(d.type || '')}</span></div>
      <div class="dir-aud">${esc(d.audience || '')}${d.free ? ' · ' + esc(d.free) : ''}</div>
      ${d.note ? '<div class="dir-note">' + esc(d.note) + '</div>' : ''}
      ${d.contact ? '<div class="dir-aud">Контакт: ' + esc(d.contact) + '</div>' : ''}
      <div class="dir-actions"><a class="btn btn-ghost btn-xs" href="${attr(d.url)}" target="_blank" rel="noopener noreferrer">${ic('external')} Открыть</a><button class="copy-btn" type="button" data-copy="${attr(d.url)}" data-copy-msg="Ссылка скопирована" title="Скопировать ссылку">${ic('copy')}</button></div>
    </div>
  </article>`).join('');
  return `
  <section class="section">
    <div class="sec-head"><div><div class="eyebrow">ОФИЦИАЛЬНЫЕ КАНАЛЫ</div><h2>Где мы есть</h2><p>Ссылки, метрики и что проверить. Открываются в новой вкладке; иконка копирует ссылку.</p></div><div class="sec-side"><span class="pill">обновлено 22.12.2026</span></div></div>
    <div class="channel-grid">${channelsHtml}</div>
  </section>
  <section class="section">
    <div class="sec-head"><div><div class="eyebrow">ОПУБЛИКОВАНО</div><h2>Журнал публикаций</h2><p>9 ссылок на уже вышедшие материалы. Жёлтая точка — есть что улучшить (подпись/ссылка).</p></div><span class="pill pill-green">${data.published.length} ссылок</span></div>
    <div class="published-list">${pubHtml}</div>
  </section>
  <section class="section">
    <div class="sec-head"><div><div class="eyebrow">PR · ПЕРВАЯ ВОЛНА</div><h2>Касания и ответы</h2><p>Отправлено 22.12.2026. Follow-up — один раз, не раньше 29–31.12 и только если ответа нет.</p></div><span class="pill pill-teal">${sentCount} / 5 отправлено</span></div>
    <div class="pr-summary">${ic('info')}<span><b>${sentCount} из 5</b> касаний отправлены · <b>${repliedCount}</b> ${plural(repliedCount, 'ответ', 'ответа', 'ответов')}. M-01 (Pikabu) не отправлено: у новой учётки нет личных сообщений, комментарии не спамим. DTF/Pikabu-статьи не опубликованы — нужно решение владельца.</span></div>
    <div class="pr-layout">
      <div class="pr-wave">${prHtml}</div>
      <aside class="pr-side">
        <div class="panel" style="padding:12px">
          <div class="panel-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px"><span class="panel-title" style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--text-2)">Материалы и статусы</span><span class="pill pill-yellow">не опубликовано</span></div>
          <div style="display:flex;flex-direction:column;gap:7px">${articles}</div>
        </div>
        <div class="panel" style="padding:12px">
          <div class="eyebrow" style="margin-bottom:5px">ПРАВИЛО FOLLOW-UP</div>
          <div style="font-size:11px;line-height:1.55;color:var(--muted)">Один вежливый follow-up на контакт — <b style="color:var(--text-2)">29–31 декабря</b>, если ответа нет. Новых адресатов из списка ниже без отдельного решения не подключаем.</div>
        </div>
      </aside>
    </div>
  </section>
  <section class="section">
    <div class="sec-head"><div><div class="eyebrow">PR-КАТАЛОГ · 26 ПЛОЩАДОК</div><h2>Куда ещё можно</h2><p>Полный список из <code class="mono">05_PR/community_list.csv</code>. Приоритет A — первая очередь; остальные — после результата первой волны.</p></div><span class="pill">${data.prDirectory.length} площадок</span></div>
    <div class="dir-toolbar">
      <label class="search-field" style="max-width:300px">${ic('search')}<input id="pr-search" type="search" placeholder="Найти площадку…" value="${attr(ui.channels.search)}"></label>
      <select class="filter-select" id="pr-type">${typeOpts}</select>
      <select class="filter-select" id="pr-priority">${prioOpts}</select>
      <span class="dir-summary">Показано ${dir.length} из ${data.prDirectory.length}</span>
    </div>
    <div class="dir-grid">${dirHtml || '<div class="empty-state">Ничего не нашлось</div>'}</div>
  </section>`;
}

/* ---------- docs ---------- */
function viewDocs() {
  const q = (ui.docs.search || '').trim().toLowerCase();
  const folders = Array.from(new Set(data.docs.map(d => d.folder))).sort((a, b) => a.localeCompare(b, 'ru'));
  if (ui.docs.folder !== 'all' && !folders.includes(ui.docs.folder)) ui.docs.folder = 'all';
  const folderOpts = '<option value="all">Все папки</option>' + folders.map(f => '<option value="' + attr(f) + '"' + (ui.docs.folder === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('');
  const filtered = data.docs.filter(d => {
    if (ui.docs.folder !== 'all' && d.folder !== ui.docs.folder) return false;
    if (q && ![d.title, d.desc, d.path, d.folder].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const grouped = {};
  filtered.forEach(d => { (grouped[d.folder] = grouped[d.folder] || []).push(d); });
  const groupsHtml = Object.keys(grouped).sort((a, b) => a.localeCompare(b, 'ru')).map(f => {
    const rows = grouped[f].map(d => `<div class="doc-row">
      <span class="doc-ico">${ic(d.ext === 'csv' ? 'chart' : 'file')}</span>
      <div class="doc-main"><div class="doc-title">${esc(d.title)}${d.ext === 'csv' ? ' <span class="pill" style="margin-left:4px">CSV</span>' : ''}</div>${d.desc ? '<div class="doc-desc">' + esc(d.desc) + '</div>' : ''}<code class="doc-path" title="${attr(d.localPath)}">${esc(d.localPath)}</code></div>
      <div class="doc-actions"><a class="btn btn-ghost btn-sm" href="${attr(d.githubUrl)}" target="_blank" rel="noopener noreferrer" title="Открыть документ в приватном GitHub">${ic('external')}<span class="btn-label">GitHub</span></a><button class="btn btn-ghost btn-sm" type="button" data-copy="${attr(d.localPath)}" data-copy-msg="Путь к документу скопирован" title="Скопировать локальный путь">${ic('copy')}<span class="btn-label">Путь</span></button></div>
    </div>`).join('');
    return `<div class="docs-group"><div class="docs-folder"><span>${esc(f)}</span><b>${grouped[f].length}</b></div>${rows}</div>`;
  }).join('');
  const base = 'D:\\IT\\ZGames\\marketing\\ZGames\\Marketing\\SafeZoneRunner';
  return `
  <div class="page-lead">Все документы проекта в одном индексе: отчёты, стратегии, исследования и таблицы. «GitHub» открывает файл в приватном репозитории, «Путь» копирует локальный путь.</div>
  <div class="docs-toolbar">
    <label class="search-field" style="max-width:340px">${ic('search')}<input id="docs-search" type="search" placeholder="Поиск по названию, описанию, пути…" value="${attr(ui.docs.search)}"></label>
    <select class="filter-select" id="docs-folder">${folderOpts}</select>
    <span class="dir-summary" style="margin-left:0">${filtered.length} из ${data.docs.length}</span>
    <button class="btn btn-ghost btn-sm" type="button" data-copy="${attr(base)}" data-copy-msg="Папка репозитория скопирована">${ic('copy')} Корень репозитория</button>
  </div>
  ${groupsHtml || '<div class="empty-state"><strong>Ничего не нашлось</strong>Попробуй изменить запрос или папку.</div>'}`;
}

/* ---------- settings ---------- */
function localStats() {
  const lists = getChecklists();
  let marked = 0; lists.forEach(l => l.items.forEach(i => { if (isChecked(i)) marked++; }));
  return {
    checks: Object.keys(state.checks).length,
    calendar: Object.keys(state.calendar).length,
    film: Object.keys(state.film).length,
    pr: Object.keys(state.pr).length,
    notes: getNotes().length,
    customLists: (state.customLists || []).length,
    marked
  };
}
function viewSettings() {
  const st = localStats();
  const theme = document.documentElement.getAttribute('data-theme') || 'dark';
  return `
  <div class="page-lead">Доступ, оформление и резервная копия. Содержимое хранится в зашифрованном виде; изменения — только в этом браузере.</div>
  <div class="settings-grid">
    <section class="setting-card">
      <div class="setting-head"><span class="setting-ico">${ic('shield')}</span><span class="setting-title">Доступ и шифрование</span></div>
      <div class="setting-text">Vault расшифровывается только на устройстве. Пароль не отправляется на сервер и не хранится в репозитории.</div>
      <div class="setting-list">
        <div class="setting-line"><span>Шифрование</span><b>AES-256-GCM</b></div>
        <div class="setting-line"><span>Ключ</span><b>PBKDF2-SHA256 · 310 000 итераций</b></div>
        <div class="setting-line"><span>В публичном репозитории</span><b>только шифр + оболочка</b></div>
        <div class="setting-line"><span>Пароль</span><b>хранится у тебя</b></div>
      </div>
      <div class="secret-warning">${ic('alert')}<span>Если включено «Запомнить на этом устройстве», в localStorage браузера хранится только производный ключ, не пароль. «Заблокировать» удаляет его.</span></div>
      <div class="setting-actions"><button class="btn btn-danger" type="button" data-action="lock">${ic('lock')} Заблокировать</button></div>
    </section>
    <section class="setting-card">
      <div class="setting-head"><span class="setting-ico">${ic(theme === 'light' ? 'sun' : 'moon')}</span><span class="setting-title">Оформление</span></div>
      <div class="setting-text">Тёмная тема включена по умолчанию. Светлая — для дневной работы; выбор запоминается на устройстве.</div>
      <div class="theme-pills"><button class="theme-pill ${theme === 'dark' ? 'active' : ''}" type="button" data-action="set-theme" data-theme-value="dark">${ic('moon')} Тёмная</button><button class="theme-pill ${theme === 'light' ? 'active' : ''}" type="button" data-action="set-theme" data-theme-value="light">${ic('sun')} Светлая</button></div>
      <div class="setting-list" style="margin-top:14px">
        <div class="setting-line"><span>Версия рабочего стола</span><b>1.0 · 22.12.2026</b></div>
        <div class="setting-line"><span>Данные собраны</span><b>${formatUpdated(data.meta.updatedAt)}</b></div>
        <div class="setting-line"><span>Часовой пояс</span><b>Asia/Barnaul</b></div>
      </div>
    </section>
    <section class="setting-card wide">
      <div class="setting-head"><span class="setting-ico">${ic('download')}</span><span class="setting-title">Локальные изменения и резервная копия</span></div>
      <div class="setting-text">Отметки чек-листов, статусы публикаций, правки PR, заметки и отметки площадок сохраняются в этом браузере. Чтобы перенести их на другое устройство или не потерять при очистке браузера — скачай резервную копию.</div>
      <div class="setting-list">
        <div class="setting-line"><span>Заметок</span><b>${st.notes}</b></div>
        <div class="setting-line"><span>Отмечено пунктов чек-листов</span><b>${st.marked} / ${getChecklists().reduce((a, l) => a + l.items.length, 0)}</b></div>
        <div class="setting-line"><span>Изменено статусов публикаций</span><b>${st.calendar}</b></div>
        <div class="setting-line"><span>Отмечено площадок фильма</span><b>${Object.keys(state.film).filter(id => { const p = data.filmParts.find(x => x.id === id); return p && filmDoneCount(p) > 0; }).length} / 4 части</b></div>
        <div class="setting-line"><span>Изменено PR-касаний</span><b>${st.pr}</b></div>
      </div>
      <div class="setting-actions">
        <button class="btn btn-primary" type="button" data-action="export-backup">${ic('download')} Скачать резервную копию</button>
        <button class="btn btn-ghost" type="button" data-action="import-backup">${ic('upload')} Импортировать копию</button>
        <input id="import-file" type="file" accept="application/json,.json" hidden>
        <button class="btn btn-danger" type="button" data-action="reset-local">${ic('refresh')} Сбросить локальные изменения</button>
      </div>
    </section>
    <section class="setting-card wide">
      <div class="setting-head"><span class="setting-ico">${ic('file')}</span><span class="setting-title">О рабочем столе</span></div>
      <div class="setting-text">Приватный рабочий стол ZGames для публикаций, контента и продвижения Safe Zone Runner. Исходники и отчёты — в приватном репозитории <a href="${attr(data.meta.repo)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-2)">safe-zone-runner-marketing</a>; публичная страница содержит только зашифрованный vault и интерфейс.</div>
      <div class="setting-actions">
        <button class="btn btn-ghost" type="button" data-copy="${attr(data.meta.repo)}" data-copy-msg="Ссылка на приватный репозиторий скопирована">${ic('copy')} Репозиторий исходников</button>
        <button class="btn btn-ghost" type="button" data-copy="${attr(data.meta.publicUrl || 'https://zgamesru.github.io/marketing/')}" data-copy-msg="Ссылка на рабочий стол скопирована">${ic('link')} Ссылка на рабочий стол</button>
      </div>
    </section>
  </div>`;
}


/* ---------- modal / drawer ---------- */
let activeCalendarId = null;
let activeFilmId = null;
function updateBodyLock() {
  const locked = ($('#modal-root') && $('#modal-root').innerHTML.trim()) || ($('#search-root') && $('#search-root').innerHTML.trim());
  document.body.style.overflow = locked ? 'hidden' : '';
}
function closeModalInternal() {
  const root = $('#modal-root'); if (root) root.innerHTML = '';
  activeCalendarId = null; activeFilmId = null; updateBodyLock();
}
function openCalendarModal(id) {
  const item = data.calendar.find(x => x.id === id); if (!item) return;
  activeCalendarId = id;
  const cs = calState(item); const ti = typeInfo(item.type); const d = parseYmd(item.date);
  const stageOpts = STAGE_ORDER.map(k => '<option value="' + k + '"' + (cs.stage === k ? ' selected' : '') + '>' + STAGES[k].label + '</option>').join('');
  const doc = data.docs.find(x => x.path === item.contentDoc);
  const copyCaption = item.caption || item.body || '';
  const platforms = item.platforms.map(p => '<span class="pill pill-cream">' + esc(p) + '</span>').join('');
  const html = `<div class="drawer-backdrop" data-close-backdrop><aside class="drawer" role="dialog" aria-modal="true" aria-label="Публикация ${esc(item.id)}">
    <div class="drawer-head">
      <div class="modal-head-main">
        <div class="modal-eyebrow"><span class="type-badge ${ti.cls}" style="margin-right:5px">${esc(ti.label)}</span>${esc(item.id)} · ${esc(item.week)} · ${formatCalDate(item.date)} · ${esc(item.timeMsk)} МСК</div>
        <div class="modal-title">${esc(item.title)}</div>
        <div class="modal-sub">${esc(item.pillar)} · ${esc(item.format)}${item.durationSec ? ' · ' + esc(item.durationSec) + ' с' : ''}</div>
      </div>
      <button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button>
    </div>
    <div class="drawer-body">
      <div class="drawer-section">
        <div class="drawer-row">
          <div><label class="drawer-field-label" for="drawer-cal-stage">Статус</label><select class="drawer-select" id="drawer-cal-stage" data-drawer-cal-stage="${attr(item.id)}">${stageOpts}</select></div>
          <div><label class="drawer-field-label" for="drawer-cal-url">Ссылка на публикацию (если уже вышла)</label><input class="drawer-input" id="drawer-cal-url" type="url" placeholder="https://…" value="${attr(cs.url)}" data-cal-id="${attr(item.id)}" style="height:36px"></div>
        </div>
      </div>
      <div class="drawer-section">
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-label">Площадки</div><div class="detail-value" style="display:flex;gap:4px;flex-wrap:wrap">${platforms || '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Источник</div><div class="detail-value">${esc(item.source || '—')}</div></div>
          <div class="detail-item" style="grid-column:1/-1"><div class="detail-label">CTA</div><div class="detail-value">${esc(item.cta || '—')}</div></div>
        </div>
        <div style="margin-top:8px"><label class="drawer-field-label" for="drawer-cal-note">Моя заметка к публикации</label><textarea class="drawer-textarea" id="drawer-cal-note" data-cal-id="${attr(item.id)}" placeholder="Что учесть, что поправить, кто ответил…">${esc(cs.note)}</textarea></div>
      </div>
      ${item.caption && !item.id.startsWith('S') ? '<div class="drawer-section"><div class="drawer-section-title"><h4>Готовая подпись</h4><div class="caption-actions"><button class="btn btn-soft btn-xs" type="button" data-copy="' + attr(copyCaption) + '" data-copy-msg="Подпись скопирована">' + ic('copy') + ' Копировать подпись</button></div></div><div class="caption-card"><div class="caption-text">' + esc(copyCaption) + '</div></div></div>' : ''}
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>${item.id.startsWith('S') ? 'Текст и раскадровка' : 'Сценарий и детали'}</h4><div class="caption-actions"><button class="btn btn-ghost btn-xs" type="button" data-copy="${attr(item.body || '')}" data-copy-msg="Текст скопирован">${ic('copy')} Копировать всё</button>${doc ? '<a class="btn btn-ghost btn-xs" href="' + attr(doc.githubUrl) + '" target="_blank" rel="noopener noreferrer">' + ic('external') + ' Исходник</a>' : ''}</div></div>
        <div class="md-render">${item.body ? mdToHtml(item.body) : '<p class="muted">Текст не найден.</p>'}</div>
      </div>
      ${item.notes ? '<div class="drawer-section"><div class="detail-item"><div class="detail-label">Примечание из плана</div><div class="detail-value">' + esc(item.notes) + '</div></div></div>' : ''}
    </div>
    <div class="drawer-foot"><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button><button class="btn btn-primary btn-sm" type="button" data-action="close-modal">${ic('check')} Готово</button></div>
  </aside></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
}
function openFilmModal(id) {
  const part = data.filmParts.find(x => x.id === id); if (!part) return;
  activeFilmId = id;
  const fs = filmState(part);
  const captionCard = (label, text) => text ? `<div class="caption-card"><div class="caption-card-head"><strong>${label}</strong><div class="caption-actions"><button class="btn btn-soft btn-xs" type="button" data-copy="${attr(text)}" data-copy-msg="Текст скопирован">${ic('copy')} Копировать</button></div></div><div class="caption-text">${esc(text)}</div></div>` : '';
  const pathLine = (label, value) => `<div class="media-item" style="padding:8px 9px"><span class="media-badge">${label}</span><div class="media-item-main"><div class="media-path-row" style="margin-top:0"><span class="media-path" style="color:var(--text-2)">${esc(value)}</span><button class="media-copy" type="button" data-copy="${attr(value)}" data-copy-msg="Путь скопирован — вставь в Проводник">${ic('copy')} Копировать путь</button></div></div></div>`;
  const plats = FILM_PLATFORMS.map(p => '<span class="pill ' + (fs[p.id] ? 'pill-green' : 'pill') + '">' + (fs[p.id] ? ic('check') + ' ' : '') + p.label + '</span>').join('');
  const html = `<div class="drawer-backdrop" data-close-backdrop><aside class="drawer" role="dialog" aria-modal="true" aria-label="Материалы части ${part.n}">
    <div class="drawer-head">
      <div class="modal-head-main">
        <div class="modal-eyebrow">ФИЛЬМ «ИСТОРИЯ ОДНОГО ЗАБЕГА» · ЧАСТЬ ${part.n} / 4</div>
        <div class="modal-title">${esc(part.title)}</div>
        <div class="modal-sub">${esc(part.duration)} · 1080×1920 / 1920×1080 · <span class="pill pill-green">Готово</span></div>
      </div>
      <button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button>
    </div>
    <div class="drawer-body">
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>Отметки площадок</h4><span class="film-count">${filmDoneCount(part)}/4</span></div>
        <div class="film-platforms" style="margin-bottom:8px">${plats}</div>
        <div class="detail-value" style="font-size:10.5px;color:var(--muted)">Отмечай площадки в карточке фильма или здесь: ${part.n === 1 ? 'вертикаль — для Reels/Shorts/Клипов, горизонталь — для YouTube/VK Видео; для Telegram подойдёт любой формат.' : 'вертикаль — для Reels/Shorts/Клипов, горизонталь — для YouTube/VK Видео; для Telegram подойдёт любой формат.'}</div>
      </div>
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>Файлы</h4></div>
        ${pathLine('Вертикаль', part.verticalPath)}
        ${pathLine('Горизонталь', part.horizontalPath)}
      </div>
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>Короткая подпись</h4></div>
        ${captionCard('Короткая подпись · подходит для всех площадок', part.shortCaption)}
      </div>
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>Длинное описание</h4></div>
        ${captionCard('Длинное описание · UTM из релиз-кита', part.longCaption)}
        <div class="detail-value" style="font-size:10.5px;color:var(--muted);line-height:1.5">В длинном описании UTM-ссылка указана под YouTube. Для VK замени <code class="mono">utm_source=youtube</code> на <code class="mono">utm_source=vk</code>, для Telegram — на <code class="mono">utm_source=telegram</code>. В Instagram ссылка в шапке профиля.</div>
      </div>
      <div class="drawer-section">
        <div class="detail-item"><div class="detail-label">Важно</div><div class="detail-value">В описаниях фильма писать «анимационный фильм», а не «реальный геймплей». Реальный геймплей — отдельный ролик 33 секунды. Не обещать установки, обзоры и фичеринг; бюджет 0 ₽.</div></div>
      </div>
    </div>
    <div class="drawer-foot"><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button><button class="btn btn-primary btn-sm" type="button" data-action="close-modal">${ic('check')} Готово</button></div>
  </aside></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
}
function closeSearchInternal() {
  const root = $('#search-root'); if (root) root.innerHTML = '';
  ui.searchResults = []; ui.searchIndex = 0; ui.searchQuery = '';
  updateBodyLock();
}
function buildSearchIndex() {
  const items = [];
  data.calendar.forEach(x => items.push({ group: 'Контент-план', icon: 'send', title: x.id + ' · ' + x.title, sub: formatCalDate(x.date) + ' · ' + x.timeMsk + ' МСК · ' + x.type + ' · ' + (STAGES[calState(x).stage] || STAGES.planned).label, hay: [x.id, x.title, x.body, x.caption, x.notes, x.source, x.cta, x.pillar, x.platforms.join(' ')].join(' '), go: { view: 'publications', kind: 'calendar', id: x.id } }));
  getChecklists().forEach(l => l.items.forEach(it => items.push({ group: 'Чек-листы', icon: 'checks', title: it.text, sub: l.title + ' · ' + (isChecked(it) ? 'выполнено' : 'не выполнено'), hay: [it.text, l.title].join(' '), go: { view: 'checklists', kind: 'checklist', checklistId: l.id, itemId: it.id } })));
  getNotes().forEach(n => items.push({ group: 'Заметки', icon: 'note', title: n.title || 'Без названия', sub: (n.body || '').replace(/\s+/g, ' ').slice(0, 110), hay: [n.title, n.body, (n.tags || []).join(' ')].join(' '), go: { view: 'notes', kind: 'note', id: n.id } }));
  data.filmParts.forEach(p => items.push({ group: 'Фильм', icon: 'film', title: 'Часть ' + p.n + ' · ' + p.title, sub: p.duration + ' · подписи и файлы', hay: [p.title, p.shortCaption, p.longCaption, p.verticalPath, p.horizontalPath, 'часть ' + p.n].join(' '), go: { view: 'publications', kind: 'film', id: p.id } }));
  data.media.groups.forEach(g => g.items.forEach(it => items.push({ group: 'Медиатека', icon: 'video', title: it.label, sub: g.title + ' · ' + it.meta, hay: [it.label, it.note, it.meta, it.path, g.title].join(' '), go: { view: 'media', kind: 'media' } })));
  data.channels.forEach(c => items.push({ group: 'Каналы', icon: 'globe', title: c.name + ' · ' + c.handle, sub: c.metric + ' · ' + c.url, hay: [c.name, c.handle, c.note, c.url, c.metric].join(' '), go: { view: 'channels', kind: 'channel' } }));
  data.published.forEach(p => items.push({ group: 'Опубликовано', icon: 'external', title: p.title, sub: p.platform + ' · ' + p.url, hay: [p.platform, p.title, p.note, p.url].join(' '), go: { view: 'channels', kind: 'channel' } }));
  data.prWave.forEach(p => items.push({ group: 'PR · первая волна', icon: 'send', title: p.id + ' · ' + p.name, sub: p.channel + (p.sentAt ? ' · отправлено ' + p.sentAt : ''), hay: [p.id, p.name, p.target, p.channel, p.note, p.contact].join(' '), go: { view: 'channels', kind: 'channel' } }));
  data.prDirectory.forEach(d => items.push({ group: 'PR-каталог', icon: 'globe', title: d.id + ' · ' + d.name, sub: d.type + ' · приоритет ' + d.priority + ' · ' + d.url, hay: [d.id, d.name, d.type, d.audience, d.note, d.contact, d.url].join(' '), go: { view: 'channels', kind: 'channel' } }));
  data.docs.forEach(d => items.push({ group: 'Документы', icon: 'file', title: d.title, sub: d.path, hay: [d.title, d.desc, d.path, d.folder].join(' '), go: { view: 'docs', kind: 'doc', id: d.id, title: d.title } }));
  return items;
}
let searchIndexCache = null;
function searchAll(q) {
  if (!searchIndexCache) searchIndexCache = buildSearchIndex();
  if (!q) return [];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];
  for (const it of searchIndexCache) {
    const hay = it.hay.toLowerCase(); const title = it.title.toLowerCase();
    if (!words.every(w => hay.includes(w))) continue;
    let score = 0; if (title.startsWith(q.toLowerCase())) score += 8; else if (title.includes(q.toLowerCase())) score += 4; if (words.every(w => title.includes(w))) score += 2;
    scored.push({ it, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 50).map(x => x.it);
}
function searchResultsHtml(q) {
  if (!q) {
    ui.searchResults = []; ui.searchIndex = 0;
    const shortcuts = [['publications', 'send', 'Публикации и контент-план'], ['media', 'video', 'Медиатека и пути к файлам'], ['checklists', 'checks', 'Чек-листы'], ['channels', 'globe', 'Каналы, PR и журнал публикаций'], ['docs', 'file', 'Документы и отчёты'], ['notes', 'note', 'Заметки']];
    return '<div class="search-empty" style="padding-bottom:12px">Начни вводить название, ID (например, R01), тему или слово из заметки.<div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:14px">' + shortcuts.map(s => '<button class="btn btn-ghost btn-sm" type="button" data-search-shortcut="' + s[0] + '">' + ic(s[1]) + ' ' + esc(s[2]) + '</button>').join('') + '</div></div>';
  }
  const results = searchAll(q);
  ui.searchResults = results; ui.searchIndex = Math.min(ui.searchIndex || 0, Math.max(0, results.length - 1));
  if (!results.length) return '<div class="search-empty">Ничего не нашлось по «' + esc(q) + '».<br><span class="muted" style="font-size:11px">Попробуй другое слово или ID, например R01, T01, S01.</span></div>';
  let html = ''; let lastGroup = '';
  results.forEach((r, i) => {
    if (r.group !== lastGroup) { html += '<div class="search-group-label">' + esc(r.group) + '</div>'; lastGroup = r.group; }
    html += '<button class="search-result' + (i === ui.searchIndex ? ' active' : '') + '" type="button" data-search-index="' + i + '"><span class="search-result-ico">' + ic(r.icon) + '</span><span class="search-result-main"><span class="search-result-title">' + esc(r.title) + '</span><span class="search-result-sub">' + esc(r.sub) + '</span></span>' + ic('right') + '</button>';
  });
  return html;
}
function updateSearchHighlight() {
  $$('.search-result', $('#search-root')).forEach((el, i) => el.classList.toggle('active', i === ui.searchIndex));
  const active = $('.search-result.active', $('#search-root')); if (active) active.scrollIntoView({ block: 'nearest' });
}
function openSearch() {
  if (!data) return;
  closeModalInternal();
  const html = `<div class="search-overlay"><div class="search-box" role="dialog" aria-modal="true" aria-label="Глобальный поиск"><div class="search-input-wrap">${ic('search')}<input class="search-input" id="global-search" type="text" placeholder="Публикации, чек-листы, заметки, файлы, PR, документы…" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div><div class="search-results" id="search-results">${searchResultsHtml('')}</div><div class="search-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> выбрать</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> закрыть</span></div></div></div>`;
  $('#search-root').innerHTML = html; updateBodyLock();
  setTimeout(() => { const inp = $('#global-search'); if (inp) inp.focus(); }, 30);
}
function chooseSearchResult(index) {
  const r = ui.searchResults && ui.searchResults[index]; if (!r) return;
  const go = r.go; closeSearchInternal();
  if (go.kind === 'calendar') { navigateToThen('publications', () => openCalendarModal(go.id)); }
  else if (go.kind === 'film') { navigateToThen('publications', () => openFilmModal(go.id)); }
  else if (go.kind === 'checklist') { ui.checklistId = go.checklistId; navigateToThen('checklists', () => { setTimeout(() => { const els = $$('.check-item'); const el = els.find(x => { const inp = x.querySelector('input[data-check-id]'); return inp && inp.dataset.checkId === go.itemId; }); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.style.background = 'rgba(255,139,45,.12)'; setTimeout(() => { el.style.background = ''; }, 2200); } }, 80); }); }
  else if (go.kind === 'note') { ui.notes.selectedId = go.id; ui.notes.search = ''; ui.notes.justCreated = false; navigateToThen('notes', () => {}); }
  else if (go.kind === 'doc') { ui.docs.search = go.title; ui.docs.folder = 'all'; navigate('docs'); }
  else if (go.view === 'notes') { navigate('notes'); }
  else { navigate(go.view); }
}
function navigateToThen(view, fn) {
  if (currentView === view) { fn(); }
  else { location.hash = '#/' + view; setTimeout(fn, 80); }
}


/* ---------- actions / events ---------- */
function rerenderWithFocus(sel) {
  const y = window.scrollY;
  renderView();
  const el = $(sel);
  if (el) { el.focus(); try { const n = el.value.length; el.setSelectionRange(n, n); } catch (e) {} }
  requestAnimationFrame(() => window.scrollTo(0, y));
}
function addChecklistItem(listId, text) {
  const list = getChecklists().find(l => l.id === listId); if (!list) return;
  const now = Date.now();
  if (list.custom) {
    const cl = (state.customLists || []).find(l => l.id === listId); if (!cl) return;
    cl.items.push({ id: 'custom:' + now, text, done: false });
  } else {
    if (!state.extraItems) state.extraItems = {};
    if (!state.extraItems[listId]) state.extraItems[listId] = [];
    state.extraItems[listId].push({ id: 'extra:' + now, text, group: 'Добавлено вручную', done: false });
  }
  saveState(); searchIndexCache = null;
}
function removeChecklistItem(listId, itemId) {
  if (/^extra:/.test(itemId)) {
    if (state.extraItems && state.extraItems[listId]) state.extraItems[listId] = state.extraItems[listId].filter(x => x.id !== itemId);
  } else if (/^custom:/.test(itemId)) {
    const cl = (state.customLists || []).find(l => l.id === listId); if (cl) cl.items = cl.items.filter(x => x.id !== itemId);
  }
  delete state.checks[itemId]; saveState(); rerender(true); toast('Пункт убран');
}
function resetChecklist(listId) {
  const list = getChecklists().find(l => l.id === listId); if (!list) return;
  if (!window.confirm('Сбросить все отметки в чек-листе «' + list.title + '»?')) return;
  list.items.forEach(item => { state.checks[item.id] = false; });
  saveState(); rerender(true); toast('Отметки сброшены');
}
function exportBackup() {
  const payload = { app: 'zgames-workdesk', version: 1, exportedAt: new Date().toISOString(), overlay: state };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); const url = URL.createObjectURL(blob);
  a.href = url; a.download = 'zgames-workdesk-backup-' + todayKey() + '.json';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast('Резервная копия скачана');
}
async function importBackupFile(file) {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const imported = parsed.overlay || parsed.state || parsed;
    if (!imported || typeof imported !== 'object' || (!('checks' in imported) && !('notes' in imported) && !('calendar' in imported))) throw new Error('bad backup');
    if (!window.confirm('Заменить локальные изменения данными из резервной копии? Текущие отметки и заметки будут перезаписаны.')) return;
    state = Object.assign(blankState(), imported);
    if (!state.checks) state.checks = {}; if (!state.calendar) state.calendar = {}; if (!state.film) state.film = {}; if (!state.pr) state.pr = {}; if (!state.extraItems) state.extraItems = {}; if (!Array.isArray(state.customLists)) state.customLists = [];
    applyTheme(state.theme || 'dark'); saveState(); searchIndexCache = null; renderView();
    toast('Данные из копии загружены');
  } catch (e) { toast('Не получилось импортировать: файл повреждён или это не резервная копия', 'error'); }
}
function resetLocal() {
  if (!window.confirm('Сбросить ВСЕ локальные изменения: отметки, статусы, заметки, PR и фильм? Действие нельзя отменить.')) return;
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  state = blankState(); state.theme = document.documentElement.getAttribute('data-theme') || 'dark'; applyTheme(state.theme); saveState(); searchIndexCache = null; renderView(); toast('Локальные изменения сброшены');
}
function updateTheme(value) { applyTheme(value); saveState(); rerender(true); }

function openNewChecklistModal() {
  const html = '<div class="modal-backdrop"><div class="modal" style="max-width:460px" role="dialog" aria-modal="true" aria-label="Новый чек-лист"><div class="modal-head"><div class="modal-head-main"><div class="modal-eyebrow">НОВЫЙ СПИСОК</div><div class="modal-title">Новый чек-лист</div><div class="modal-sub">Например: «Монтаж Reels» или «Подготовка к релизу».</div></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">' + ic('x') + '</button></div><div class="modal-body"><form id="new-checklist-form"><label class="drawer-field-label" for="new-checklist-name">Название</label><input class="drawer-input" id="new-checklist-name" type="text" maxlength="80" placeholder="Название чек-листа" autocomplete="off"><div class="modal-actions"><button class="btn btn-primary" type="submit">' + ic('plus') + ' Создать чек-лист</button><button class="btn btn-ghost" type="button" data-action="close-modal">Отмена</button></div></form></div></div></div>';
  $('#modal-root').innerHTML = html; updateBodyLock();
  setTimeout(() => { const inp = $('#new-checklist-name'); if (inp) inp.focus(); }, 50);
}
function handleClick(e) {
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (t.classList.contains('search-overlay')) { closeSearchInternal(); return; }
  if (t.classList.contains('modal-backdrop') || t.classList.contains('drawer-backdrop')) { closeModalInternal(); return; }
  const shortcut = t.closest('[data-search-shortcut]');
  if (shortcut) { const v = shortcut.dataset.searchShortcut; closeSearchInternal(); navigate(v); return; }
  const searchRes = t.closest('[data-search-index]');
  if (searchRes) { chooseSearchResult(Number(searchRes.dataset.searchIndex)); return; }
  const nav = t.closest('[data-nav]');
  if (nav) { navigate(nav.dataset.nav); return; }
  const focus = t.closest('[data-focus]');
  if (focus) {
    const v = focus.dataset.focus; const a = focus.dataset.focusAction;
    if (v === 'checklists') ui.checklistId = a === 'weekly' || a === 'weekly_report' ? 'weekly_report' : 'release';
    navigate(v);
    if (v === 'channels') setTimeout(() => { const el = $('.pr-layout'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120);
    return;
  }
  const weekTab = t.closest('[data-week]');
  if (weekTab) { ui.cal.week = weekTab.dataset.week; rerender(true); return; }
  const upRow = t.closest('.up-row');
  if (upRow) { openCalendarModal(upRow.dataset.calendarId); return; }
  const calRow = t.closest('.cal-row');
  if (calRow) { if (!t.closest('select,button,a,input,textarea')) openCalendarModal(calRow.dataset.calendarId); return; }
  const noteSelect = t.closest('[data-note-select]');
  if (noteSelect) { ui.notes.selectedId = noteSelect.dataset.noteSelect; ui.notes.justCreated = false; renderView(); requestAnimationFrame(() => window.scrollTo(0, window.scrollY)); return; }
  const openNote = t.closest('[data-open-note]');
  if (openNote) { ui.notes.selectedId = openNote.dataset.openNote; ui.notes.search = ''; navigate('notes'); return; }
  const cp = t.closest('[data-copy]');
  if (cp) { e.preventDefault(); copyStyleButton(cp); copyText(cp.dataset.copy, cp.dataset.copyMsg || 'Скопировано'); return; }
  const actEl = t.closest('[data-action]');
  if (actEl) {
    const act = actEl.dataset.action;
    if (act === 'close-modal') { closeModalInternal(); return; }
    if (act === 'new-note') { createNote(); return; }
    if (act === 'open-film') { openFilmModal(actEl.dataset.filmId); return; }
    if (act === 'toggle-film') {
      const id = actEl.dataset.filmId, pf = actEl.dataset.platform; const part = data.filmParts.find(x => x.id === id); if (!part) return;
      const cur = filmState(part); const next = !cur[pf]; setFilmState(id, { [pf]: next });
      rerender(true);
      const labels = { youtube: 'YouTube', vk: 'VK', instagram: 'Instagram', telegram: 'Telegram' };
      if (next) toast('Отмечено: ' + labels[pf] + ' · часть ' + part.n); else toast('Снята отметка: ' + labels[pf] + ' · часть ' + part.n);
      return;
    }
    if (act === 'lock') { closeSearchInternal(); closeModalInternal(); lockApp(); return; }
    if (act === 'remove-check') { removeChecklistItem(actEl.dataset.checklistId, actEl.dataset.itemId); return; }
    if (act === 'reset-checklist') { resetChecklist(actEl.dataset.checklistId); return; }
    if (act === 'new-checklist') { openNewChecklistModal(); return; }
    if (act === 'pin-note') { togglePinNote(actEl.dataset.noteId); return; }
    if (act === 'copy-note') { const n = getNotes().find(x => x.id === actEl.dataset.noteId); if (n) copyText((n.title || '') + '\n\n' + (n.body || ''), 'Заметка скопирована'); return; }
    if (act === 'delete-note') { deleteSelectedNote(actEl.dataset.noteId); return; }
    if (act === 'export-backup') { exportBackup(); return; }
    if (act === 'import-backup') { const f = $('#import-file'); if (f) f.click(); return; }
    if (act === 'reset-local') { resetLocal(); return; }
    if (act === 'set-theme') { updateTheme(actEl.dataset.themeValue || 'dark'); return; }
    if (act === 'open-doc-path') {
      const doc = data.docs.find(d => d.path === actEl.dataset.openDocPath);
      if (doc) window.open(doc.githubUrl, '_blank', 'noopener,noreferrer');
      return;
    }
  }
}
function copyStyleButton(el) {
  el.style.color = 'var(--green)';
  setTimeout(() => { el.style.color = ''; }, 650);
}
function handleInput(e) {
  const t = e.target; if (!(t instanceof Element)) return;
  if (t.id === 'cal-search') { ui.cal.search = t.value; rerenderWithFocus('#cal-search'); return; }
  if (t.id === 'media-search') { ui.media.search = t.value; rerenderWithFocus('#media-search'); return; }
  if (t.id === 'pr-search') { ui.channels.search = t.value; rerenderWithFocus('#pr-search'); return; }
  if (t.id === 'docs-search') { ui.docs.search = t.value; rerenderWithFocus('#docs-search'); return; }
  if (t.id === 'notes-search') { ui.notes.search = t.value; const list = $('#note-list'); if (list) list.innerHTML = noteListInner(); return; }
  if (t.id === 'note-title' || t.id === 'note-tags' || t.id === 'note-body') { noteFieldSave(); return; }
  if (t.id === 'global-search') { ui.searchQuery = t.value; ui.searchIndex = 0; const res = $('#search-results'); if (res) res.innerHTML = searchResultsHtml(t.value.trim()); return; }
  if (t.id === 'drawer-cal-url') { setCalState(activeCalendarId || t.dataset.calId, { url: t.value }); return; }
  if (t.id === 'drawer-cal-note') { setCalState(activeCalendarId || t.dataset.calId, { note: t.value }); return; }
  if (t.dataset && t.dataset.prReply) { setPrState(t.dataset.prReply, { reply: t.value }); return; }
}
function handleChange(e) {
  const t = e.target; if (!(t instanceof Element)) return;
  if (t.matches('[data-check-id]')) { setChecked(t.dataset.checkId, t.checked); rerender(true); return; }
  if (t.matches('[data-calendar-stage]')) {
    const id = t.dataset.calendarStage; setCalState(id, { stage: t.value }); rerender(true);
    toast('Статус: ' + (STAGES[t.value] || STAGES.planned).label); return;
  }
  if (t.matches('[data-drawer-cal-stage]')) {
    const id = t.dataset.drawerCalStage; setCalState(id, { stage: t.value }); rerender(true);
    toast('Статус: ' + (STAGES[t.value] || STAGES.planned).label); return;
  }
  if (t.id === 'drawer-cal-url') { setCalState(activeCalendarId || t.dataset.calId, { url: t.value }); rerender(true); return; }
  if (t.matches('[data-pr-status]')) { setPrState(t.dataset.prId, { status: t.value }); rerender(true); toast('Статус касания обновлён'); return; }
  if (t.id === 'cal-type') { ui.cal.type = t.value; rerender(true); return; }
  if (t.id === 'cal-stage') { ui.cal.status = t.value; rerender(true); return; }
  if (t.id === 'pr-type') { ui.channels.type = t.value; rerender(true); return; }
  if (t.id === 'pr-priority') { ui.channels.priority = t.value; rerender(true); return; }
  if (t.id === 'docs-folder') { ui.docs.folder = t.value; rerender(true); return; }
  if (t.id === 'import-file') { const f = t.files && t.files[0]; if (f) importBackupFile(f); t.value = ''; return; }
}
async function handleSubmit(e) {
  const form = e.target;
  if (form.id === 'unlock-form') {
    e.preventDefault();
    const pwEl = $('#unlock-password'); const btn = $('#unlock-submit'); const errEl = $('#unlock-error'); const gate = $('#gate'); const rem = $('#unlock-remember');
    const password = pwEl.value;
    errEl.hidden = true; errEl.textContent = '';
    if (!password) { errEl.textContent = 'Введи пароль доступа.'; errEl.hidden = false; pwEl.focus(); return; }
    gate.classList.add('loading'); btn.disabled = true; pwEl.disabled = true;
    try {
      await unlockWithPassword(password, !!rem.checked);
      pwEl.value = ''; errEl.hidden = true;
    } catch (err) {
      const msg = String(err && err.message || '');
      errEl.textContent = /vault|fetch|Failed to fetch|NetworkError|load/i.test(msg) && !/operation-specific/i.test(msg) ? 'Не удалось загрузить данные. Проверь соединение и обнови страницу.' : 'Неверный пароль. Проверь раскладку и пароль — и попробуй ещё раз.';
      errEl.hidden = false;
    } finally {
      gate.classList.remove('loading'); btn.disabled = false; pwEl.disabled = false;
      if (!data) { pwEl.focus(); pwEl.select(); }
    }
    return;
  }
  if (form.id === 'new-checklist-form') {
    e.preventDefault();
    const inp = form.querySelector('#new-checklist-name'); const title = ((inp && inp.value) || '').trim();
    if (!title) { toast('Введи название чек-листа', 'error'); if (inp) inp.focus(); return; }
    const id = 'custom-' + Date.now(); if (!Array.isArray(state.customLists)) state.customLists = [];
    state.customLists.push({ id, title, description: 'Пользовательский чек-лист · добавляй пункты ниже', icon: 'check', items: [] });
    saveState(); searchIndexCache = null; closeModalInternal(); ui.checklistId = id; rerender(true); toast('Чек-лист «' + title + '» создан');
    return;
  }
  if (form.matches('form[data-form="add-check"]')) {
    e.preventDefault();
    const input = form.querySelector('input'); const val = (input.value || '').trim();
    if (!val) { toast('Введи текст пункта', 'error'); input.focus(); return; }
    addChecklistItem(form.dataset.checklistId, val); input.value = '';
    rerender(true);
    toast('Пункт добавлен');
    requestAnimationFrame(() => { const inp = $('#check-add-input'); if (inp) inp.focus(); });
    return;
  }
}
function handleKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'k' && data) { e.preventDefault(); openSearch(); return; }
  if (e.key === 'Escape') {
    if ($('#search-root') && $('#search-root').innerHTML.trim()) { closeSearchInternal(); return; }
    if ($('#modal-root') && $('#modal-root').innerHTML.trim()) { closeModalInternal(); return; }
    if ($('#app').classList.contains('sidebar-open')) { $('#app').classList.remove('sidebar-open'); return; }
    return;
  }
  if (e.target && e.target.id === 'global-search') {
    const results = ui.searchResults || [];
    if (e.key === 'ArrowDown') { e.preventDefault(); if (results.length) { ui.searchIndex = Math.min(results.length - 1, (ui.searchIndex || 0) + 1); updateSearchHighlight(); } return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (results.length) { ui.searchIndex = Math.max(0, (ui.searchIndex || 0) - 1); updateSearchHighlight(); } return; }
    if (e.key === 'Enter') { e.preventDefault(); if (results.length) chooseSearchResult(ui.searchIndex || 0); return; }
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.closest && e.target.closest('.cal-row') && !e.target.closest('select,button,a,input,textarea')) {
    e.preventDefault(); const row = e.target.closest('.cal-row'); if (row) openCalendarModal(row.dataset.calendarId);
  }
}
async function init() {
  applyTheme(state.theme || 'dark');
  $('#unlock-form').addEventListener('submit', handleSubmit);
  $('#search-btn').addEventListener('click', openSearch);
  $('#theme-btn').addEventListener('click', toggleTheme);
  $('#menu-btn').addEventListener('click', () => $('#app').classList.add('sidebar-open'));
  $('#sidebar-close').addEventListener('click', () => $('#app').classList.remove('sidebar-open'));
  $('#sidebar-scrim').addEventListener('click', () => $('#app').classList.remove('sidebar-open'));
  window.addEventListener('hashchange', handleHash);
  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('keydown', handleKeydown);
  const pw = $('#unlock-password');
  const stored = storedKey();
  if (stored) {
    $('#gate').classList.add('loading');
    try { await tryStoredKey(); } catch (e) { clearStoredKey(); }
    $('#gate').classList.remove('loading');
  }
  if (!data && pw) setTimeout(() => { try { pw.focus(); } catch (e) {} }, 80);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
