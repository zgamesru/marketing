/* ZGames Workdesk — application */
(() => {
'use strict';

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const STORAGE_KEY = 'zgames-workdesk-state-v1';
const KEY_SESSION = 'zgames-workdesk-session-key-v1';
const KEY_LOCAL = 'zgames-workdesk-local-key-v1';
const BACKUP_KEY = 'zgames-workdesk-backups-v1';
const SYNC_CHANNEL = 'zgames-workdesk-sync-v1';
const TAB_ID = 'tab-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
let syncChannel = null;
let idbPromise = null;

const STUDIO_BASE = (function () { try { const v = localStorage.getItem('zgames-workdesk-studio-base'); return String(v || 'http://127.0.0.1:8765').replace(/\/+$/, ''); } catch (e) { return 'http://127.0.0.1:8765'; } })();
/* ---------- Studio bridge: publish prepared content from Workdesk ---------- */
const STUDIO_PLATFORMS = { telegram: { label: 'Telegram' }, vk: { label: 'VK' }, youtube: { label: 'YouTube' }, instagram: { label: 'Instagram' }, tiktok: { label: 'TikTok' }, threads: { label: 'Threads' } };
const STUDIO_ORDER = ['telegram', 'vk', 'youtube', 'instagram', 'tiktok', 'threads'];
let studioReady = { state: 'idle', data: null, error: '', loadedAt: 0, loading: null };
let studioPublishBusy = false;
let studioMarkBusy = false;
let studioDrafts = {};
let studioStarting = false;
function studioLabel(plat) { return (STUDIO_PLATFORMS[plat] || { label: plat }).label; }
function studioConn(plat) {
  const list = (studioReady.data && studioReady.data.connections) || [];
  return list.find(function (c) { return c.platform === plat; }) || null;
}
function studioConnReady(plat) { const c = studioConn(plat) || {}; return !!(c.configured && c.implemented !== false && c.verified !== false); }
function studioReadyPlatform(m, plat) {
  const info = m && m.platforms ? m.platforms[plat] : null; const c = studioConn(plat) || {};
  return !!(info && info.ready && c.configured && c.implemented !== false && c.verified !== false);
}
function studioPublished(m, plat) { return (m && m.published && m.published[plat]) || null; }
function studioMaterial(id) {
  const list = (studioReady.data && studioReady.data.materials) || [];
  return list.find(function (m) { return m.id === id; }) || null;
}
function studioReadyForPlan(planId) {
  const list = (studioReady.data && studioReady.data.materials) || [];
  return list.find(function (m) { return m.planId && m.planId === planId; }) || null;
}
function studioHasAvailable(m) {
  return STUDIO_ORDER.some(function (p) { return studioReadyPlatform(m, p) && !studioPublished(m, p); });
}
function studioDur(sec) { const n = Number(sec || 0); return n ? (n.toFixed(1).replace('.', ',') + ' с') : ''; }
function studioWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(d.getTime())) return String(iso);
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + ', ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function studioErrorHuman(e) {
  const msg = String((e && e.message) || e || '');
  if (/Failed to fetch|NetworkError|Load failed|fetch failed|ERR_/i.test(msg)) return 'Локальный мост Студии не отвечает. Запусти 11_Studio/start_studio.bat на этом компьютере и повтори.';
  return msg || 'Неизвестная ошибка локального моста';
}
async function studioFetch(path, opts) {
  opts = opts || {};
  const init = { method: opts.method || 'GET', cache: 'no-store', headers: { 'Accept': 'application/json' } };
  if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  const res = await fetch(STUDIO_BASE + path, init);
  let j = null; try { j = await res.json(); } catch (e) {}
  if (!res.ok) { const er = new Error((j && j.error) || ('HTTP ' + res.status)); er.status = res.status; throw er; }
  if (j === null) throw new Error('Пустой ответ локального моста');
  return j;
}
function studioSyncFilmMarks() {
  const cat = studioReady.data; if (!cat || !Array.isArray(cat.materials)) return false;
  let changed = false;
  cat.materials.forEach(function (m) {
    if (m.kind !== 'film' && m.id !== 'reel-4rules') return;
    const part = m.kind === 'film' ? getFilmParts().find(function (x) { return ('film-' + x.n) === m.id; }) : null;
    if (m.kind === 'film' && !part) return;
    const markId = part ? part.id : m.id;
    const cur = filmState(markId); const patch = {};
    STUDIO_ORDER.forEach(function (p) {
      const pub = studioPublished(m, p); const card = (m.publicationCards || {})[p] || null;
      if (pub && !cur[p]) patch[p] = true;
      else if (!pub && cur[p] && card && card.status === 'draft' && String(card.statusMessage || '').indexOf('Отметка о публикации снята') >= 0) patch[p] = false;
    });
    if (Object.keys(patch).length) { setFilmState(markId, patch); changed = true; }
  });
  return changed;
}
async function studioRefresh(force) {
  if (!data) return null;
  if (studioReady.loading) return studioReady.loading;
  if (!force && studioReady.state === 'ok' && Date.now() - studioReady.loadedAt < 15000) return studioReady.data;
  studioReady.state = 'loading';
  const p = (async function () {
    try {
      const j = await studioFetch('/api/workdesk/ready');
      if (!j || !Array.isArray(j.materials)) throw new Error('Неожиданный ответ локального моста');
      studioReady.data = j; studioReady.state = 'ok'; studioReady.error = ''; studioReady.loadedAt = Date.now();
      try { studioSyncFilmMarks(); } catch (e) {}
      try { studioReconcilePlanStages(); } catch (e) {}
    } catch (e) {
      studioReady.state = 'error'; studioReady.error = studioErrorHuman(e);
    } finally {
      studioReady.loading = null;
    }
    if (currentView === 'publications' && data) { try { rerender(true); } catch (e) {} }
    return studioReady.data;
  })();
  studioReady.loading = p;
  return p;
}
function studioConnChip(plat) {
  const c = studioConn(plat) || {}; const ok = studioConnReady(plat);
  const text = ok ? (c.targetLabel || c.accountLabel || 'подключено') : (c.configured ? 'не прошла проверку' : 'не подключена');
  return '<span class="studio-conn ' + (ok ? 'ok' : 'off') + '"><i></i>' + esc(studioLabel(plat)) + ' · ' + esc(text) + '</span>';
}
function studioBridgeHtml() {
  if (studioReady.state === 'loading') return '<div class="studio-bridge loading"><span class="studio-spinner"></span><b>Проверяю локальный мост Студии…</b><span>Публикация станет доступна после ответа.</span></div>';
  if (studioReady.state === 'error') return '<div class="studio-bridge error"><div><b>Локальный мост Студии недоступен</b><span>' + esc(studioReady.error || '') + '</span></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary btn-sm" type="button" data-action="studio-start"' + (studioStarting ? ' disabled' : '') + '>' + (studioStarting ? 'Запускаю…' : 'Запустить Studio') + '</button><button class="btn btn-soft btn-sm" type="button" data-action="studio-refresh">Проверить снова</button></div></div>';
  if (studioReady.state === 'ok') return '<div class="studio-bridge ok"><div class="studio-bridge-main"><i class="status-dot lime"></i><b>Локальный мост Студии подключён</b></div><div class="studio-conns">' + STUDIO_ORDER.map(studioConnChip).join('') + '</div><button class="btn btn-ghost btn-sm" type="button" data-action="studio-refresh">Обновить</button></div>';
  return '<div class="studio-bridge"><span>Проверяю локальный мост Студии…</span><button class="btn btn-primary btn-sm" type="button" data-action="studio-start"' + (studioStarting ? ' disabled' : '') + '>' + (studioStarting ? 'Запускаю…' : 'Запустить Studio') + '</button><button class="btn btn-soft btn-sm" type="button" data-action="studio-refresh">Проверить</button></div>';
}

async function studioStart() {
  if (studioStarting) return;
  studioStarting = true; if (currentView === 'publications' && data) { try { rerender(true); } catch (e) {} }
  toast('Запускаю локальную Studio…', '', 4500);
  let accepted = false;
  try {
    const res = await fetch('http://127.0.0.1:8767/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    accepted = !!res.ok;
  } catch (e) {}
  if (!accepted) {
    try { window.location.href = 'workdesk-studio://start'; } catch (e) {}
  }
  let ok = false;
  for (let i = 0; i < 75; i++) {
    await new Promise(function (r) { setTimeout(r, 1000); });
    try {
      const j = await studioFetch('/api/workdesk/ready');
      if (j && Array.isArray(j.materials)) {
        studioReady.data = j; studioReady.state = 'ok'; studioReady.error = ''; studioReady.loadedAt = Date.now();
        try { studioSyncFilmMarks(); } catch (e) {}
        try { studioReconcilePlanStages(); } catch (e) {}
        if (currentView === 'publications' && data) { try { rerender(true); } catch (e) {} }
        toast('Studio запущена', 'ok', 3500); ok = true; break;
      }
    } catch (e) {}
  }
  studioStarting = false;
  if (!ok) {
    toast('Studio пока не ответила. Проверь окно запуска или нажми «Проверить снова».', 'error', 6500);
    if (currentView === 'publications' && data) { try { rerender(true); } catch (e) {} }
  }
}
function studioReadyPathsHtml(m) {
  return STUDIO_ORDER.map(function (plat) {
    const info = m.platforms ? m.platforms[plat] : null; if (!info || !info.exists) return '';
    const pub = studioPublished(m, plat);
    const tag = pub ? '<span class="studio-file-tag pub">✓ опубликовано ' + esc(studioWhen(pub.publishedAt)) + '</span>' : (info.ready ? '<span class="studio-file-tag ok">' + (info.preparedCopy ? 'компактная копия' : 'готов к загрузке') + '</span>' : '<span class="studio-file-tag warn">нужна подготовка</span>');
    return '<div class="studio-file-row"><div class="studio-file-top"><b>' + esc(studioLabel(plat)) + '</b><span>' + esc(info.sizeMb || 0) + ' МБ' + (info.duration ? ' · ' + esc(studioDur(info.duration)) : '') + '</span>' + tag + '</div><code class="studio-path">' + esc(info.path || '') + '</code>' + (info.ready ? '' : '<div class="studio-reason">' + esc(info.reason || '') + '</div>') + (pub && pub.url ? '<a class="studio-pub-link" href="' + attr(pub.url) + '" target="_blank" rel="noopener">Открыть публикацию ↗</a>' : '') + '</div>';
  }).join('');
}
function studioPublishedLocalDay(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function studioTodayPublishedHtml(items) {
  if (studioReady.state !== 'ok') return '';
  const mats = (studioReady.data && studioReady.data.materials) || [];
  const todayIds = {}; (items || []).forEach(function (x) { todayIds[x.id] = true; });
  const tk = todayKey(); const rows = [];
  mats.forEach(function (m) {
    if (m.planId && todayIds[m.planId]) return;
    const pub = m.published || {};
    Object.keys(pub).forEach(function (plat) {
      const p = pub[plat]; if (!p || !p.publishedAt || studioPublishedLocalDay(p.publishedAt) !== tk) return;
      const d = new Date(p.publishedAt); const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      const kindText = m.kind === 'film' ? 'Фильм «История одного забега»' : (m.kind === 'reel' ? 'Ролик' : (m.series || 'Готовый материал'));
      rows.push('<article class="studio-today-pub"><div class="studio-today-pub-main"><span class="pill pill-green">' + ic('check') + ' ' + esc(studioLabel(plat)) + ' · ' + esc(hm) + '</span><h3>' + esc(m.title || m.id) + '</h3><div class="studio-today-meta"><span>' + esc(kindText) + '</span></div></div>' + (p.url ? '<a class="studio-pub-link" href="' + attr(p.url) + '" target="_blank" rel="noopener">Открыть публикацию ↗</a>' : '') + '</article>');
    });
  });
  if (!rows.length) return '';
  return '<div class="studio-today-published"><div class="studio-today-published-head"><span class="eyebrow">ОПУБЛИКОВАНО СЕГОДНЯ</span><span class="studio-hint">Из локальной Студии · ссылки и время</span></div><div class="studio-today-pub-list">' + rows.join('') + '</div></div>';
}
function studioReconcilePlanStages() {
  const cat = studioReady.data; if (!cat || !Array.isArray(cat.materials)) return false;
  let changed = false;
  cat.materials.forEach(function (m) {
    if (!m.planId) return;
    const it = allCalendar().find(function (x) { return x.id === m.planId; }); if (!it) return;
    const cs = calState(it); if (cs.stage === 'ready' || cs.stage === 'published' || cs.stage === 'skipped') return;
    const pubCount = Object.keys(m.published || {}).length;
    if (!studioHasAvailable(m) && !pubCount) return;
    setCalState(it.id, { stage: 'ready' });
    logActivity('Материал подготовлен: «' + (it.title || it.id) + '» → Готово к публикации', 'status');
    changed = true;
  });
  if (changed) saveState();
  return changed;
}
function studioTodayPanelHtml() {
  const tk = todayKey();
  const items = allCalendar().filter(function (x) { return x.date === tk; }).sort(function (a, b) { return String(a.timeMsk || '').localeCompare(String(b.timeMsk || '')); });
  let body = '';
  if (!items.length) {
    body = '<div class="empty-state"><strong>На сегодня публикаций в плане нет</strong>Проверь неделю или добавь публикацию в контент-план ниже.</div>';
  } else {
    body = '<div class="studio-today-list">' + items.map(function (it) {
      const st = calState(it); const isPub = st.stage === 'published'; const stLabel = (STAGES[st.stage] || STAGES.planned).label;
      const ready = studioReadyForPlan(it.id);
      let action = '';
      if (ready) {
        const avail = studioHasAvailable(ready);
        const pubCount = Object.keys(ready.published || {}).filter(function (p) { return ready.platforms && ready.platforms[p]; }).length;
        action = '<div class="studio-ready-block"><div class="studio-ready-files">' + studioReadyPathsHtml(ready) + '</div><div class="studio-today-actions"><button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="' + attr(ready.id) + '"' + (avail ? '' : ' disabled') + '>' + (avail ? ic('send') + ' Опубликовать…' : (pubCount ? '✓ Опубликовано' : 'Нет доступных площадок')) + '</button><span class="studio-hint">' + (avail ? 'Выберешь площадки в окне подтверждения' : (pubCount ? 'Ссылка — в карточке публикации' : 'Проверь «Подключения» в Студии')) + '</span></div></div>';
      } else {
        let why = '';
        if (st.stage === 'ready') why = '<b>' + ic('check') + ' Отмечено «Готово к публикации»</b><span>' + esc(st.note || '').replace(/\n/g, '<br>') + '</span>';
        else if (studioReady.state !== 'ok') why = '<b>' + ic('clock') + ' Локальный мост Студии ещё не ответил</b><span>Кнопка всё равно доступна: она проверит Студию и покажет результат.</span>';
        else why = '<b>' + ic('clock') + ' Материал ещё не подготовлен</b><span>Нажми «Опубликовать…» — кнопка проверит каталог и покажет, что осталось подготовить.</span>';
        action = '<div class="studio-not-ready">' + why + '</div><div class="studio-today-actions"><button class="btn btn-primary btn-sm" type="button" data-action="studio-publish-plan" data-plan-id="' + attr(it.id) + '">' + ic('send') + ' Опубликовать…</button><span class="studio-hint">Есть у каждого материала дня — независимо от готовности</span></div>';
      }
      const planPlats = (it.platforms || []).join(' · ');
      return '<article class="studio-today-item' + (isPub ? ' published' : '') + '"><div class="studio-today-head"><div class="studio-today-time"><b>' + esc(it.timeMsk || '—') + '</b><span>МСК</span></div><div class="studio-today-main"><div class="studio-today-top"><span class="eyebrow">' + esc(it.type || 'Публикация') + ' · ' + esc(it.id) + '</span><span class="pill ' + (isPub ? 'pill-green' : 'pill-cream') + '">' + esc(stLabel) + '</span></div><h3>' + esc(it.title || '—') + '</h3><div class="studio-today-meta"><span>' + esc(planPlats || 'площадки не указаны') + '</span>' + (st.url ? '<a href="' + attr(st.url) + '" target="_blank" rel="noopener">открыть публикацию ↗</a>' : '') + '</div></div></div>' + action + '</article>';
    }).join('') + '</div>';
  }
  return '<section class="section studio-today-section" id="today-publish"><div class="sec-head"><div><div class="eyebrow">ПЛАН НА СЕГОДНЯ · ' + esc(tk) + '</div><h2>Что публикуем сегодня</h2><p>Сначала сверься с планом. У каждого материала дня есть кнопка «Опубликовать…» — независимо от статуса и готовности файла. Если материал уже в каталоге, откроется выбор площадок (все доступные отмечены заранее); если ещё нет — окно покажет, что осталось подготовить.</p></div><div class="sec-side"><span class="pill">' + items.length + ' в плане</span></div></div>' + studioBridgeHtml() + body + studioTodayPublishedHtml(items) + '</section>';
}
function crosspostQueueHtml() {
  const cp = data.crosspost;
  if (!cp || !Array.isArray(cp.items) || !cp.items.length) return '';
  const items = cp.items.slice().sort(function (a, b) { return (Number(a.queueOrder) || 0) - (Number(b.queueOrder) || 0); });
  const readyOk = studioReady.state === 'ok';
  let publishedSlots = 0;
  const totalSlots = items.length * 2;
  const cards = items.map(function (it, i) {
    const mid = it.readyId || ''; const m = studioMaterial(mid);
    let badges = '';
    ['tiktok', 'threads'].forEach(function (p) {
      const pub = m && m.published ? m.published[p] : null;
      const pinfo = m && m.platforms ? m.platforms[p] : null;
      let label = studioLabel(p); let cls = 'pill';
      if (pub) { publishedSlots++; cls = 'pill pill-green'; label = '✓ ' + label + ' · опубликовано'; }
      else if (!readyOk) { label = label + ' · проверяю…'; }
      else if (pinfo && pinfo.ready && studioConnReady(p)) { cls = 'pill pill-green'; label = label + ' · готово'; }
      else if (!studioConnReady(p)) { cls = 'pill pill-red'; label = label + ' · нет подключения'; }
      else { cls = 'pill pill-red'; label = label + ' · файл не готов'; }
      badges += '<span class="' + cls + '">' + esc(label) + '</span>';
    });
    const prior = Array.from(new Set((it.publishedOn || []).map(function (p) { return p.platform; }).filter(Boolean))).join(' · ');
    let btn = '';
    if (readyOk && m) {
      const can = studioHasAvailable(m);
      btn = '<button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="' + attr(mid) + '"' + (can ? '' : ' disabled') + '>' + (can ? ic('send') + ' Опубликовать…' : '✓ Опубликовано') + '</button>' +
        '<span class="studio-hint">' + (can ? 'Откроет выбор площадок: TikTok, Threads' : 'Все доступные площадки уже отмечены') + '</span>';
    } else {
      btn = '<button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="' + attr(mid) + '" disabled>' + ic('send') + ' Опубликовать…</button><span class="studio-hint">' + (readyOk ? 'Материал не найден в каталоге Студии' : 'Проверяю локальный мост Студии…') + '</span>';
    }
    return '<article class="studio-today-item" id="queue-card-' + attr(mid) + '"><div class="studio-today-head"><div class="studio-today-time"><b>' + String(i + 1).padStart(2, '0') + '</b><span>шаг</span></div><div class="studio-today-main"><div class="studio-today-top"><span class="eyebrow">ОЧЕРЕДЬ · TIKTOK + THREADS</span><span class="pill pill-cream">' + esc(it.date || '') + '</span></div><h3>' + esc(it.title || it.id) + '</h3><div class="studio-today-meta"><span>Ранее опубликовано: ' + esc(prior || '—') + '</span></div></div></div><div class="studio-ready-block"><div class="studio-ready-files">' + badges + '</div><div class="studio-today-actions">' + btn + '</div></div></article>';
  }).join('');
  return '<section class="section studio-today-section" id="crosspost-queue"><div class="sec-head"><div><div class="eyebrow">ОЧЕРЕДЬ ПУБЛИКАЦИЙ · TIKTOK + THREADS</div><h2>Ранее опубликованные материалы — по порядку</h2><p>Ничего не опубликовано заранее. Проходи карточки по порядку и нажимай «Опубликовать…»: откроется обычное окно с TikTok и Threads. Без твоего подтверждения «Опубликовать сейчас →» ничего не отправится. Лимит браузерной загрузки — 50 МиБ на файл; все 11 видео очереди ужаты ниже лимита. Для TikTok по умолчанию подставлена обложка из очереди; все материалы очереди — вертикальные видео.</p></div><div class="sec-side"><span class="pill">' + items.length + ' материалов</span><span class="pill">1 → ' + items.length + '</span></div></div><div class="studio-bridge ok" style="margin-bottom:12px"><div class="studio-bridge-main"><i class="status-dot lime"></i><b>Опубликовано ' + publishedSlots + ' из ' + totalSlots + ' площадок очереди</b></div><span class="small muted">Очередь показывает текущие статусы из Студии</span></div><div class="studio-today-list">' + cards + '</div></section>';
}

function studioSetModal(html) { const root = $('#modal-root'); if (root) root.innerHTML = html; updateBodyLock(); }
function studioModalShell(title, subtitle, bodyHtml, actionsHtml) {
  return '<div class="modal-backdrop studio-modal-backdrop"><div class="modal studio-modal" role="dialog" aria-modal="true" aria-label="' + attr(title) + '"><div class="modal-head"><div class="modal-head-main"><div class="modal-eyebrow">WORKDESK STUDIO · ЛОКАЛЬНЫЙ МОСТ</div><div class="modal-title">' + esc(title) + '</div>' + (subtitle ? '<div class="modal-sub">' + subtitle + '</div>' : '') + '</div><button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">' + ic('x') + '</button></div><div class="modal-body">' + bodyHtml + '</div>' + (actionsHtml ? '<div class="modal-actions">' + actionsHtml + '</div>' : '') + '</div></div>';
}
function studioShowBridgeError(readyId, e) {
  const msg = studioErrorHuman(e);
  const body = '<div class="studio-alert bad"><b>Локальный мост недоступен</b><p>' + esc(msg) + '</p><p>На этом компьютере должен быть запущен Workdesk Studio: <code>11_Studio/start_studio.bat</code> (локально, <code>http://127.0.0.1:8765</code>). Затем нажми «Повторить».</p></div>';
  const actions = '<button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button><button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="' + attr(readyId || '') + '">Повторить</button>';
  studioSetModal(studioModalShell('Публикация недоступна', 'Локальный мост Студии не ответил.', body, actions));
}
function studioOpenPublish(readyId) {
  const known = studioMaterial(readyId);
  if (known && studioReady.state === 'ok') { studioShowPublishModal(known); return; }
  studioSetModal(studioModalShell('Загружаю материалы…', 'Проверяю локальный мост Студии и готовый контент.', '<div class="studio-load-box"><span class="studio-spinner"></span><span>Проверяю локальный мост и готовый материал…</span></div>', ''));
  (async function () {
    try {
      if (!known || studioReady.state !== 'ok') await studioRefresh(true);
      const m = studioMaterial(readyId);
      if (!m) throw new Error('Материал не найден в каталоге локального моста. Обнови страницу и повтори.');
      studioShowPublishModal(m);
    } catch (e) { studioShowBridgeError(readyId, e); }
  })();
}
async function studioOpenPlanPublish(planId) {
  const it = allCalendar().find(function (x) { return x.id === planId; });
  if (!it) return;
  let ready = studioReadyForPlan(planId);
  if (!ready) { await studioRefresh(true); ready = studioReadyForPlan(planId); }
  if (ready) { studioOpenPublish(ready.id); return; }
  const title = it.title || planId;
  if (studioReady.state !== 'ok') {
    const bad = '<div class="studio-alert bad"><b>Локальный мост недоступен</b><p>' + esc(studioReady.error || 'Студия не ответила.') + '</p><p>Запусти 11_Studio/start_studio.bat и повтори.</p></div>';
    studioSetModal(studioModalShell('Публикация · ' + planId, esc(title), bad, '<button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button><button class="btn btn-primary btn-sm" type="button" data-action="studio-publish-plan" data-plan-id="' + attr(planId) + '">Проверить снова</button>'));
    return;
  }
  const st = calState(it);
  const body = '<div class="studio-alert bad"><b>Материал ещё не подготовлен</b><p>Кнопка теперь есть всегда, но отправлять пока нечего: в каталоге Студии нет готового файла и подписей для <b>' + esc(it.id) + ' · ' + esc(title) + '</b>.</p></div><div class="studio-publish-intro" style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0"><span class="pill">' + esc((STAGES[st.stage] || {}).label || st.stage || '') + '</span><span class="pill">' + esc(it.format || 'формат не указан') + '</span><span class="pill">' + esc((it.platforms || []).join(' · ') || 'площадки не указаны') + '</span></div><p>Нужны файл, обложка и подписи. Как только материал появится в каталоге Студии, эта же кнопка откроет выбор площадок; все доступные площадки будут отмечены заранее.</p>';
  studioSetModal(studioModalShell('Публикация · ' + planId, esc(title), body, '<button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Понятно</button><button class="btn btn-primary btn-sm" type="button" data-action="studio-publish-plan" data-plan-id="' + attr(planId) + '">Проверить снова</button>'));
}

function studioDraftGet(m, plat) {
  const d = (studioDrafts[m.id] && studioDrafts[m.id][plat]) || {};
  const pub = (m.publicationCards || {})[plat] || {};
  const info = (m.platforms || {})[plat] || {};
  const baseCover = pub.coverPath || ((m.covers && m.covers[0]) ? m.covers[0].path : '');
  return {
    sourcePath: d.sourcePath !== undefined ? d.sourcePath : (pub.sourcePath || info.path || ''),
    title: d.title !== undefined ? d.title : (pub.title || info.title || m.title || ''),
    caption: d.caption !== undefined ? d.caption : (pub.caption !== undefined && pub.caption !== null ? pub.caption : (info.caption || '')),
    hashtags: d.hashtags !== undefined ? d.hashtags : ((pub.hashtags && pub.hashtags.length ? pub.hashtags : (info.hashtags || [])).join(' ')),
    link: d.link !== undefined ? d.link : (pub.link || info.link || ''),
    coverPath: d.coverPath !== undefined ? d.coverPath : baseCover,
    coverUrl: d.coverUrl !== undefined ? d.coverUrl : '',
    checked: d.checked
  };
}
function studioDraftSet(mid, plat, key, val) {
  if (!studioDrafts[mid]) studioDrafts[mid] = {};
  if (!studioDrafts[mid][plat]) studioDrafts[mid][plat] = {};
  studioDrafts[mid][plat][key] = val;
}
function studioCleanSourcePath(raw) {
  let s = String(raw == null ? '' : raw).replace(/[\r\n]+/g, ' ').trim();
  if (!s) return '';
  if (s.length >= 2 && (s.charAt(0) === '"' || s.charAt(0) === "'") && s.charAt(s.length - 1) === s.charAt(0)) s = s.slice(1, -1).trim();
  const m = s.match(/[A-Za-z]:[\\/]/);
  if (m && m.index > 0) s = s.slice(m.index);
  else {
    const unc = s.indexOf('\\\\');
    if (unc > 0 && !/^[A-Za-z]:/.test(s)) s = s.slice(unc);
  }
  return s.trim().replace(/["']+$/, '').trim();
}
function studioMediaUrl(u) {
  const s = String(u || '');
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return STUDIO_BASE + (s.charAt(0) === '/' ? s : '/' + s);
}
function studioCoverPreviewUrl(m, plat, edit, pubCard) {
  if (edit.coverUrl) return studioMediaUrl(edit.coverUrl);
  if (!edit.coverPath) return '';
  const idx = (m.covers || []).findIndex(function (c) { return c.path === edit.coverPath; });
  if (idx >= 0) return studioMediaUrl('/api/materials/' + encodeURIComponent(m.id) + '/covers/' + idx);
  if (pubCard && pubCard.coverPath === edit.coverPath && pubCard.coverUrl) return studioMediaUrl(pubCard.coverUrl);
  return '';
}
function studioShowPublishModal(m) {
  if (studioIsManual(m)) { studioShowManualPublishModal(m); return; }
  let rows = ''; let any = false; let hasSelectable = false;
  STUDIO_ORDER.forEach(function (plat) {
    const info = m.platforms ? m.platforms[plat] : null; if (!info) return;
    const conn = studioConn(plat) || {}; const pub = studioPublished(m, plat); const pubCard = (m.publicationCards || {})[plat] || null;
    const connOk = !!(conn.configured && conn.implemented !== false && conn.verified !== false);
    const available = !!(info.ready && connOk);
    const selectable = !!(available && !pub); if (selectable) hasSelectable = true;
    const dimmed = !available || !!pub;
    const edit = studioDraftGet(m, plat);
    const checked = !!(selectable && (edit.checked !== undefined ? edit.checked : true));
    if (selectable && checked) any = true;
    let reason = '';
    if (!info.ready) reason = info.reason || 'файл не готов к загрузке';
    else if (!connOk) reason = (conn.verifyError ? ('проверка не пройдена: ' + conn.verifyError) : (conn.configured ? 'подключение не проверено — открой Студию → «Подключения» и нажми «Проверить снова»' : 'площадка не подключена в Студии (раздел «Подключения»)'));
    else if (pub) reason = 'Уже опубликовано. Чтобы изменить статус, нажмите отдельную кнопку «Снять отметку «Опубликовано»» ниже.';
    const tag = pub ? '<span class="studio-file-tag pub">✓ уже опубликовано ' + esc(studioWhen(pub.publishedAt)) + '</span>' : (available ? '<span class="studio-file-tag ok">готово к загрузке</span>' : '<span class="studio-file-tag warn">недоступно</span>');
    const cid = 'studio-pick-' + m.id + '-' + plat;
    let coverHtml = '';
    (m.covers || []).forEach(function (c, i) {
      const sel = (edit.coverPath === c.path) || (!edit.coverPath && i === 0);
      coverHtml += '<label style="display:flex;flex-direction:column;align-items:center;width:98px;font-size:10px;text-align:center;gap:3px;cursor:pointer"><input type="radio" name="studio-cover-' + attr(m.id + '-' + plat) + '" value="' + attr(c.path) + '" data-studio-cover data-ready-id="' + attr(m.id) + '" data-platform="' + attr(plat) + '"' + (sel ? ' checked' : '') + ' style="width:auto"><img src="' + attr(studioMediaUrl('/api/materials/' + encodeURIComponent(m.id) + '/covers/' + i)) + '" alt="' + attr(c.label) + '" style="width:92px;height:122px;object-fit:cover;border-radius:8px;border:1px solid var(--line);background:#111"><span>' + esc(c.label) + '</span></label>';
    });
    const preview = studioCoverPreviewUrl(m, plat, edit, pubCard);
    rows += '<div class="studio-pick' + (dimmed ? ' disabled' : '') + '">' +
      '<input type="checkbox" id="' + cid + '" data-studio-platform value="' + attr(plat) + '" data-ready-id="' + attr(m.id) + '" data-studio-published="' + (pub ? '1' : '0') + '"' + (pub ? ' checked disabled' : (selectable ? (checked ? ' checked' : '') : ' disabled')) + '>' +
      '<div class="studio-pick-body">' +
        '<label for="' + cid + '" class="studio-pick-top" style="cursor:' + (dimmed ? 'default' : 'pointer') + '"><b>' + esc(studioLabel(plat)) + '</b>' + tag + '</label>' +
        '<span class="studio-pick-account">' + esc(conn.accountLabel || '—') + ' → ' + esc(conn.targetLabel || conn.accountLabel || '—') + '</span>' +
        (info.title ? '<span class="studio-pick-title">' + esc(edit.title || info.title) + '</span>' : '') +
        '<span class="studio-pick-meta">' + esc(info.sizeMb || 0) + ' МБ' + (info.duration ? ' · ' + esc(studioDur(info.duration)) : '') + ' · подпись ' + esc(String((edit.caption || '').length)) + ' зн.</span>' +
        '<code class="studio-path">' + esc(edit.sourcePath || info.path || '') + '</code>' +
        (pub && pub.url ? '<a class="studio-pub-link" href="' + attr(pub.url) + '" target="_blank" rel="noopener">Открыть публикацию ↗</a>' : '') +
        (reason ? '<span class="studio-reason">' + esc(reason) + '</span>' : '') +
        (pub ? '<button class="btn btn-ghost btn-sm" type="button" data-action="studio-unpublish" data-ready-id="' + attr(m.id) + '" data-platform="' + attr(plat) + '" style="align-self:flex-start;margin-top:2px">Снять отметку «Опубликовано»</button>' : '') +
        '<details class="studio-edit" style="margin-top:6px"><summary style="cursor:pointer;font-size:11px;color:var(--accent)">Изменить путь, подпись и обложку</summary>' +
          '<label class="field"><span>Путь к видеофайлу</span><input class="form-input" type="text" data-studio-edit="sourcePath" data-studio-edit-platform="' + attr(plat) + '" data-ready-id="' + attr(m.id) + '" value="' + attr(edit.sourcePath) + '"></label>' +
          '<label class="field"><span>Заголовок</span><input class="form-input" type="text" data-studio-edit="title" data-studio-edit-platform="' + attr(plat) + '" data-ready-id="' + attr(m.id) + '" value="' + attr(edit.title) + '"></label>' +
          '<label class="field"><span>Подпись</span><textarea class="form-input" rows="4" data-studio-edit="caption" data-studio-edit-platform="' + attr(plat) + '" data-ready-id="' + attr(m.id) + '">' + esc(edit.caption) + '</textarea></label>' +
          '<div class="field-row"><label class="field"><span>Хэштеги (через пробел)</span><input class="form-input" type="text" data-studio-edit="hashtags" data-studio-edit-platform="' + attr(plat) + '" data-ready-id="' + attr(m.id) + '" value="' + attr(edit.hashtags) + '"></label><label class="field"><span>Ссылка / CTA</span><input class="form-input" type="text" data-studio-edit="link" data-studio-edit-platform="' + attr(plat) + '" data-ready-id="' + attr(m.id) + '" value="' + attr(edit.link) + '"></label></div>' +
          '<div class="field"><span>Обложка</span><div style="display:flex;gap:8px;flex-wrap:wrap">' + coverHtml + '</div>' +
          '<div style="display:flex;gap:12px;align-items:center;margin-top:10px;flex-wrap:wrap"><img id="studio-cover-preview-' + attr(plat) + '" src="' + attr(preview) + '" alt="Обложка" style="width:92px;height:122px;object-fit:cover;border-radius:8px;border:1px solid var(--line);background:#111" onerror="this.style.visibility=\'hidden\'"><div style="display:flex;flex-direction:column;gap:5px;align-items:flex-start"><input id="studio-cover-file-' + attr(plat) + '" type="file" accept="image/jpeg,image/png,image/webp" data-studio-cover-file data-ready-id="' + attr(m.id) + '" data-platform="' + attr(plat) + '" style="display:none"><label for="studio-cover-file-' + attr(plat) + '" class="btn btn-soft btn-sm" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;margin:0">' + ic('upload') + ' Загрузить обложку</label><span style="font-size:10px;color:var(--muted)">JPG / PNG / WebP · до 10 МБ</span></div></div></div>' +
        '</details>' +
      '</div></div>';
  });
  let actions = '<button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Отмена</button>';
  if (hasSelectable) actions += '<button class="btn btn-primary btn-sm" type="button" data-action="studio-publish-confirm" data-ready-id="' + attr(m.id) + '"' + (any ? '' : ' disabled') + '>' + ic('send') + ' Опубликовать сейчас →</button>';
  const kindLabel = m.kind === 'film' ? 'Фильм «История одного забега»' : (m.id === 'reel-4rules' ? 'Ролик «4 правила выживания»' : (m.series || (m.kind === 'reel' ? 'Ролик' : 'Готовый материал')));
  const body = '<div class="studio-publish-intro"><div><div class="eyebrow">' + esc(kindLabel) + '</div><h3>' + esc(m.title || '') + '</h3></div><span class="pill">' + esc(m.id) + '</span></div><div class="studio-alert warn"><b>Это реальная публикация.</b> Отметь площадки, проверь путь, подпись и обложку. После подтверждения Студия сама загрузит указанный файл, а ссылка и статус вернутся сюда. Опубликованные площадки затемнены и защищены от случайного снятия; для изменения статуса используйте отдельную кнопку «Снять отметку «Опубликовано»».</div><div class="studio-pick-list">' + rows + '</div><div class="studio-publish-note">Для Telegram большие файлы берутся из подготовленной компактной копии. Для VK, YouTube, Instagram, TikTok и Threads в фильмах используется вертикальный мастер. YouTube, Instagram и Threads-видео идут через API/браузерный мост; TikTok и Threads публикуются через уже авторизованный браузер. Для Instagram видео и обложка отдаются по публичной HTTPS-ссылке из Студии; TikTok использует выбранную обложку, Threads — кадр видео.</div>';
  studioSetModal(studioModalShell('Опубликовать материал', 'Проверь площадки, файлы, подписи и обложку перед отправкой.', body, actions));
}
function studioIsManual(m) { return !!(m && (m.kind === 'manual_video' || m.kind === 'manual_carousel' || m.kind === 'manual_story')); }
function studioShowManualProgress(m, chosen) {
  const rows = chosen.map(function (plat) {
    const info = (m.platforms && m.platforms[plat]) || {};
    return '<div class="studio-progress-row"><span class="studio-pf">' + esc(studioLabel(plat)) + '</span><div><b>' + esc(info.details || m.title || '') + '</b></div></div>';
  }).join('');
  const isVideo = m.kind === 'manual_video';
  const progressNote = isVideo
    ? 'Отправляю вертикальное видео через официальный API или браузерный мост. Загрузка большого файла может занять несколько минут; не закрывай вкладку. Ссылки и статус появятся в результате.'
    : 'Загружаю подготовленные файлы через официальные API и браузерный мост. Это может занять несколько минут; не закрывай вкладку. Ссылки и статус появятся в результате.';
  const body = '<div class="studio-progress"><span class="studio-spinner"></span><div><b>Публикую подготовленный материал</b><p>' + progressNote + '</p></div></div><div class="studio-progress-list">' + rows + '</div>';
  studioSetModal(studioModalShell('Публикуем…', esc(m.title || ''), body, ''));
}
function studioShowManualPublishModal(m) {
  const isStory = m.kind === 'manual_story';
  const isVideo = m.kind === 'manual_video';
  let rows = ''; let selectableAny = false; let manualPlatforms = [];
  STUDIO_ORDER.forEach(function (plat) {
    const info = m.platforms ? m.platforms[plat] : null; if (!info) return;
    const pub = studioPublished(m, plat);
    const conn = studioConn(plat) || {};
    const connOk = !!(conn.configured && conn.implemented !== false && conn.verified !== false);
    const canAuto = info.auto !== false;
    const selectable = !!(info.ready && connOk && canAuto && !pub);
    if (selectable) selectableAny = true;
    if (!canAuto && info.ready && !pub) manualPlatforms.push(plat);
    let tag = '';
    if (pub) tag = '<span class="studio-file-tag pub">✓ опубликовано ' + esc(studioWhen(pub.publishedAt)) + '</span>';
    else if (!canAuto) tag = '<span class="studio-file-tag warn">нужен ручной шаг</span>';
    else if (info.ready && connOk) tag = '<span class="studio-file-tag ok">готово к загрузке</span>';
    else tag = '<span class="studio-file-tag warn">недоступно</span>';
    let reason = '';
    if (!info.ready) reason = info.reason || 'Файлы материала не найдены.';
    else if (!connOk) reason = conn.configured ? 'Подключение не проверено — открой Студию → «Подключения» и нажми «Проверить снова».' : 'Площадка не подключена в Студии.';
    const card = (m.publicationCards && m.publicationCards[plat]) || null;
    if (card && card.status === 'failed' && card.lastError) reason = 'Последняя попытка: ' + card.lastError;
    const cid = 'studio-manual-' + m.id + '-' + plat;
    rows += '<div class="studio-pick' + (selectable ? '' : ' disabled') + '">' +
      '<input type="checkbox" id="' + cid + '" data-manual-platform value="' + attr(plat) + '" data-ready-id="' + attr(m.id) + '" data-studio-published="' + (pub ? '1' : '0') + '"' + (selectable ? ' checked' : ' disabled') + '>' +
      '<div class="studio-pick-body">' +
        '<label for="' + cid + '" class="studio-pick-top" style="cursor:' + (selectable ? 'pointer' : 'default') + '"><b>' + esc(studioLabel(plat)) + '</b>' + tag + '</label>' +
        '<span class="studio-pick-account">' + esc(conn.accountLabel || info.account || '—') + ' → ' + esc(conn.targetLabel || conn.accountLabel || info.account || '—') + '</span>' +
        '<span class="studio-pick-meta">' + esc(info.details || '') + '</span>' +
        (pub && pub.url ? '<a class="studio-pub-link" href="' + attr(pub.url) + '" target="_blank" rel="noopener">Открыть публикацию ↗</a>' : '') +
        (reason ? '<span class="studio-reason">' + esc(reason) + '</span>' : '') +
      '</div></div>';
    if (!canAuto && info.instructions) {
      rows += '<div class="studio-alert warn" style="margin:0 0 10px"><b>' + (isStory ? 'Нативный опрос — только в приложении Instagram' : 'Нужен ручной шаг') + '</b><p>' + esc(info.instructions) + '</p>' +
        (plat === 'instagram' ? '<a class="btn btn-soft btn-sm" href="https://www.instagram.com/" target="_blank" rel="noopener">Открыть Instagram ↗</a>' : '') + '</div>';
    }
  });
  let actions = '<button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button>';
  if (selectableAny) actions += '<button class="btn btn-primary btn-sm" type="button" data-action="studio-manual-confirm" data-ready-id="' + attr(m.id) + '">' + ic('send') + ' Опубликовать сейчас →</button>';
  else if (manualPlatforms.length) actions += '<button class="btn btn-primary btn-sm" type="button" data-action="studio-manual-mark" data-ready-id="' + attr(m.id) + '" data-platform="' + attr(manualPlatforms[0]) + '">✓ Story опубликована — отметить</button>';
  const kindEyebrow = isStory ? 'STORY' : (isVideo ? 'ВЕРТИКАЛЬНОЕ ВИДЕО' : 'МАТЕРИАЛ');
  const warnText = isStory
    ? 'Instagram не принимает нативные стикеры-опросы через API, поэтому Story публикуется в приложении по инструкции. После публикации нажми «Story опубликована — отметить».'
    : (isVideo ? 'После подтверждения Workdesk отправит вертикальное видео в выбранные площадки и сохранит ссылки здесь.' : 'После подтверждения Workdesk отправит подготовленные файлы в выбранные площадки и сохранит ссылки здесь.');
  const intro = '<div class="studio-publish-intro"><div><div class="eyebrow">' + esc(kindEyebrow) + '</div><h3>' + esc(m.title || '') + '</h3></div><span class="pill">' + esc(m.id) + '</span></div>' +
    '<div class="studio-alert warn"><b>Это реальная публикация.</b> ' + warnText + '</div>' +
    '<div class="studio-pick-list">' + rows + '</div>' +
    (isStory ? '' : '<div class="studio-publish-note">' + (isVideo ? 'Видео и подписи уже в пакете. После подтверждения Студия отправит выбранные площадки через официальный API или браузерный мост и сохранит ссылки в карточке плана.' : 'Подготовленные файлы и подписи уже в пакете. После подтверждения Студия отправит выбранные площадки через официальные API или браузерный мост и сохранит ссылки в карточке плана.') + '</div>');
  studioSetModal(studioModalShell(isStory ? 'Опубликовать Story' : (isVideo ? 'Опубликовать видео' : 'Опубликовать материал'), esc(isStory ? 'Проверь инструкцию для нативного опроса.' : 'Проверь площадки, файлы и подписи перед отправкой.'), intro, actions));
}
async function studioManualConfirm(readyId) {
  if (studioPublishBusy) return;
  const m = studioMaterial(readyId); if (!m) return;
  const chosen = $$('#modal-root [data-manual-platform]:checked').map(function (x) { return x.value; }).filter(function (p) { return studioReadyPlatform(m, p) && !studioPublished(m, p); });
  if (!chosen.length) { toast('Отметь хотя бы одну доступную площадку', 'error'); return; }
  studioPublishBusy = true;
  studioShowManualProgress(m, chosen);
  try {
    const res = await studioFetch('/api/materials/' + encodeURIComponent(readyId) + '/publish', { method: 'POST', body: { platforms: chosen, confirm: true } });
    const pubs = (res && res.publications) || [];
    studioApplyPublishResult(m, pubs);
    try { await studioRefresh(true); } catch (e) {}
    studioShowPublishResult(m, pubs);
  } catch (e) {
    try { await studioRefresh(true); } catch (x) {}
    studioShowPublishError(m, studioErrorHuman(e));
  } finally { studioPublishBusy = false; }
}
async function studioManualMarkPublished(readyId, plat) {
  if (studioPublishBusy) return;
  const m = studioMaterial(readyId); if (!m) return;
  if (!window.confirm('Story уже опубликована в Instagram с нативным опросом? Отметить её как выполненную?')) return;
  studioPublishBusy = true;
  try {
    const res = await studioFetch('/api/materials/' + encodeURIComponent(readyId) + '/mark-published', { method: 'POST', body: { platform: plat } });
    const pub = (res && res.publication) || {};
    const pubs = [pub];
    studioApplyPublishResult(m, pubs);
    try { await studioRefresh(true); } catch (e) {}
    studioShowPublishResult(m, pubs);
  } catch (e) { studioShowPublishError(m, studioErrorHuman(e)); }
  finally { studioPublishBusy = false; }
}
function studioShowPublishProgress(m, chosen) {
  const rows = chosen.map(function (plat) {
    const info = (m.platforms && m.platforms[plat]) || {};
    return '<div class="studio-progress-row"><span class="studio-pf">' + esc(studioLabel(plat)) + '</span><div><b>' + esc(info.title || m.title || '') + '</b><code class="studio-path">' + esc(info.path || '') + '</code></div></div>';
  }).join('');
  const actions = '<button class="btn btn-danger btn-sm" type="button" data-action="studio-publish-cancel" data-ready-id="' + attr(m.id) + '">Прервать публикацию</button>';
  studioSetModal(studioModalShell('Публикуем…', esc(m.title || ''), '<div class="studio-progress"><span class="studio-spinner"></span><div><b>Загружаю видео и публикую</b><p>Не закрывай вкладку. Большой ролик может загружаться несколько минут; ссылки и статус появятся в результате. Уже завершившиеся площадки сохранят отметку «Опубликовано».</p></div></div><div class="studio-progress-list">' + rows + '</div>', actions));
}
function studioApplyPublishResult(m, pubs) {
  pubs = pubs || [];
  delete studioDrafts[m.id];
  if (m.kind === 'film') {
    const part = getFilmParts().find(function (x) { return ('film-' + x.n) === m.id; });
    if (part) {
      const patch = {};
      pubs.forEach(function (p) { if (p.status === 'published' && STUDIO_PLATFORMS[p.platform]) patch[p.platform] = true; });
      if (Object.keys(patch).length) setFilmState(part.id, patch);
    }
  }
  const okCount = pubs.filter(function (p) { return p.status === 'published'; }).length;
  const failCount = pubs.filter(function (p) { return p.status !== 'published'; }).length;
  const allOk = pubs.length > 0 && failCount === 0;
  if (m.planId) {
    const it = allCalendar().find(function (x) { return x.id === m.planId; });
    if (it) {
      if (allOk) { const url = (pubs.find(function (p) { return p.externalUrl; }) || {}).externalUrl || ''; setCalState(it.id, { stage: 'published', url: url || calState(it).url || '' }); }
      else if (okCount > 0 && calState(it).stage !== 'published') setCalState(it.id, { stage: 'ready' });
    }
  }
  logActivity((allOk ? 'Опубликовано через Студию: «' : 'Публикация через Студию (частично / ошибка): «') + (m.title || m.id) + '» — ' + pubs.map(function (p) { return studioLabel(p.platform) + ': ' + p.status; }).join(', '), 'status');
  saveState();
}
function studioShowPublishResult(m, pubs) {
  pubs = pubs || []; let rows = ''; let okCount = 0; let failCount = 0;
  pubs.forEach(function (p) {
    const ok = p.status === 'published'; const cancelled = p.status === 'cancelled'; if (ok) okCount++; else failCount++;
    rows += '<div class="studio-result ' + (ok ? 'ok' : 'bad') + '"><div class="studio-result-head"><span class="studio-pf">' + esc(studioLabel(p.platform)) + '</span><span class="pill ' + (ok ? 'pill-green' : 'pill-red') + '">' + (ok ? '✓ опубликовано' : (cancelled ? 'прервано' : 'ошибка')) + '</span>' + (p.alreadyPublished ? '<span class="studio-file-tag pub">уже было опубликовано</span>' : '') + '</div><div class="studio-result-title">' + esc(p.title || m.title || '') + '</div><div class="studio-result-msg">' + esc(p.statusMessage || '') + '</div>' + (ok && p.externalUrl ? '<a class="btn btn-soft btn-sm" href="' + attr(p.externalUrl) + '" target="_blank" rel="noopener">Открыть публикацию ↗</a>' : '') + (p.sourcePath ? '<code class="studio-path">' + esc(p.sourcePath) + '</code>' : '') + '</div>';
  });
  const allCancelled = failCount > 0 && pubs.every(function (p) { return p.status === 'cancelled'; });
  const title = failCount ? (okCount ? 'Опубликовано частично' : (allCancelled ? 'Публикация прервана' : 'Публикация не удалась')) : 'Опубликовано ✓';
  const subtitle = failCount ? (allCancelled ? 'Процесс остановлен по вашей команде; публикация не подтверждена.' : 'Не все площадки приняли публикацию: подробности ниже. Успешные площадки уже отмечены как опубликованные.') : 'Ссылки и время сохранены; статус плана и отметки обновлены.';
  let actions = '';
  if (failCount) actions += '<button class="btn btn-soft btn-sm" type="button" data-action="studio-publish" data-ready-id="' + attr(m.id) + '">Повторить доступные</button>';
  actions += '<button class="btn btn-primary btn-sm" type="button" data-action="close-modal">Готово</button>';
  studioSetModal(studioModalShell(title, esc(subtitle), '<div class="studio-results">' + rows + '</div>' + (failCount ? '<div class="studio-publish-note">Неудавшиеся попытки остались в очереди Студии — там тоже можно повторить отправку.</div>' : ''), actions));
}
function studioShowPublishError(m, msg, title, subtitle) {
  const body = '<div class="studio-alert bad"><b>Запрос не завершён</b><p>' + esc(msg) + '</p><p>Если ошибка про путь — проверь поле «Путь к видеофайлу»: там должен быть только полный путь к файлу, без подписи. Если ошибка про подключение — проверь «Подключения» в Студии. Если отправка уже могла начаться, проверь площадку перед повтором, чтобы не создать дубль.</p></div>';
  const actions = '<button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button><button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="' + attr(m.id) + '">Повторить</button>';
  studioSetModal(studioModalShell(title || 'Публикация не запущена', subtitle || 'Локальный мост вернул ошибку.', body, actions));
}
async function studioPublishConfirm(readyId) {
  if (studioPublishBusy) return;
  const m = studioMaterial(readyId); if (!m) return;
  const chosen = $$('#modal-root [data-studio-platform]:checked').map(function (x) { return x.value; }).filter(function (p) { return studioReadyPlatform(m, p) && !studioPublished(m, p); });
  if (!chosen.length) { toast('Отметь хотя бы одну доступную площадку', 'error'); return; }
  const overrides = {};
  for (let i = 0; i < chosen.length; i++) {
    const plat = chosen[i]; const d = studioDraftGet(m, plat);
    const sp = studioCleanSourcePath(d.sourcePath);
    if (!sp || !/^(?:[A-Za-z]:[\\/]|\\\\)/.test(sp)) {
      studioShowPublishError(m, 'В поле «Путь к видеофайлу» должен быть только полный путь к файлу, например D:\\...\\video.mp4. Сейчас там: ' + String(d.sourcePath || 'путь не указан').slice(0, 220), 'Проверь путь к файлу', 'Публикация не запущена — запрос на публикацию не отправлялся.');
      return;
    }
    if (sp !== String(d.sourcePath || '')) {
      studioDraftSet(m.id, plat, 'sourcePath', sp);
      toast('В пути к файлу был лишний текст — оставил только путь: ' + sp.slice(0, 80), '', 4500);
    }
    overrides[plat] = { sourcePath: sp, title: d.title || '', caption: d.caption || '', hashtags: d.hashtags || '', link: d.link || '', coverPath: d.coverPath || '' };
  }
  studioPublishBusy = true;
  studioShowPublishProgress(m, chosen);
  try {
    const res = await studioFetch('/api/materials/' + encodeURIComponent(readyId) + '/publish', { method: 'POST', body: { platforms: chosen, confirm: true, overrides: overrides } });
    const pubs = (res && res.publications) || [];
    studioApplyPublishResult(m, pubs);
    try { await studioRefresh(true); } catch (e) {}
    studioShowPublishResult(m, pubs);
  } catch (e) {
    try { await studioRefresh(true); } catch (x) {}
    studioShowPublishError(m, studioErrorHuman(e));
  } finally { studioPublishBusy = false; }
}
async function studioPublishCancel(readyId, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Останавливаю…'; }
  try {
    const r = await studioFetch('/api/materials/' + encodeURIComponent(readyId) + '/cancel', { method: 'POST', body: {} });
    toast(r.cancelRequested ? 'Останавливаю публикацию…' : 'Публикация уже завершилась', '', 3500);
  } catch (e) {
    toast('Не удалось прервать: ' + studioErrorHuman(e), 'error', 5500);
    if (btn) { btn.disabled = false; btn.textContent = 'Прервать публикацию'; }
  }
}
async function studioUnpublishPlatform(readyId, plat) {
  const label = studioLabel(plat);
  if (!window.confirm('Снять отметку «Опубликовано» с площадки «' + label + '»?\n\nСсылка и дата публикации в карточке будут очищены, путь/подпись/обложка сохранятся. После этого площадку можно будет опубликовать снова.')) return;
  studioDraftSet(readyId, plat, 'checked', false);
  try {
    await studioFetch('/api/materials/' + encodeURIComponent(readyId) + '/unpublish', { method: 'POST', body: { platform: plat } });
    try { await studioRefresh(true); } catch (e) {}
    const m2 = studioMaterial(readyId);
    if (m2) {
      if (m2.kind === 'film') { const part = getFilmParts().find(function (x) { return ('film-' + x.n) === m2.id; }); if (part) setFilmState(part.id, (function () { const p = {}; p[plat] = false; return p; })()); }
      else setFilmState(m2.id, (function () { const p = {}; p[plat] = false; return p; })());
      studioShowPublishModal(m2);
    }
    toast('Отметка снята: ' + label + '. Поставь галку и опубликуй снова.', 'ok', 4500);
  } catch (e) {
    studioDraftSet(readyId, plat, 'checked', true);
    toast('Не удалось снять отметку: ' + studioErrorHuman(e), 'error', 5500);
  }
}
async function studioUploadCover(input) {
  const f = input.files && input.files[0]; if (!f) return;
  const readyId = input.dataset.readyId || ''; const plat = input.dataset.platform || '';
  if (f.size > 10 * 1024 * 1024) { toast('Обложка больше 10 МБ — выбери файл меньше', 'error', 5000); input.value = ''; return; }
  try {
    const dataUrl = await new Promise(function (resolve, reject) { const fr = new FileReader(); fr.onload = function () { resolve(fr.result); }; fr.onerror = function () { reject(new Error('Не удалось прочитать файл обложки')); }; fr.readAsDataURL(f); });
    const r = await studioFetch('/api/covers/upload', { method: 'POST', body: { filename: f.name, dataBase64: dataUrl, materialId: readyId } });
    studioDraftSet(readyId, plat, 'coverPath', r.path || '');
    studioDraftSet(readyId, plat, 'coverUrl', r.url || '');
    $$('#modal-root [data-studio-cover][data-platform="' + plat + '"]').forEach(function (x) { x.checked = false; });
    const img = document.getElementById('studio-cover-preview-' + plat); if (img && r.url) { img.style.visibility = 'visible'; img.src = studioMediaUrl(r.url) + '?t=' + Date.now(); }
    toast('Обложка загружена — она будет использована при публикации', 'ok', 4000);
  } catch (e) { toast('Не удалось загрузить обложку: ' + studioErrorHuman(e), 'error', 6000); }
  input.value = '';
}


async function studioToggleFilm(id, pf) {
  if (studioMarkBusy) return;
  const part = getFilmParts().find(function (x) { return x.id === String(id) || ('film-' + x.n) === String(id); });
  const markId = part ? part.id : String(id);
  const readyId = part ? ('film-' + part.n) : String(id);
  const owl = { youtube: 'YouTube', vk: 'VK', instagram: 'Instagram', telegram: 'Telegram' };
  const plabel = owl[pf] || (typeof studioLabel === 'function' ? studioLabel(pf) : pf);
  const who = part ? ('часть ' + part.n + ' фильма') : 'ролик «4 правила выживания»';
  const cur = filmState(markId); const next = !cur[pf];
  const m = studioMaterial(readyId); const pub = m ? studioPublished(m, pf) : null;
  if (next) {
    if (m && !pub) {
      if (!window.confirm('Поставить отметку «Опубликовано» на площадке «' + plabel + '» — ' + who + '?\n\nЭто только отметка статуса: видео сейчас не будет загружаться. Для реальной отправки используй кнопку «Опубликовать».')) return;
      studioMarkBusy = true;
      try {
        await studioFetch('/api/materials/' + encodeURIComponent(readyId) + '/mark-published', { method: 'POST', body: { platform: pf } });
        setFilmState(markId, (function () { const patch = {}; patch[pf] = true; return patch; })());
        try { await studioRefresh(true); } catch (e) {}
      } catch (e) { toast('Не удалось поставить отметку: ' + studioErrorHuman(e), 'error', 5500); return; }
      finally { studioMarkBusy = false; }
    } else {
      if (!window.confirm('Поставить отметку «Опубликовано» на площадке «' + plabel + '» — ' + who + '?\n\nЭто отметка статуса без отправки видео.')) return;
      setFilmState(markId, (function () { const patch = {}; patch[pf] = true; return patch; })());
    }
  } else {
    if (m && pub) {
      if (!window.confirm('Снять отметку «Опубликовано» с площадки «' + plabel + '» — ' + who + '?\n\nСсылка и дата публикации в карточке будут очищены, путь/подпись/обложка сохранятся. Публикация на самой площадке не удаляется; её можно отметить или опубликовать снова.')) return;
      studioMarkBusy = true;
      try {
        await studioFetch('/api/materials/' + encodeURIComponent(readyId) + '/unpublish', { method: 'POST', body: { platform: pf } });
        setFilmState(markId, (function () { const patch = {}; patch[pf] = false; return patch; })());
        try { await studioRefresh(true); } catch (e) {}
      } catch (e) { toast('Не удалось снять отметку: ' + studioErrorHuman(e), 'error', 5500); return; }
      finally { studioMarkBusy = false; }
    } else {
      if (!window.confirm('Снять отметку «Опубликовано» с площадки «' + plabel + '» — ' + who + '?\n\nВ Студии публикация для этой площадки не найдена — будет снята только отметка в Workdesk.')) return;
      setFilmState(markId, (function () { const patch = {}; patch[pf] = false; return patch; })());
    }
  }
  rerender(true);
  if (part && activeFilmId === part.id && $('#modal-root .drawer')) openFilmModal(part.id);
  toast(next ? 'Отмечено опубликованным: ' + plabel + ' · ' + who : 'Отметка снята: ' + plabel + ' · ' + who, 'ok', 4200);
}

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

Object.assign(ICON_PATHS, {
  columns: '<rect x="3" y="3" width="5" height="18" rx="1.5"/><rect x="10" y="3" width="5" height="12" rx="1.5"/><rect x="17" y="3" width="4" height="16" rx="1.5"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  flag: '<path d="M4 22V4"/><path d="M4 4h12l-2 4 2 4H4"/>',
  grip: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
  arrowLeft: '<path d="M19 12H5m0 0 6-6m-6 6 6 6"/>',
  move: '<path d="M5 9 2 12l3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>'
});
function ic(name, cls) {
  return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[name] || '') + '</svg>';
}
function iconForChannel(id) {
  if (id === 'tiktok') return '<span class="letter">TT</span>';
  if (id === 'threads') return '<span class="letter">@</span>';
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
function openIDB() {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve, reject) => {
    try { if (!window.indexedDB) { reject(new Error('no idb')); return; } const req = indexedDB.open('zgames-workdesk-mirror-v1', 1);
      req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv'); };
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error || new Error('idb open failed')); } catch (e) { reject(e); }
  }).catch(e => { idbPromise = null; throw e; }); return idbPromise;
}
async function idbGet(key) { try { const db = await openIDB(); return await new Promise((res, rej) => { const tx = db.transaction('kv', 'readonly'); const rq = tx.objectStore('kv').get(key); rq.onsuccess = () => res(rq.result == null ? null : rq.result); rq.onerror = () => rej(rq.error); }); } catch (e) { return null; } }
async function idbSet(key, val) { try { const db = await openIDB(); await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(val, key); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); return true; } catch (e) { return false; } }
let autoBackupTimer = null;
function saveState() {
  if (!data) return;
  state.updatedAt = new Date().toISOString();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  idbSet('state', state);
  if (typeof searchIndexCache !== 'undefined') searchIndexCache = null;
  try { createSnapshot('автосохранение'); } catch (e) {}
  try { if (syncChannel) syncChannel.postMessage({ type: 'state', from: TAB_ID, updatedAt: state.updatedAt }); } catch (e) {}
}
function blankState() { return { checks: {}, calendar: {}, film: {}, pr: {}, notes: null, customLists: [], extraItems: {}, theme: 'dark', itemOverrides: {}, customItems: [], deletedItems: {}, calendarCustom: [], deletedCalendar: {}, checklistMeta: {}, checkEdits: {}, checkDeleted: {}, deletedLists: {}, collections: {}, filmMeta: {}, settings: { autoRepeat: true, focusOverdue: true, focusPublications: true, focusChecklist: true }, activity: [], updatedAt: '' }; }
function normalizeState(raw) {
  const st = Object.assign(blankState(), raw && typeof raw === 'object' ? raw : {});
  st.settings = Object.assign(blankState().settings, (raw && raw.settings) || {});
  ['checks', 'calendar', 'film', 'pr', 'itemOverrides', 'deletedItems', 'deletedCalendar', 'checklistMeta', 'checkEdits', 'checkDeleted', 'deletedLists', 'collections', 'filmMeta', 'extraItems'].forEach(k => { if (!st[k] || typeof st[k] !== 'object' || Array.isArray(st[k])) st[k] = {}; });
  ['customItems', 'calendarCustom', 'customLists', 'activity'].forEach(k => { if (!Array.isArray(st[k])) st[k] = []; });
  if (st.notes !== null && typeof st.notes !== 'object') st.notes = null;
  if (st.theme !== 'light') st.theme = 'dark';
  if (!st.updatedAt) st.updatedAt = '';
  return st;
}
function readState() {
  try { const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); if (raw && typeof raw === 'object') return normalizeState(raw); } catch (e) {}
  return blankState();
}
function getBackups() { try { const a = JSON.parse(localStorage.getItem(BACKUP_KEY) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.id && x.state) : []; } catch (e) { return []; } }
function persistBackups(list) {
  let keep = (list || []).slice(0, 24);
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(keep)); } catch (e) { keep = keep.slice(0, 8); try { localStorage.setItem(BACKUP_KEY, JSON.stringify(keep)); } catch (err) {} }
  idbSet('backups', keep);
}
function createSnapshot(reason, force) {
  if (!data) return null;
  let cur; try { cur = JSON.stringify(state); } catch (e) { return null; }
  const list = getBackups();
  if (!force && list[0] && (JSON.stringify(list[0].state) === cur || Date.now() - new Date(list[0].at).getTime() < 45000)) return null;
  const snap = { id: 'bk-' + Date.now() + '-' + Math.floor(Math.random() * 900 + 100), at: new Date().toISOString(), reason: reason || 'автосохранение', state: JSON.parse(cur) };
  list.unshift(snap); persistBackups(list); return snap;
}
function formatBackupTime(iso) { try { return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso || ''; } }
let state = readState();
let data = null;
let vaultObj = null;
let currentView = 'overview';
let ui = { cal: { week: 'all', type: 'all', status: 'all', search: '' }, notes: { search: '', selectedId: null, justCreated: false }, media: { search: '' }, channels: { type: 'all', priority: 'all', search: '' }, docs: { search: '', folder: 'all' }, checklistId: 'release', searchIndex: 0, searchResults: [], boards: { current: 'tasks', view: { tasks: 'status', plans: 'status', events: 'status' }, dateField: { tasks: 'dueDate', plans: 'date', events: 'date' }, search: '', priority: 'all' } };
async function hydrateFromIDB() {
  try {
    const remote = await idbGet('state'); let saved = getBackups(); const rb = await idbGet('backups');
    if (Array.isArray(rb) && rb.length) { const map = new Map(); [...saved, ...rb].forEach(b => { if (b && b.id && b.state && !map.has(b.id)) map.set(b.id, b); }); saved = [...map.values()].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 24); }
    if (saved.length) persistBackups(saved);
    if (remote && typeof remote === 'object') {
      const localAt = state.updatedAt || ''; const remoteAt = remote.updatedAt || '';
      if (!localAt || (remoteAt && remoteAt > localAt)) { state = normalizeState(remote); applyTheme(state.theme || 'dark'); try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {} renderChrome(); renderView(); toast('Восстановлены последние изменения из локального зеркала'); }
      else idbSet('state', state);
    }
    if (!remote || ((state.updatedAt || '') && (state.updatedAt || '') >= (remote.updatedAt || ''))) idbSet('state', state);
    if (!getBackups().length) createSnapshot('старт', true);
  } catch (e) {}
}
function syncFromOtherTab(source) {
  if (!data) return; let raw; try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { return; }
  if (!raw || typeof raw !== 'object') return; const incAt = raw.updatedAt || '';
  if (incAt && incAt === (state.updatedAt || '')) return; if (incAt && state.updatedAt && incAt < state.updatedAt) return;
  state = normalizeState(raw); applyTheme(state.theme || 'dark'); renderChrome(); renderView();
  const now = Date.now(); if (!syncFromOtherTab._last || now - syncFromOtherTab._last > 1500) { syncFromOtherTab._last = now; toast('Синхронизировано с другой вкладкой'); }
}
function setupSync() {
  window.addEventListener('storage', e => { if (!data) return; if (e.key === STORAGE_KEY || e.key === null) syncFromOtherTab('storage'); else if (e.key === BACKUP_KEY && currentView === 'settings') renderView(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && data) syncFromOtherTab('visibility'); });
  window.addEventListener('focus', () => { if (data) syncFromOtherTab('focus'); });
  try { syncChannel = new BroadcastChannel(SYNC_CHANNEL); syncChannel.onmessage = ev => { if (ev.data && ev.data.type === 'state' && ev.data.from !== TAB_ID) syncFromOtherTab('broadcast'); }; } catch (e) {}
}


const VIEW_META = {
  overview: { title: 'Обзор', eyebrow: 'РАБОЧИЙ СТОЛ', icon: 'grid' },
  boards: { title: 'Доски', eyebrow: 'ЗАДАЧИ · ПЛАНЫ · СОБЫТИЯ', icon: 'columns' },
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
  { id: 'boards', label: 'Доски', icon: 'columns' },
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
  hydrateFromIDB();
  setTimeout(function () { if (currentView === 'publications') studioRefresh(false); }, 60);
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
  return { stage: s.stage || item.stage || item.initialStage || 'planned', url: s.url !== undefined ? s.url : (item.url || ''), note: s.note !== undefined ? s.note : (item.notes || '') };
}
function setCalState(id, patch) {
  const cur = Object.assign({}, state.calendar[id] || {});
  Object.assign(cur, patch); state.calendar[id] = cur; saveState();
}
function filmState(part) {
  const key = typeof part === 'string' ? part : part.id;
  if (!state.film) state.film = {};
  const s = state.film[key] || {};
  return { youtube: !!s.youtube, vk: !!s.vk, instagram: !!s.instagram, telegram: !!s.telegram };
}
function setFilmState(id, patch) {
  if (!state.film) state.film = {};
  const cur = Object.assign({}, state.film[id] || {});
  Object.assign(cur, patch); state.film[id] = cur; saveState();
}
function filmDoneCount(part) { const s = filmState(part); return FILM_PLATFORMS.reduce((a, p) => a + (s[p.id] ? 1 : 0), 0); }
function filmTotalDone() { return getFilmParts().reduce((a, p) => a + filmDoneCount(p), 0); }
function getNotes() {
  if (!Array.isArray(state.notes)) return data.notes.map(n => Object.assign({}, n, { tags: (n.tags || []).slice() }));
  return state.notes;
}
function ensureNotes() {
  if (!Array.isArray(state.notes)) state.notes = data.notes.map(n => Object.assign({}, n, { tags: (n.tags || []).slice() }));
  return state.notes;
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

/* ---------- planner / editable collections helpers ---------- */
const COLLECTION_MAP = { channels: 'channels', published: 'published', prWave: 'prWave', prDirectory: 'prDirectory', prArticles: 'prArticles', filmParts: 'filmParts' };
function baseCollection(kind) { return data[COLLECTION_MAP[kind]] || []; }
function getColl(kind) { const c = state.collections && state.collections[kind]; return Array.isArray(c) ? c : baseCollection(kind); }
function ensureColl(kind) {
  if (!state.collections || typeof state.collections !== 'object') state.collections = {};
  if (!Array.isArray(state.collections[kind])) state.collections[kind] = JSON.parse(JSON.stringify(baseCollection(kind)));
  return state.collections[kind];
}
function saveColl(kind) { saveState(); searchIndexCache = null; }
function getFilmParts() { return getColl('filmParts'); }
function addDays(ymd, days) { if (!ymd) return ''; const d = parseYmd(ymd); d.setDate(d.getDate() + days); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function diffDays(a, b) { return Math.round((parseYmd(a) - parseYmd(b)) / 86400000); }
function weekForDate(date) { if (!date) return ''; const diff = diffDays(date, '2026-12-22'); if (diff < 0) return 'W0'; return 'W' + (Math.floor(diff / 7) + 1); }
function allCalendar() {
  const base = data['calendar'] || []; const del = state.deletedCalendar || {}; const out = [];
  base.forEach(b => { if (del[b.id]) return; const ov = (state.calendar || {})[b.id] || {}; out.push(Object.assign({}, b, ov)); });
  (state.calendarCustom || []).forEach(c => { const ov = (state.calendar || {})[c.id] || {}; out.push(Object.assign({}, c, ov)); });
  return out.map(it => {
    const w = weekForDate(it.date); if (w) it.week = w;
    if (!Array.isArray(it.platforms)) it.platforms = String(it.platforms || '').split(/[;,]/).map(x => x.trim()).filter(Boolean);
    it.stage = it.stage || it.initialStage || 'planned';
    it.caption = it.caption || ''; it.body = it.body || '';
    return it;
  });
}
function updateCalendarItem(id, patch) {
  const exists = (data['calendar'] || []).some(x => x.id === id) || (state.calendarCustom || []).some(x => x.id === id);
  if (!exists) return;
  if (!state.calendar) state.calendar = {}; state.calendar[id] = Object.assign({}, state.calendar[id] || {}, patch);
  saveState();
}
function createCalendarItem(fields) {
  const tk = todayKey(); const now = new Date().toISOString(); const id = 'cal-' + Date.now();
  const item = Object.assign({ id, date: tk, timeMsk: '12:00', type: 'Reel', pillar: 'A Правила', title: 'Новый вертикальный ролик', format: 'Вертикальное видео 9:16, 1080×1920', durationSec: '20', platforms: ['Instagram Reels', 'VK Клипы', 'YouTube Shorts', 'Telegram', 'TikTok', 'Threads'], source: '', cta: '', initialStatus: '', initialStage: 'planned', stage: 'planned', notes: '', body: '', caption: '', contentDoc: '04_Content/reels_scripts.md', url: '', createdAt: now, updatedAt: now }, fields || {});
  if (!Array.isArray(state.calendarCustom)) state.calendarCustom = [];
  state.calendarCustom.push(item); saveState(); return item;
}
function deleteCalendarItem(id) {
  if ((data['calendar'] || []).some(x => x.id === id)) { if (!state.deletedCalendar) state.deletedCalendar = {}; state.deletedCalendar[id] = true; if (state.calendar) delete state.calendar[id]; }
  else { state.calendarCustom = (state.calendarCustom || []).filter(x => x.id !== id); if (state.calendar) delete state.calendar[id]; }
  saveState();
}
function duplicateCalendarItem(id) {
  const src = allCalendar().find(x => x.id === id); if (!src) return null;
  const now = new Date().toISOString(); const copy = JSON.parse(JSON.stringify(src));
  copy.id = 'cal-' + Date.now(); copy.title = src.title + ' (копия)'; copy.stage = 'planned'; copy.initialStage = 'planned'; copy.initialStatus = ''; copy.url = ''; copy.createdAt = now; copy.updatedAt = now;
  if (!Array.isArray(state.calendarCustom)) state.calendarCustom = [];
  state.calendarCustom.push(copy); saveState(); return copy;
}
function postponeCalendar(id, days) {
  const it = allCalendar().find(x => x.id === id); if (!it) return;
  const d = addDays(it.date || todayKey(), days); updateCalendarItem(id, { date: d });
  logActivity('Публикация «' + it.title + '» перенесена на ' + formatCalDate(d), 'move'); saveState(); return d;
}
function logActivity(text, kind) { if (!Array.isArray(state.activity)) state.activity = []; state.activity.unshift({ at: new Date().toISOString(), text: String(text || ''), kind: kind || 'auto' }); if (state.activity.length > 60) state.activity.length = 60; }
function updateChecklistItemFields(itemId, patch) { if (!state.checkEdits) state.checkEdits = {}; state.checkEdits[itemId] = Object.assign({}, state.checkEdits[itemId] || {}, patch); saveState(); }
function deleteChecklistItemById(itemId) { if (!state.checkDeleted) state.checkDeleted = {}; state.checkDeleted[itemId] = true; delete state.checks[itemId]; saveState(); }
function updateChecklistMeta(listId, patch) { if (!state.checklistMeta) state.checklistMeta = {}; state.checklistMeta[listId] = Object.assign({}, state.checklistMeta[listId] || {}, patch); saveState(); }
function deleteChecklistById(listId) { if (!state.deletedLists) state.deletedLists = {}; state.deletedLists[listId] = true; saveState(); }
function getChecklists() {
  const deletedLists = state.deletedLists || {}; const meta = state.checklistMeta || {}; const edits = state.checkEdits || {}; const delItems = state.checkDeleted || {};
  const applyEdits = (raw) => {
    if (!raw || delItems[raw.id]) return null;
    const e = edits[raw.id] || {};
    return Object.assign({}, raw, { text: e.text !== undefined ? e.text : raw.text, hint: e.hint !== undefined ? e.hint : raw.hint, dueDate: e.dueDate !== undefined ? e.dueDate : (raw.dueDate || '') });
  };
  const out = [];
  (data.checklists || []).forEach(c => {
    if (deletedLists[c.id]) return; const m = meta[c.id] || {};
    const base = (c.items || []).map(applyEdits).filter(Boolean);
    const extra = ((state.extraItems || {})[c.id] || []).map(applyEdits).filter(Boolean);
    out.push(Object.assign({}, c, { title: m.title !== undefined ? m.title : c.title, description: m.description !== undefined ? m.description : c.description, icon: m.icon || c.icon, items: base.concat(extra), custom: false }));
  });
  (state.customLists || []).forEach(l => {
    if (deletedLists[l.id]) return; const m = meta[l.id] || {};
    const items = (l.items || []).map(applyEdits).filter(Boolean);
    out.push(Object.assign({}, l, { title: m.title !== undefined ? m.title : l.title, description: m.description !== undefined ? m.description : (l.description || 'Пользовательский чек-лист'), icon: m.icon || l.icon || 'check', items, custom: true }));
  });
  return out;
}

/* ---------- planner boards / automation ---------- */
const BOARD_DEFS = {
  tasks: { key: 'tasks', type: 'task', title: 'Задачи', singular: 'Задача', icon: 'checks', accent: 'teal', defaultDateField: 'dueDate', dateFields: [{ id: 'dueDate', label: 'Срок' }, { id: 'date', label: 'Плановая дата' }], desc: 'Личные дела и шаги. Перетаскивай по статусам или по датам; выполняй и повторяй.' },
  plans: { key: 'plans', type: 'plan', title: 'Планы', singular: 'План', icon: 'flag', accent: 'orange', defaultDateField: 'date', dateFields: [{ id: 'date', label: 'Плановая дата' }, { id: 'dueDate', label: 'Дедлайн' }], desc: 'Публикации, запуски и инициативы. Плановая дата и дедлайн редактируются; статусы — от идеи до выполнения.' },
  events: { key: 'events', type: 'event', title: 'События', singular: 'Событие', icon: 'calendar', accent: 'pink', defaultDateField: 'date', dateFields: [{ id: 'date', label: 'Дата события' }, { id: 'dueDate', label: 'Дедлайн' }], desc: 'Встречи, отчёты, проверки и напоминания. Повторяющиеся события сами переезжают на следующую дату.' }
};
const BOARD_ORDER = ['tasks', 'plans', 'events'];
const STATUS_DEFS = {
  task: [
    { id: 'todo', label: 'К выполнению', tone: 'muted', terminal: false },
    { id: 'doing', label: 'В работе', tone: 'blue', terminal: false },
    { id: 'waiting', label: 'Ждёт', tone: 'orange', terminal: false },
    { id: 'done', label: 'Готово', tone: 'green', terminal: true }
  ],
  plan: [
    { id: 'idea', label: 'Идея', tone: 'violet', terminal: false },
    { id: 'doing', label: 'В работе', tone: 'blue', terminal: false },
    { id: 'ready', label: 'Готово к запуску', tone: 'teal', terminal: false },
    { id: 'scheduled', label: 'Запланировано', tone: 'orange', terminal: false },
    { id: 'done', label: 'Выполнено', tone: 'green', terminal: true },
    { id: 'paused', label: 'Пауза', tone: 'muted', terminal: false }
  ],
  event: [
    { id: 'planned', label: 'Запланировано', tone: 'muted', terminal: false },
    { id: 'confirmed', label: 'Подтверждено', tone: 'blue', terminal: false },
    { id: 'done', label: 'Проведено', tone: 'green', terminal: true },
    { id: 'cancelled', label: 'Отменено', tone: 'red', terminal: true }
  ]
};
const PRIORITIES = {
  urgent: { label: 'Срочно', tone: 'red', rank: 0, pill: 'pill-red' },
  high: { label: 'Высокий', tone: 'orange', rank: 1, pill: 'pill-orange' },
  medium: { label: 'Средний', tone: 'blue', rank: 2, pill: 'pill-blue' },
  low: { label: 'Низкий', tone: 'muted', rank: 3, pill: '' }
};
const RECURRENCES = {
  none: { label: 'Не повторять' },
  daily: { label: 'Каждый день' },
  weekdays: { label: 'По будням' },
  weekly: { label: 'Каждую неделю' },
  monthly: { label: 'Каждый месяц' }
};
function ymdOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function statusList(type) { return STATUS_DEFS[type] || STATUS_DEFS.task; }
function firstStatus(type) { return statusList(type)[0].id; }
function statusInfo(type, status) { return statusList(type).find(s => s.id === status) || statusList(type)[0]; }
function isTerminalStatus(type, status) { const s = statusList(type).find(x => x.id === status); return !!(s && s.terminal); }
function typeLabel(type) { return type === 'plan' ? 'План' : type === 'event' ? 'Событие' : 'Задача'; }
function priorityInfo(p) { return PRIORITIES[p] || PRIORITIES.medium; }
function recurrenceLabel(r) { return (RECURRENCES[r] || RECURRENCES.none).label; }
function boardOfType(type) { return type === 'plan' ? 'plans' : type === 'event' ? 'events' : 'tasks'; }
function newItemId(type) { return type + '-' + Date.now() + '-' + Math.floor(Math.random() * 900 + 100); }
function getItems() {
  const base = (data['workspace'] && data['workspace'].items) || []; const over = state.itemOverrides || {}; const del = state.deletedItems || {}; const out = [];
  base.forEach(b => { if (del[b.id]) return; const ov = over[b.id] || {}; out.push(Object.assign({}, b, ov, { tags: Array.isArray(ov.tags) ? ov.tags : (b.tags || []) })); });
  (state.customItems || []).forEach(c => out.push(Object.assign({}, c, { tags: c.tags || [] })));
  return out;
}
function findItem(id) { return getItems().find(x => x.id === id) || null; }
function normCardTitle(s) { return String(s || '').toLowerCase().replace(/[«»"'`“”„]/g, '').replace(/\s+/g, ' ').trim(); }
function findDuplicateItem(title, type, excludeId) { const key = normCardTitle(title); if (!key) return null; return getItems().find(x => x.id !== excludeId && (!type || x.type === type) && normCardTitle(x.title) === key) || null; }
function findDuplicateAnywhere(title, excludeId) { const key = normCardTitle(title); if (!key) return null; return getItems().find(x => x.id !== excludeId && normCardTitle(x.title) === key) || null; }
function convertTargets(type) { return type === 'event' ? ['task', 'plan'] : type === 'plan' ? ['task'] : []; }
const CONVERT_STATUS = {
  'event>task': { planned: 'todo', confirmed: 'todo', done: 'done', cancelled: 'todo' },
  'event>plan': { planned: 'scheduled', confirmed: 'scheduled', done: 'done', cancelled: 'paused' },
  'plan>task': { idea: 'todo', doing: 'doing', ready: 'todo', scheduled: 'todo', done: 'done', paused: 'waiting' }
};
function convertItem(id, targetType) {
  const it = findItem(id); if (!it) return null;
  if (it.type === targetType) return it;
  if (!convertTargets(it.type).includes(targetType)) { toast('Перенос из «' + typeLabel(it.type) + '» в «' + typeLabel(targetType) + '» не предусмотрен', 'error'); return null; }
  const dup = findDuplicateItem(it.title, targetType, it.id);
  if (dup) { ui.boards.current = boardOfType(targetType); if (currentView === 'boards') rerender(true); else navigate('boards'); toast('В разделе «' + BOARD_DEFS[boardOfType(targetType)].title + '» уже есть «' + dup.title + '» — дубль не создаём', 'error'); return null; }
  const now = new Date().toISOString(); const map = CONVERT_STATUS[it.type + '>' + targetType] || {}; let status = map[it.status] || firstStatus(targetType);
  if (!statusList(targetType).some(x => x.id === status)) status = firstStatus(targetType);
  const patch = { type: targetType, status, convertedFrom: it.type, convertedAt: now, completedAt: isTerminalStatus(targetType, status) ? (it.completedAt || now) : '' };
  updateItem(id, patch);
  logActivity('Перенос: «' + it.title + '» · ' + typeLabel(it.type) + ' → ' + typeLabel(targetType), 'move'); saveState();
  closeModalInternal(); ui.boards.current = boardOfType(targetType); ui.boards.search = ''; ui.boards.priority = 'all';
  if (currentView === 'boards') rerender(true); else navigate('boards');
  toast('«' + it.title + '» перенесена в «' + BOARD_DEFS[boardOfType(targetType)].title + '»'); return findItem(id);
}

function updateItem(id, patch) {
  if (!id) return;
  const now = new Date().toISOString(); const p = Object.assign({ updatedAt: now }, patch || {});
  const isBase = ((data['workspace'] && data['workspace'].items) || []).some(x => x.id === id);
  if (isBase) { if (!state.itemOverrides) state.itemOverrides = {}; state.itemOverrides[id] = Object.assign({}, state.itemOverrides[id] || {}, p); }
  else { const idx = (state.customItems || []).findIndex(x => x.id === id); if (idx >= 0) Object.assign(state.customItems[idx], p); }
  saveState();
}
function saveCustomItem(item) {
  if (!Array.isArray(state.customItems)) state.customItems = [];
  const idx = state.customItems.findIndex(x => x.id === item.id);
  if (idx >= 0) state.customItems[idx] = item; else state.customItems.push(item);
  saveState();
}
function createItem(fields) {
  const now = new Date().toISOString(); const type = fields.type || 'task';
  const item = Object.assign({ id: newItemId(type), type, title: 'Без названия', status: firstStatus(type), date: '', dueDate: '', time: '', priority: 'medium', recurrence: 'none', tags: [], note: '', pinned: false, link: '', createdAt: now, updatedAt: now, completedAt: '' }, fields || {});
  if (!statusList(type).some(s => s.id === item.status)) item.status = firstStatus(type);
  if (!PRIORITIES[item.priority]) item.priority = 'medium';
  if (!RECURRENCES[item.recurrence]) item.recurrence = 'none';
  if (!Array.isArray(item.tags)) item.tags = String(item.tags || '').split(',').map(x => x.trim()).filter(Boolean);
  if (isTerminalStatus(type, item.status) && !item.completedAt) item.completedAt = now;
  saveCustomItem(item); return item;
}
function deleteItemRaw(id) {
  const isBase = ((data['workspace'] && data['workspace'].items) || []).some(x => x.id === id);
  if (isBase) { if (!state.deletedItems) state.deletedItems = {}; state.deletedItems[id] = true; if (state.itemOverrides) delete state.itemOverrides[id]; }
  else state.customItems = (state.customItems || []).filter(x => x.id !== id);
  saveState();
}
function itemTargetDate(it) { return it.dueDate || it.date || ''; }
function isOverdueItem(it) {
  if (!it || isTerminalStatus(it.type, it.status)) return false;
  const target = itemTargetDate(it); return !!(target && target < todayKey());
}
function isTodayItem(it) { if (!it || isTerminalStatus(it.type, it.status)) return false; const tk = todayKey(); return it.date === tk || it.dueDate === tk; }
function overdueDays(it) { const t = itemTargetDate(it); return t ? Math.max(0, -diffDays(t, todayKey())) : 0; }
function nextRecurrenceDate(anchor, rec) {
  if (!anchor || !rec || rec === 'none') return '';
  const d = parseYmd(anchor);
  if (rec === 'daily') d.setDate(d.getDate() + 1);
  else if (rec === 'weekly') d.setDate(d.getDate() + 7);
  else if (rec === 'weekdays') { do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6); }
  else if (rec === 'monthly') { const day = d.getDate(); const m = d.getMonth(); d.setDate(1); d.setMonth(m + 1); const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, dim)); }
  else return '';
  return ymdOf(d);
}
function applyStatusChange(id, newStatus, silent) {
  const it = findItem(id); if (!it) return null;
  if (it.status === newStatus) return { item: it, changed: false };
  const oldLabel = statusInfo(it.type, it.status).label; const newLabel = statusInfo(it.type, newStatus).label;
  const now = new Date().toISOString(); const patch = { status: newStatus, updatedAt: now };
  const terminal = isTerminalStatus(it.type, newStatus);
  patch.completedAt = terminal ? now : '';
  let repeatNext = '';
  if (terminal && newStatus === 'done' && state.settings.autoRepeat !== false && it.recurrence && it.recurrence !== 'none') {
    const anchor = it.type === 'event' ? (it.date || it.dueDate) : (it.dueDate || it.date);
    const next = nextRecurrenceDate(anchor, it.recurrence);
    if (next) {
      patch.status = firstStatus(it.type); patch.completedAt = ''; patch.lastDoneAt = now;
      if (it.type === 'event') { if (it.date) patch.date = next; else patch.dueDate = next; if (it.dueDate && it.dueDate === anchor) patch.dueDate = next; }
      else { if (it.dueDate) patch.dueDate = next; else patch.date = next; if (it.date && it.date === anchor) patch.date = next; }
      repeatNext = next;
    }
  }
  updateItem(id, patch);
  if (repeatNext) {
    logActivity('Повтор: «' + it.title + '» → ' + formatCalDate(repeatNext), 'repeat'); saveState();
    if (!silent) toast('Повтор: «' + it.title + '» перенесено на ' + formatCalDate(repeatNext));
    return { item: findItem(id), repeatNext };
  }
  logActivity('Статус: «' + it.title + '» — ' + oldLabel + ' → ' + newLabel, 'status'); saveState();
  if (!silent) toast('«' + it.title + '» → ' + newLabel);
  return { item: findItem(id) };
}
function postponeItemById(id, days) {
  const it = findItem(id); if (!it) return '';
  const tk = todayKey(); const shift = y => y ? addDays(y, days) : ''; const patch = { pinned: false };
  if (it.type === 'event') {
    if (it.date) patch.date = shift(it.date); if (it.dueDate) patch.dueDate = shift(it.dueDate);
    if (!it.date && !it.dueDate) patch.date = addDays(tk, days);
  } else {
    if (it.dueDate) patch.dueDate = shift(it.dueDate); else if (it.date) patch.date = shift(it.date);
    if (it.date && it.date === tk) patch.date = shift(it.date);
    if (!it.dueDate && !it.date) patch.dueDate = addDays(tk, days);
  }
  updateItem(id, patch);
  const nd = patch.dueDate || patch.date || addDays(tk, days);
  logActivity('Перенос: «' + it.title + '» → ' + formatCalDate(nd), 'move'); saveState();
  return nd;
}
function moveItemDate(id, field, value) {
  const it = findItem(id); if (!it) return;
  const label = (BOARD_DEFS[boardOfType(it.type)].dateFields.find(f => f.id === field) || { label: 'Дата' }).label;
  updateItem(id, { [field]: value || '' });
  logActivity('Дата: «' + it.title + '» · ' + label + ' → ' + (value ? formatCalDate(value) : 'без даты'), 'move'); saveState();
}
function nextEventInfo() {
  const tk = todayKey();
  const ev = getItems().filter(x => x.type === 'event' && !isTerminalStatus('event', x.status) && x.date && x.date >= tk).sort((a, b) => (a.date + ' ' + (a.time || '99:99')).localeCompare(b.date + ' ' + (b.time || '99:99')));
  if (!ev.length) return null; return { item: ev[0], date: ev[0].date, time: ev[0].time || '' };
}
function parseQuickText(text) {
  let s = String(text || '').replace(/\s+/g, ' ').trim(); const out = { title: '', tags: [], priority: '', date: '', time: '' }; const tk = todayKey();
  const setYmd = y => { if (!out.date && y) out.date = y; };
  s = s.replace(/(^|\s)#([A-Za-zА-Яа-яЁё0-9_-]{2,})/g, (m, pre, tag) => { out.tags.push(tag); return pre; });
  s = s.replace(/(^|\s)!(срочно|высокий|важно|средний|низкий|1|2|3)(?=\s|$)/gi, (m, pre, p) => { const x = p.toLowerCase(); out.priority = (x === 'срочно' || x === '1') ? 'urgent' : (x === 'высокий' || x === 'важно' || x === '2') ? 'high' : x === 'средний' ? 'medium' : 'low'; return pre; });
  s = s.replace(/(^|\s)(?:в\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/i, (m, pre, h, mi) => { if (!out.time) out.time = pad2(Number(h)) + ':' + mi; return pre; });
  s = s.replace(/(^|\s)послезавтра(?=\s|$)/i, (m, pre) => { setYmd(addDays(tk, 2)); return pre; });
  s = s.replace(/(^|\s)завтра(?=\s|$)/i, (m, pre) => { setYmd(addDays(tk, 1)); return pre; });
  s = s.replace(/(^|\s)сегодня(?=\s|$)/i, (m, pre) => { setYmd(tk); return pre; });
  s = s.replace(/(^|\s)(?:через\s+)?\+?(\d{1,2})\s*(?:день|дня|дней|дн|д)(?=\s|$)/i, (m, pre, n) => { setYmd(addDays(tk, Math.min(365, Number(n)))); return pre; });
  s = s.replace(/(^|\s)(пн|вт|ср|чт|пт|сб|вс)(?=\s|$)/i, (m, pre, w) => { if (!out.date) { const map = { пн: 1, вт: 2, ср: 3, чт: 4, пт: 5, сб: 6, вс: 0 }; const d = new Date(); let delta = (map[w.toLowerCase()] - d.getDay() + 7) % 7; if (delta === 0) delta = 7; d.setDate(d.getDate() + delta); setYmd(ymdOf(d)); } return pre; });
  s = s.replace(/(^|\s)(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?=\s|$)/g, (m, pre, dd, mm, yy) => { if (!out.date && Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) { let y = yy ? (yy.length === 2 ? 2000 + Number(yy) : Number(yy)) : new Date().getFullYear(); const d = new Date(y, Number(mm) - 1, Number(dd)); if (!yy && d < new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) d.setFullYear(y + 1); setYmd(ymdOf(d)); } return pre; });
  out.title = s.replace(/\s+/g, ' ').trim();
  if (!out.priority) out.priority = 'medium';
  return out;
}
function quickCreate(boardKey, text, opts) {
  const parsed = parseQuickText(text); if (!parsed.title) return { error: 'Введи название' };
  const board = BOARD_DEFS[boardKey] || BOARD_DEFS.tasks; const tk = todayKey(); opts = opts || {};
  const dupQuick = findDuplicateAnywhere(parsed.title, '');
  if (dupQuick) return { error: 'Уже есть карточка «' + dupQuick.title + '» (' + typeLabel(dupQuick.type) + '). Открой её или перенеси кнопкой на доске — дубль не создаём.' };
  const fields = { type: board.type, title: parsed.title, status: opts.status || firstStatus(board.type), priority: parsed.priority || 'medium', tags: parsed.tags, time: parsed.time, date: '', dueDate: '', note: '' };
  if (boardKey === 'tasks') { const d = parsed.date || (opts.today ? tk : ''); if (d) { fields.dueDate = d; if (opts.today) fields.date = d; } }
  else if (boardKey === 'plans') { fields.date = parsed.date || (opts.today ? tk : ''); }
  else { fields.date = parsed.date || tk; }
  const item = createItem(fields);
  logActivity('Создано: ' + typeLabel(item.type) + ' «' + item.title + '»' + ((item.dueDate || item.date) ? ' · ' + formatCalDate(item.dueDate || item.date) : ''), 'create'); saveState();
  return { item };
}
function focusEntries() {
  const tk = todayKey(); const settings = state.settings || {}; const out = [];
  getItems().forEach(it => {
    if (isTerminalStatus(it.type, it.status)) return;
    const today = isTodayItem(it); const overdue = isOverdueItem(it); const pinned = !!it.pinned;
    if (!today && !overdue && !pinned) return;
    if (overdue && !today && !pinned && settings.focusOverdue === false) return;
    out.push({ kind: 'item', item: it, overdue, today, pinned });
  });
  if (settings.focusPublications !== false) allCalendar().forEach(c => { if (c.date === tk && c.stage !== 'published' && c.stage !== 'skipped') out.push({ kind: 'publication', cal: c, overdue: false, today: true }); });
  if (settings.focusChecklist !== false) getChecklists().forEach(l => (l.items || []).forEach(it => { if (it.dueDate && it.dueDate <= tk && !isChecked(it)) { if (it.dueDate < tk && settings.focusOverdue === false) return; out.push({ kind: 'check', list: l, item: it, overdue: it.dueDate < tk, today: it.dueDate === tk }); } }));
  const rank = e => { if (e.kind === 'item') return e.overdue ? 0 : (e.today ? 1 : 2); if (e.kind === 'check') return e.overdue ? 0.5 : 3; if (e.kind === 'publication') return 2.5; return 4; };
  out.sort((a, b) => { const ra = rank(a), rb = rank(b); if (ra !== rb) return ra - rb; const ta = a.kind === 'item' ? (a.item.time || '99:99') : a.kind === 'publication' ? (a.cal.timeMsk || '99:99') : '99:99'; const tb = b.kind === 'item' ? (b.item.time || '99:99') : b.kind === 'publication' ? (b.cal.timeMsk || '99:99') : '99:99'; return ta.localeCompare(tb); });
  return out;
}

/* ---------- navigation / chrome ---------- */
function navBadge(id) {
  if (id === 'publications') return String(allCalendar().length);
  if (id === 'channels') return String(getColl('channels').length + getColl('prDirectory').length);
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
  if (location.hash === '#/' + view) { currentView = view; renderView(); updateNavActive(); window.scrollTo(0, 0); if (currentView === 'publications') studioRefresh(false); }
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
  if (currentView === 'publications') studioRefresh(false);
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
  else if (currentView === 'boards') html = viewBoards();
  else if (currentView === 'publications') html = viewPublications();
  else if (currentView === 'checklists') html = viewChecklists();
  else if (currentView === 'notes') html = viewNotes();
  else if (currentView === 'media') html = viewMedia();
  else if (currentView === 'channels') html = viewChannels();
  else if (currentView === 'docs') html = viewDocs();
  else html = viewSettings();
  $('#view').innerHTML = html;
  renderNav();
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
  return { label: 'Видео', cls: 'reel' };
}
function upcomingItems(n) {
  const all = allCalendar().slice().sort((a, b) => (a.date + ' ' + a.timeMsk).localeCompare(b.date + ' ' + b.timeMsk));
  const tk = todayKey(); const future = all.filter(x => x.date >= tk);
  return (future.length ? future : all).slice(0, n);
}
function calCounts() {
  let published = 0, ready = 0, todo = 0;
  allCalendar().forEach(item => { const s = calState(item).stage; if (s === 'published') published++; else if (s === 'ready') ready++; else if (s !== 'skipped') todo++; });
  return { published, ready, todo, total: allCalendar().length };
}
function kpiCard(k) {
  const iconMap = { rustore: 'store', instagram: 'instagram', pr: 'globe', release: 'rocket' };
  return `<button class="kpi ${esc(k.accent)}" type="button" data-nav="${esc(k.view)}"><div class="kpi-top"><span class="kpi-label">${esc(k.label)}</span><span class="kpi-ico">${ic(iconMap[k.id] || 'grid')}</span></div><div class="kpi-value"><span>${esc(k.value)}</span>${k.unit ? '<span class="kpi-unit">' + esc(k.unit) + '</span>' : ''}</div><div class="kpi-sub">${esc(k.sub)}</div><span class="kpi-arrow">${ic('arrowUpRight')}</span></button>`;
}
function eventWhenLabel(date, time) {
  const tk = todayKey(); const base = date === tk ? 'сегодня' : date === addDays(tk, 1) ? 'завтра' : formatCalDate(date);
  return base + (time ? ' · ' + time : '');
}
function overviewUpRow(item) {
  const d = formatCalDay(item.date); const st = STAGES[calState(item).stage] || STAGES.planned; const ti = typeInfo(item.type);
  const isToday = item.date === todayKey();
  return `<button class="up-row" type="button" data-calendar-id="${attr(item.id)}"><span class="up-date"><b>${d.day}</b><span>${d.month}</span></span><span class="up-body"><div class="up-title">${esc(item.title)}</div><div class="up-meta"><span class="type-badge ${ti.cls}">${esc(ti.label)}</span><span>${esc(item.timeMsk)} МСК</span><span class="dot-sep"></span><span class="pill pill-${st.tone}">${esc(st.label)}</span>${isToday ? '<span class="up-today">сегодня</span>' : ''}</div></span><span class="up-arrow">${ic('right')}</span></button>`;
}
function todayItemHtml(e) {
  const tk = todayKey();
  if (e.kind === 'item') {
    const it = e.item; const pr = priorityInfo(it.priority); const st = statusInfo(it.type, it.status); const target = itemTargetDate(it);
    const badges = [];
    if (e.overdue) badges.push('<span class="pill pill-red">' + ic('alert') + ' просрочено' + (overdueDays(it) ? ' · ' + overdueDays(it) + ' дн.' : '') + '</span>');
    if (it.pinned && !e.today) badges.push('<span class="pill pill-orange">' + ic('pin') + ' закреплено</span>');
    if (it.time) badges.push('<span class="pill">' + ic('clock') + ' ' + esc(it.time) + '</span>');
    if (it.recurrence && it.recurrence !== 'none') badges.push('<span class="pill pill-violet">' + ic('repeat') + ' ' + esc(recurrenceLabel(it.recurrence)) + '</span>');
    (it.tags || []).slice(0, 3).forEach(t => badges.push('<span class="ktag">#' + esc(t) + '</span>'));
    const dateHint = !e.today && target ? 'закреплено на ' + formatCalDate(target) : e.overdue && target ? 'срок был ' + formatCalDate(target) : '';
    return `<div class="today-item ${e.overdue ? 'is-overdue' : ''} ${it.pinned ? 'is-pinned' : ''}">
      <button class="today-check" type="button" data-action="focus-done" data-item-id="${attr(it.id)}" title="Выполнить" aria-label="Выполнить">${ic('check')}</button>
      <div class="today-main">
        <div class="today-title">${esc(it.title)}</div>
        <div class="today-meta"><span class="today-type t-${it.type}">${typeLabel(it.type)}</span><span class="pill pill-${esc(st.tone)}">${esc(st.label)}</span><span class="pill ${pr.pill}">${pr.label}</span>${badges.join('')}${dateHint ? '<span class="today-date">' + esc(dateHint) + '</span>' : ''}</div>
        ${it.note ? '<div class="today-desc">' + esc(trunc(it.note, 170)) + '</div>' : ''}
      </div>
      <div class="today-actions">
        <button class="today-act" type="button" data-action="postpone-item" data-item-id="${attr(it.id)}" data-days="1" title="Перенести на завтра и убрать из фокуса">+1д</button>
        <button class="today-act" type="button" data-action="edit-item" data-item-id="${attr(it.id)}" title="Редактировать">${ic('edit')}</button>
        <button class="today-act danger" type="button" data-action="delete-item" data-item-id="${attr(it.id)}" title="Удалить">${ic('trash')}</button>
      </div>
    </div>`;
  }
  if (e.kind === 'publication') {
    const c = e.cal; const ti = typeInfo(c.type); const st = STAGES[c.stage] || STAGES.planned;
    return `<div class="today-item today-derived">
      <span class="today-derived-ico pub">${ic('send')}</span>
      <div class="today-main">
        <div class="today-title">${esc(c.title)}</div>
        <div class="today-meta"><span class="today-type">Публикация на сегодня</span><span class="pill pill-${st.tone}">${esc(st.label)}</span><span class="type-badge ${ti.cls}">${ti.label}</span><span class="today-date">${esc(c.id)} · ${esc(c.timeMsk)} МСК · ${esc(c.platforms.slice(0, 3).join(' / '))}</span></div>
      </div>
      <div class="today-actions">
        <button class="today-act" type="button" data-action="postpone-calendar" data-id="${attr(c.id)}" data-days="1" title="Перенести публикацию на завтра">+1д</button>
        <button class="today-act" type="button" data-action="edit-calendar" data-id="${attr(c.id)}" title="Открыть и отредактировать">${ic('edit')}</button>
        <button class="today-act" type="button" data-action="focus-done-calendar" data-id="${attr(c.id)}" title="Отметить опубликованной">${ic('check')}</button>
      </div>
    </div>`;
  }
  if (e.kind === 'check') {
    const it = e.item; const l = e.list;
    return `<div class="today-item today-derived ${e.overdue ? 'is-overdue' : ''}">
      <span class="today-derived-ico check">${ic('checks')}</span>
      <div class="today-main">
        <div class="today-title">${esc(it.text)}</div>
        <div class="today-meta"><span class="today-type">Шаг чек-листа</span><span class="today-date">${esc(l.title)} · срок ${formatCalDate(it.dueDate)}${e.overdue ? ' · просрочено' : ''}</span></div>
      </div>
      <div class="today-actions">
        <button class="today-act" type="button" data-action="postpone-check" data-checklist-id="${attr(l.id)}" data-item-id="${attr(it.id)}" data-days="1" title="Перенести срок на завтра">+1д</button>
        <button class="today-act" type="button" data-action="edit-check-item" data-checklist-id="${attr(l.id)}" data-item-id="${attr(it.id)}" title="Редактировать шаг">${ic('edit')}</button>
        <button class="today-act" type="button" data-action="focus-done-check" data-checklist-id="${attr(l.id)}" data-item-id="${attr(it.id)}" title="Отметить выполненным">${ic('check')}</button>
      </div>
    </div>`;
  }
  return '';
}
function viewOverview() {
  const now = new Date(); const tk = todayKey(); const rem = nextEventInfo();
  const entries = focusEntries();
  const counts = { overdue: entries.filter(e => e.overdue).length, today: entries.filter(e => e.kind === 'item' && e.today).length, pub: entries.filter(e => e.kind === 'publication').length, check: entries.filter(e => e.kind === 'check').length };
  const activeItems = getItems().filter(i => !isTerminalStatus(i.type, i.status));
  const nextEventHtml = rem ? `<section class="side-panel reminder-card">
      <div class="panel-head"><span class="panel-title">${ic('calendar')} Ближайшее событие</span><button class="sec-link" type="button" data-action="edit-item" data-item-id="${attr(rem.item.id)}">${ic('edit')} Изменить</button></div>
      <div class="reminder-date-row"><span class="reminder-day">${pad2(parseYmd(rem.date).getDate())}</span><span class="reminder-month">${MONTHS_SHORT[parseYmd(rem.date).getMonth()]}</span><span class="reminder-time">${esc(rem.time || '—')}</span></div>
      <div class="reminder-title">${esc(rem.item.title)}</div>
      <div class="reminder-note">${esc(rem.item.note || 'Без заметки')}</div>
      <div class="reminder-count">${ic('clock')} ${esc(eventWhenLabel(rem.date, rem.time))} · ${reminderCountdown(rem.date + 'T' + (rem.time || '09:00') + ':00')}</div>
    </section>` : `<section class="side-panel panel"><div class="panel-head"><span class="panel-title">${ic('calendar')} Ближайшее событие</span></div><div class="reminder-note" style="margin-bottom:10px">Событий впереди нет. Добавь встречу, отчёт или напоминание — оно попадёт в фокус и календарь.</div><button class="btn btn-soft btn-sm" type="button" data-action="new-item" data-item-type="event">${ic('plus')} Добавить событие</button></section>`;
  const up = upcomingItems(6);
  const upHtml = up.map(overviewUpRow).join('');
  const kpis = data.kpis.map(kpiCard).join('');
  const notes = getNotes().slice().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 3);
  const rel = getChecklists().find(c => c.id === 'release') || data.checklists.find(c => c.id === 'release');
  const relProg = rel ? checklistProgress(rel) : { done: 0, total: 0, pct: 0 };
  const filmParts = getFilmParts(); const filmDone = filmTotalDone(); const filmMax = Math.max(1, filmParts.length * 4); const filmPct = Math.round(filmDone / filmMax * 100);
  const quickIds = ['rustore', 'site', 'landing', 'instagram', 'vk'];
  const allChannels = getColl('channels');
  const quick = quickIds.map(id => allChannels.find(c => c.id === id)).filter(Boolean).map(c => `<a class="quick-link" href="${attr(c.url)}" target="_blank" rel="noopener noreferrer"><span class="quick-ico" style="--qc:${esc(c.accent)}">${iconForChannel(c.icon || c.id)}</span><span class="quick-body"><span class="quick-name">${esc(c.name)}</span><span class="quick-url">${esc(c.handle)}</span></span><span class="quick-arrow">${ic('arrowUpRight')}</span></a>`).join('');
  const recentNotes = notes.map(n => `<button class="recent-note" type="button" data-open-note="${attr(n.id)}"><span class="recent-note-dot"></span><span class="recent-note-body"><span class="recent-note-title">${esc(n.title)}</span><span class="recent-note-snip">${esc((n.body || '').replace(/\n/g, ' '))}</span></span></button>`).join('');
  const focusHtml = entries.length ? entries.map(todayItemHtml).join('') : `<div class="today-empty"><span class="today-empty-ico">${ic('check')}</span><strong>На сегодня в фокусе пусто</strong><p>Добавь дело в поле выше — оно появится здесь и на доске «Задачи». Или закрепи карточку, чтобы она была в фокусе постоянно.</p></div>`;
  return `
  <section class="hero">
    <div class="hero-copy">
      <div class="eyebrow">${greeting()} · ${formatLongDate(now)}</div>
      <h2>Всё важное —<br><span>на одном столе.</span></h2>
      <p>Живой фокус на сегодня, доски задач, планов и событий, публикации, чек-листы и материалы. Меняй сроки, переноси и выполняй — рабочий стол пересобирается сам.</p>
      <div class="hero-actions">
        <button class="btn btn-primary" type="button" data-action="new-item" data-item-type="task" data-default-today="1">${ic('plus')} Новая задача</button>
        <button class="btn btn-ghost" type="button" data-nav="boards">${ic('columns')} Открыть доски</button>
        <button class="btn btn-ghost" type="button" data-nav="publications">${ic('send')} Публикации</button>
        <button class="btn btn-ghost" type="button" data-action="new-note">${ic('note')} Заметка</button>
      </div>
    </div>
    <div class="hero-visual" style="background-image:url('assets/hero-sky.jpg')">
      ${rem ? '<button class="hero-next" type="button" data-action="edit-item" data-item-id="' + attr(rem.item.id) + '"><span class="next-ico">' + ic('calendar') + '</span><span class="next-body"><span class="next-kicker">Ближайшее событие</span><span class="next-title">' + esc(rem.item.title) + '</span><span class="next-time">' + esc(eventWhenLabel(rem.date, rem.time)) + ' · ' + reminderCountdown(rem.date + 'T' + (rem.time || '09:00') + ':00') + '</span></span></button>' : '<div class="hero-next"><span class="next-ico">' + ic('calendar') + '</span><span class="next-body"><span class="next-kicker">Планировщик</span><span class="next-title">Добавь первое событие</span><span class="next-time">оно появится в фокусе и на доске событий</span></span></div>'}
    </div>
  </section>
  <div class="kpi-grid">${kpis}</div>
  <div class="overview-grid">
    <div class="col-main">
      <section class="section section-tight" id="focus-today">
        <div class="sec-head">
          <div><div class="eyebrow">ФОКУС · ${formatLongDate(now)}</div><h2>Фокус на сегодня</h2><p>Собирается автоматически из сроков, событий, закреплённых дел, публикаций и шагов чек-листов. Переноси, выполняй или удаляй — список обновится сам.</p></div>
          <div class="sec-side"><span class="pill pill-teal">${ic('zap')} автосбор</span><span class="pill">${entries.length} в фокусе</span></div>
        </div>
        <form class="today-add" data-form="focus-add">
          <span class="today-add-ico">${ic('plus')}</span>
          <input id="focus-add-input" type="text" placeholder="Добавить дело на сегодня… Например: Позвонить завтра в 10:00 !важно #работа" autocomplete="off">
          <button class="btn btn-primary btn-sm" type="submit">${ic('plus')} В фокус</button>
        </form>
        <div class="today-help"><span>${ic('zap')} Срок или плановая дата = сегодня · просроченные · закреплённые · публикации на сегодня · шаги чек-листов со сроком</span><span class="today-help-legend"><b>+1д</b> перенести · <b>✓</b> выполнить · ${ic('edit')} изменить</span></div>
        <div class="today-bar">
          <span class="today-stat"><b>${counts.overdue}</b> просрочено</span>
          <span class="today-stat"><b>${counts.today}</b> на сегодня</span>
          <span class="today-stat"><b>${counts.pub}</b> публикаций</span>
          <span class="today-stat"><b>${counts.check}</b> шагов чек-листа</span>
          <span class="today-stat today-stat-end">${activeItems.length} активных дел на досках</span>
        </div>
        <div class="today-list">${focusHtml}</div>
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
      ${nextEventHtml}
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
        <div class="rel-top"><span class="rel-label">Отмечено площадок</span><span class="rel-count">${filmDone} / ${filmMax}</span></div>
        <div class="progress"><div class="progress-bar green" style="width:${filmPct}%"></div></div>
        <p>${filmParts.length} части · вертикаль и горизонталь · готовы к публикации.</p>
      </section>
    </div>
  </div>`;
}

/* ---------- boards (Kanban: tasks / plans / events) ---------- */
function boardCard(item, boardKey, showStatus) {
  const st = statusInfo(item.type, item.status); const pr = priorityInfo(item.priority); const overdue = isOverdueItem(item); const tk = todayKey();
  const dates = [];
  if (item.date) dates.push('<span class="kdate' + (item.date === tk ? ' is-today' : '') + '">' + ic('calendar') + ' ' + (item.type === 'event' ? 'дата ' : 'план ') + formatCalDate(item.date) + '</span>');
  if (item.dueDate && item.dueDate !== item.date) dates.push('<span class="kdate' + (item.dueDate === tk ? ' is-today' : '') + '">' + ic('clock') + ' срок ' + formatCalDate(item.dueDate) + '</span>');
  else if (item.dueDate && !item.date) dates.push('<span class="kdate' + (item.dueDate === tk ? ' is-today' : '') + '">' + ic('clock') + ' срок ' + formatCalDate(item.dueDate) + '</span>');
  if (item.time) dates.push('<span class="kdate">' + ic('clock') + ' ' + esc(item.time) + '</span>');
  if (item.recurrence && item.recurrence !== 'none') dates.push('<span class="kdate krec">' + ic('repeat') + ' ' + esc(recurrenceLabel(item.recurrence)) + '</span>');
  const tags = (item.tags || []).slice(0, 3).map(t => '<span class="ktag">#' + esc(t) + '</span>').join('');
  return `<article class="kcard ${overdue ? 'k-overdue' : ''}" draggable="true" data-item-id="${attr(item.id)}" data-board="${boardKey}" tabindex="0" aria-label="${attr(typeLabel(item.type) + ': ' + item.title)}">
    <div class="kcard-top">
      <span class="kcard-type t-${item.type}">${typeLabel(item.type)}</span>
      ${showStatus ? '<span class="pill pill-' + st.tone + '">' + esc(st.label) + '</span>' : ''}
      ${overdue ? '<span class="pill pill-red">просрочено</span>' : ''}
      <span class="pill ${pr.pill}">${pr.label}</span>
      ${item.pinned ? '<span class="kpin" title="Закреплено в фокусе">' + ic('pin') + '</span>' : ''}
    </div>
    <div class="kcard-title">${esc(item.title)}</div>
    ${dates.length ? '<div class="kcard-meta">' + dates.join('') + '</div>' : ''}
    ${item.note ? '<div class="kcard-note">' + esc(trunc(item.note, 120)) + '</div>' : ''}
    <div class="kcard-foot">
      <button class="kcard-check" type="button" data-action="toggle-item-done" data-item-id="${attr(item.id)}" title="${isTerminalStatus(item.type, item.status) ? 'Вернуть в работу' : 'Отметить выполненным'}" aria-label="Сменить выполнение">${ic('check')}</button>
      <div class="kcard-tags">${tags}</div>
      <div class="kcard-actions"><button type="button" data-action="edit-item" data-item-id="${attr(item.id)}" title="Редактировать" aria-label="Редактировать">${ic('edit')}</button><button type="button" data-action="delete-item" data-item-id="${attr(item.id)}" title="Удалить" aria-label="Удалить">${ic('trash')}</button></div>
    </div>
    ${convertTargets(item.type).length ? '<div class="kcard-transfer">' + convertTargets(item.type).map(tt => '<button type="button" class="kconvert" data-action="convert-item" data-item-id="' + attr(item.id) + '" data-target-type="' + tt + '" title="Перенести карточку в другой раздел без создания дубля">' + ic('move') + ' В ' + (tt === 'plan' ? 'планы' : 'задачи') + '</button>').join('') + '</div>' : ''}
  </article>`;
}
function kanbanColumnHtml(opts) {
  const cards = opts.items.map(it => boardCard(it, opts.boardKey, opts.showStatus)).join('');
  const attrs = [];
  if (opts.dropKind) { attrs.push('data-drop-kind="' + opts.dropKind + '"'); attrs.push('data-drop-value="' + attr(opts.dropValue == null ? '' : opts.dropValue) + '"'); if (opts.dropField) attrs.push('data-drop-field="' + attr(opts.dropField) + '"'); attrs.push('data-board="' + opts.boardKey + '"'); }
  const addBtn = opts.addStatus !== undefined ? '<button class="kcol-add" type="button" data-action="new-item" data-item-type="' + opts.type + '" data-item-status="' + attr(opts.addStatus) + '" title="Добавить">' + ic('plus') + '</button>' : '';
  return `<section class="kcol tone-${opts.tone || 'muted'} ${opts.dropKind ? 'kcol-drop' : 'kcol-static'}" ${attrs.join(' ')}>
    <header class="kcol-head"><div class="kcol-head-text"><span class="kcol-dot"></span><span class="kcol-title">${esc(opts.label)}</span><span class="kcol-count">${opts.items.length}</span></div>${addBtn}</header>
    ${opts.sub ? '<div class="kcol-sub">' + esc(opts.sub) + '</div>' : ''}
    <div class="kcol-cards">${cards || '<div class="kcol-empty">' + esc(opts.emptyText || (opts.dropKind ? 'Перетащи карточку сюда' : 'Пусто')) + '</div>'}</div>
  </section>`;
}
function viewBoards() {
  const items = getItems(); const boardKey = BOARD_DEFS[ui.boards.current] ? ui.boards.current : 'tasks'; const board = BOARD_DEFS[boardKey];
  const view = ui.boards.view[boardKey] || 'status'; const tk = todayKey();
  const q = (ui.boards.search || '').trim().toLowerCase();
  const priorityFilter = ui.boards.priority || 'all';
  const boardAll = items.filter(i => i.type === board.type);
  const boardItems = boardAll.filter(i => {
    if (priorityFilter !== 'all' && i.priority !== priorityFilter) return false;
    if (q && ![i.title, i.note, (i.tags || []).join(' '), i.status].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const activeCount = boardAll.filter(i => !isTerminalStatus(i.type, i.status)).length;
  const overdueCount = boardAll.filter(isOverdueItem).length;
  const tabs = BOARD_ORDER.map(k => { const b = BOARD_DEFS[k]; const its = items.filter(i => i.type === b.type); const act = its.filter(i => !isTerminalStatus(i.type, i.status)).length; return '<button class="board-tab' + (k === boardKey ? ' active' : '') + '" type="button" data-board-switch="' + k + '">' + ic(b.icon) + '<span>' + esc(b.title) + '</span><span class="btab-num">' + act + '</span></button>'; }).join('');
  const priorityOpts = '<option value="all">Все приоритеты</option>' + Object.keys(PRIORITIES).map(p => '<option value="' + p + '"' + (priorityFilter === p ? ' selected' : '') + '>' + PRIORITIES[p].label + '</option>').join('');
  const field = ui.boards.dateField[boardKey] || board.defaultDateField;
  const fieldDef = board.dateFields.find(f => f.id === field) || board.dateFields[0];
  let boardHtml = '';
  if (view === 'status') {
    boardHtml = statusList(board.type).map(st => kanbanColumnHtml({ boardKey, type: board.type, label: st.label, tone: st.tone, items: boardItems.filter(i => i.status === st.id), dropKind: 'status', dropValue: st.id, addStatus: st.id, showStatus: false, emptyText: 'Перетащи карточку в «' + st.label + '» или нажми +' })).join('');
  } else {
    const past = boardItems.filter(i => i[field] && i[field] < tk);
    const rest = boardItems.filter(i => !(i[field] && i[field] < tk));
    const cols = [];
    cols.push(kanbanColumnHtml({ boardKey, type: board.type, label: 'Прошлое', tone: 'muted', items: past, showStatus: true, sub: 'дата раньше сегодняшней', emptyText: 'Нет прошедших' }));
    for (let i = 0; i <= 6; i++) {
      const d = addDays(tk, i); const label = i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : formatCalDate(d);
      const sub = i === 0 ? formatCalDate(d) + ' · ' + fieldDef.label.toLowerCase() : WEEKDAYS[parseYmd(d).getDay()] + (i === 1 ? ' · ' + formatCalDate(d) : '');
      cols.push(kanbanColumnHtml({ boardKey, type: board.type, label, tone: i === 0 ? 'teal' : i === 1 ? 'blue' : 'muted', items: rest.filter(it => it[field] === d), dropKind: 'date', dropValue: d, dropField: field, showStatus: true, sub }));
    }
    const later = rest.filter(it => it[field] && it[field] > addDays(tk, 6));
    const none = rest.filter(it => !it[field]);
    cols.push(kanbanColumnHtml({ boardKey, type: board.type, label: 'Позже', tone: 'violet', items: later, dropKind: 'date', dropValue: addDays(tk, 7), dropField: field, showStatus: true, sub: '≥ +7 дней · перенос на +7', emptyText: 'Перетащи сюда для +7 дней' }));
    cols.push(kanbanColumnHtml({ boardKey, type: board.type, label: 'Без даты', tone: 'muted', items: none, dropKind: 'date', dropValue: '', dropField: field, showStatus: true, sub: 'перетащи, чтобы очистить дату', emptyText: 'Без даты' }));
    boardHtml = cols.join('');
  }
  const dateFieldToggle = view === 'date' ? `<div class="datefield-toggle"><span>${ic('move')} Перетаскивание меняет:</span><div class="seg-control">${board.dateFields.map(f => '<button class="seg-btn' + (field === f.id ? ' active' : '') + '" type="button" data-board-datefield="' + f.id + '">' + esc(f.label) + '</button>').join('')}</div></div>` : '';
  return `
  <div class="page-lead">Канбан для <b>задач</b>, <b>планов</b> и <b>событий</b> — три отдельные доски. Одна карточка живёт на одной доске. Переноси её кнопками <b>«В задачи» / «В планы»</b> на карточке (событие → задача, событие → план, план → задача), а не создавай дубль: одинаковые названия на разных досках блокируются. <span class="today-help-legend">Клик по карточке — редактирование; ✓ — выполнить; корзина — удалить.</span></div>
  <div class="board-tabs" role="tablist" aria-label="Доски">${tabs}</div>
  <div class="board-toolbar">
    <button class="btn btn-primary" type="button" data-action="new-item" data-item-type="${board.type}" data-board-key="${boardKey}">${ic('plus')} ${board.singular}</button>
    <form class="quick-add-form" data-form="quick-add" data-board="${boardKey}">
      <span class="quick-add-ico">${ic('zap')}</span>
      <input id="quick-add-input" type="text" placeholder="Быстро: «Позвонить завтра в 10:00 !важно #работа», «25.12», «через 3 дня»…" autocomplete="off">
      <button class="btn btn-soft btn-sm" type="submit">Добавить</button>
    </form>
    <div class="board-tools-row">
      <label class="search-field board-search">${ic('search')}<input id="board-search" type="search" placeholder="Поиск по карточкам…" value="${attr(ui.boards.search)}"></label>
      <select class="filter-select" id="board-priority" aria-label="Приоритет">${priorityOpts}</select>
      <div class="view-toggle" role="group" aria-label="Вид доски">
        <button class="seg-btn ${view === 'status' ? 'active' : ''}" type="button" data-board-view="status">${ic('columns')} По статусам</button>
        <button class="seg-btn ${view === 'date' ? 'active' : ''}" type="button" data-board-view="date">${ic('calendar')} По датам</button>
      </div>
    </div>
  </div>
  <div class="board-summary"><span><b>${boardItems.length}</b> из ${boardAll.length} карточек</span><span class="dot-sep"></span><span><b>${activeCount}</b> активных</span><span class="dot-sep"></span><span><b>${overdueCount}</b> просрочено</span><span class="dot-sep"></span><span class="board-summary-auto">${ic('zap')} повтор: ${state.settings.autoRepeat !== false ? 'вкл' : 'выкл'} · даты и фокус синхронизируются автоматически</span></div>
  ${dateFieldToggle}
  <div class="kanban-scroll"><div class="kanban-board" data-board="${boardKey}">${boardHtml}</div></div>
  <div class="cal-note board-hint"><b>Без дублей:</b> перенос сохраняет даты, срок, приоритет, теги и заметки и меняет только тип/статус карточки. Задача с повтором при выполнении переносится на следующую дату, а не копируется. <b>Автоматизация:</b> перетаскивание в финальный статус («Готово» / «Выполнено» / «Проведено») для повторяющейся карточки сразу переносит её на следующую дату и возвращает в работу; просроченные подсвечиваются; перенос даты в виде «По датам» меняет выбранное поле (<b>${esc(fieldDef.label)}</b>), а второй датой можно управлять в карточке. На телефоне перетаскивание заменяют поля «Статус» и даты в редакторе.</div>`;
}

/* ---------- publications ---------- */
function filmCard(part) {
  const fs = filmState(part); const cnt = filmDoneCount(part);
  const poster = part.poster ? '<img src="' + part.poster + '" alt="Кадр из части ' + part.n + '">' : '';
  const plats = FILM_PLATFORMS.map(p => '<button class="plat-btn' + (fs[p.id] ? ' active' : '') + '" type="button" data-action="toggle-film" data-film-id="' + part.id + '" data-platform="' + p.id + '" title="Переключить статус «Опубликовано»: ' + p.label + '"><span class="check">' + (fs[p.id] ? ic('check') : '') + '</span>' + esc(p.label) + '</button>').join('');
  const pathRow = (label, value) => '<div class="path-row"><span class="path-label">' + label + '</span><span class="path-value" title="' + attr(value) + '">' + esc(value) + '</span><button class="copy-btn" type="button" data-copy="' + attr(value) + '" data-copy-msg="Путь скопирован — вставь в Проводник" title="Скопировать путь">' + ic('copy') + '</button></div>';
  return `<article class="film-card">
    <div class="film-poster">${poster}<span class="film-num">ЧАСТЬ ${part.n} / ${getFilmParts().length}</span></div>
    <div class="film-info">
      <div class="film-kicker"><span class="pill pill-green">${ic('check')} Готово</span><span class="pill">${esc(part.duration)}</span></div>
      <h3 class="film-title">${esc(part.title)}</h3>
      <div class="film-platforms">${plats}</div>
      <div class="film-paths">${pathRow('Вертикаль', part.verticalPath)}${pathRow('Горизонт', part.horizontalPath)}</div>
      <div class="film-actions">
${studioMaterial('film-' + part.n) ? '<button class="btn btn-primary" type="button" data-action="studio-publish" data-ready-id="film-' + attr(part.n) + '">' + ic('send') + ' Опубликовать</button>' : ''}
        <button class="btn btn-soft" type="button" data-action="open-film" data-film-id="${esc(part.id)}">${ic('file')} Подписи и файлы</button>
        <span class="film-count">${cnt}/4 площадок</span>
      </div>
    </div>
  </article>`;
}
function filteredCalendar() {
  const q = (ui.cal.search || '').trim().toLowerCase();
  return allCalendar().filter(item => {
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
  const calReady = studioReadyForPlan(item.id); const calPubAction = calState(item).stage === 'published' ? '' : '<button class="btn btn-primary btn-xs" style="white-space:nowrap" type="button" data-action="studio-publish-plan" data-plan-id="' + attr(item.id) + '">' + ic('send') + ' Опубликовать</button>';
  return `<div class="cal-row" data-calendar-id="${esc(item.id)}" role="button" tabindex="0" aria-label="${attr(item.id + ': ' + item.title)}">
    <div class="cal-date"><b>${d.day}</b><span>${d.month}</span><em>${esc(item.timeMsk)}</em></div>
    <div class="cal-body">
      <div class="cal-top"><span class="type-badge ${ti.cls}">${esc(ti.label)}</span><span class="pill">${esc(item.week)}</span><span class="pill pill-cream">${esc(item.pillar)}</span></div>
      <div class="cal-title">${esc(item.title)}</div>
      <div class="cal-sub"><span>${esc(item.id)}</span><span class="dot"></span><span>${esc(item.platforms.slice(0, 3).join(' · '))}${item.platforms.length > 3 ? ' +' + (item.platforms.length - 3) : ''}</span>${calState(item).url ? '<span class="dot"></span><span class="pill pill-green">ссылка есть</span>' : ''}</div>
    </div>
    <div class="cal-actions">
      ${calPubAction}
      <select class="stage-select ${st.cls}" data-calendar-stage="${esc(item.id)}" aria-label="Статус публикации">${options}</select>
      <span class="cal-arrow">${ic('right')}</span>
    </div>
  </div>`;
}
function viewPublications() {
  const weeks = ['all'].concat(Array.from(new Set(allCalendar().map(x => x.week))).sort());
  const types = Array.from(new Set(allCalendar().map(x => x.type)));
  const weekCounts = (w) => w === 'all' ? allCalendar().length : allCalendar().filter(x => x.week === w).length;
  const weekTabs = weeks.map(w => '<button class="week-tab' + (ui.cal.week === w ? ' active' : '') + '" type="button" data-week="' + esc(w) + '">' + (w === 'all' ? 'Все' : esc(w)) + '<small>' + weekCounts(w) + '</small></button>').join('');
  const typeOpts = '<option value="all">Все типы</option>' + types.map(t => '<option value="' + attr(t) + '"' + (ui.cal.type === t ? ' selected' : '') + '>' + esc(typeInfo(t).label) + '</option>').join('');
  const stageOpts = '<option value="all">Все статусы</option>' + STAGE_ORDER.map(k => '<option value="' + k + '"' + (ui.cal.status === k ? ' selected' : '') + '>' + STAGES[k].label + '</option>').join('');
  const filtered = filteredCalendar();
  const counts = calCounts();
  const rows = filtered.length ? filtered.map(calendarRow).join('') : '<div class="empty-state"><strong>Ничего не нашлось</strong>Попробуй изменить фильтр или поисковый запрос.</div>';
  const filmParts = getFilmParts(); const filmDone = filmTotalDone(); const filmMax = Math.max(1, filmParts.length * 4); const filmPct = Math.round(filmDone / filmMax * 100);
  const rpCaps = (data.publicationCaptions && data.publicationCaptions.reels_4rules) || {};
  const rpPlats = FILM_PLATFORMS.filter(p => normCap(rpCaps[p.id]));
  const rs = filmState('reel-4rules');
  const archiveAllDone = filmDone >= filmMax && FILM_PLATFORMS.every(p => rs[p.id]);
  const archiveOpen = archiveAllDone ? '<details class="publication-archive" style="margin-top:16px"><summary style="cursor:pointer;font-weight:700;padding:10px 0">Архив · фильм и ролик «4 правила выживания» уже опубликованы — развернуть</summary>' : '';
  const archiveClose = archiveAllDone ? '</details>' : '';
  const reelMarks = FILM_PLATFORMS.map(p => '<button class="plat-btn' + (rs[p.id] ? ' active' : '') + '" type="button" data-action="toggle-film" data-film-id="reel-4rules" data-platform="' + p.id + '" title="Переключить статус «Опубликовано»: ' + p.label + '"><span class="check">' + (rs[p.id] ? ic('check') : '') + '</span>' + esc(p.label) + '</button>').join('');
  return `
  ${studioTodayPanelHtml()}
  ${crosspostQueueHtml()}
  ${archiveOpen}
  <section class="section">
    <div class="sec-head">
      <div><div class="eyebrow">ГЛАВНЫЙ КОНТЕНТ</div><h2>Фильм «История одного забега»</h2><p>${filmParts.length} части · вертикальные и горизонтальные нарезки · подписи и UTM из релиз-кита. Отмечай площадки по мере публикации.</p></div>
      <div class="sec-side"><span class="pill">${filmDone}/${filmMax} площадок</span><div class="progress" style="width:110px"><div class="progress-bar green" style="width:${filmPct}%"></div></div><button class="btn btn-primary btn-sm" type="button" data-action="new-collection" data-kind="filmParts">${ic('plus')} Часть</button></div>
    </div>
    <div class="film-grid">${getFilmParts().map(filmCard).join('')}</div>
  </section>
  ${rpPlats.length ? `<section class="section" id="reel-captions">
    <div class="reel-caps-card">
      <div>
        <div class="eyebrow">РЕАЛЬНЫЙ ГЕЙМПЛЕЙ · 23.12.2026 · ТОЛЬКО ВЕРТИКАЛЬ</div>
        <h3>Ролик «4 правила выживания» — подписи по площадкам</h3>
        <p>Для ролика (29,75 с · 1080×1920 · 60 fps · 54,35 МБ) — отдельные подписи для Instagram, VK, YouTube и Telegram: разные тексты, ссылки с UTM и рекомендации по файлу. В Instagram — ссылка в шапке, в остальных — прямая ссылка.</p>
        <div class="film-platforms" style="margin-top:10px">${reelMarks}</div>
        <div class="detail-value" style="font-size:10.5px;color:var(--muted);margin-top:6px">Отметки «Опубликовано»: зелёная — опубликовано, серая — нет. Нажми на площадку, чтобы изменить статус (реальная отправка — кнопкой «Опубликовать ролик»).</div>
      </div>
      <div class="reel-caps-actions">${studioMaterial('reel-4rules') ? '<button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="reel-4rules">' + ic('send') + ' Опубликовать ролик</button>' : ''}${rpPlats.map(p => '<button class="btn btn-soft btn-sm" type="button" data-action="open-reel-captions" data-platform="' + p.id + '">' + esc(CAP_PLATFORM_LABELS[p.id]) + ' ' + ic('copy') + '</button>').join('')}</div>
    </div>
  </section>` : ''}
  ${archiveClose}
  <section class="section" id="calendar">
    <div class="sec-head">
      <div><div class="eyebrow">30 ДНЕЙ · 22.12.2026 — 20.01.2027</div><h2>Контент-план</h2><p>Только вертикальные видео 9:16: ${allCalendar().length} публикаций (R01–R17 + D01 видео). Карусели, текстовые посты и Stories убраны. Клик по карточке открывает редактор: дата, время, статус, площадки, подпись и сценарий.</p></div>
      <div class="sec-side"><span class="pill pill-green">${counts.published} опубликовано</span><span class="pill">${counts.ready} готово</span><button class="btn btn-primary btn-sm" type="button" data-action="new-calendar">${ic('plus')} Публикация</button></div>
    </div>
    <div class="cal-toolbar">
      <div class="week-tabs" role="tablist" aria-label="Недели">${weekTabs}</div>
      <select class="filter-select" id="cal-type" aria-label="Тип публикации">${typeOpts}</select>
      <select class="filter-select" id="cal-stage" aria-label="Статус">${stageOpts}</select>
      <label class="search-field">${ic('search')}<input id="cal-search" type="search" placeholder="Найти пост или сценарий…" value="${attr(ui.cal.search)}"></label>
    </div>
    <div class="cal-summary"><span>Показано <b>${filtered.length}</b> из <b>${allCalendar().length}</b></span><span class="dot-sep"></span><span>В плане: <b>${counts.todo}</b></span><span class="dot-sep"></span><span>Готово: <b>${counts.ready}</b></span><span class="dot-sep"></span><span>Опубликовано: <b>${counts.published}</b></span></div>
    <div class="cal-list">${rows}</div>
    <div class="cal-note"><b>Как это работает:</b> статус меняется прямо в строке; клик по карточке открывает полный редактор (дата, время, тип, площадки, статус, подпись, сценарий, ссылка). Неделя пересчитывается от даты автоматически; публикации на сегодня сами появляются в «Фокусе». Кнопка «Опубликовать» есть у каждой неопубликованной строки. В плане только вертикальные видео 9:16.</div>
  </section>`;
}


/* ---------- checklists ---------- */
function viewChecklists() {
  const lists = getChecklists();
  if (!lists.length) return `<div class="empty-state"><strong>Все чек-листы удалены</strong>Можно создать новый список или сбросить локальные изменения в «Настройках», чтобы вернуть исходные.<div style="margin-top:12px"><button class="btn btn-primary" type="button" data-action="new-checklist">${ic('plus')} Новый чек-лист</button></div></div>`;
  if (!lists.some(l => l.id === ui.checklistId)) ui.checklistId = lists[0].id;
  const active = lists.find(l => l.id === ui.checklistId) || lists[0];
  const prog = checklistProgress(active); const tk = todayKey();
  const nav = lists.map(l => {
    const p = checklistProgress(l);
    return `<button class="check-nav-item ${l.id === active.id ? 'active' : ''}" type="button" data-checklist-id="${esc(l.id)}"><span class="check-nav-ico">${ic(l.icon || 'check')}</span><span class="check-nav-body"><span class="check-nav-title">${esc(l.title)}</span><span class="check-nav-sub">${p.done} из ${p.total} выполнено</span><span class="check-nav-progress"><i style="width:${p.pct}%"></i></span></span></button>`;
  }).join('');
  const groups = []; const map = new Map();
  active.items.forEach(item => { const g = item.group || ''; if (!map.has(g)) { map.set(g, []); groups.push(g); } map.get(g).push(item); });
  const groupsHtml = groups.map(g => {
    const its = map.get(g).map(item => {
      const done = isChecked(item); const due = item.dueDate || ''; const overdue = !!due && due < tk && !done;
      const duePill = due ? '<span class="pill ' + (overdue ? 'pill-red' : due === tk ? 'pill-orange' : 'pill-blue') + ' check-due">' + ic('calendar') + ' ' + formatCalDate(due) + (overdue ? ' · просрочено' : due === tk ? ' · сегодня' : '') + '</span>' : '';
      return `<div class="check-item ${done ? 'done' : ''} ${overdue ? 'check-overdue' : ''}" data-check-row="${attr(item.id)}">
        <label class="check-main"><input type="checkbox" data-check-id="${attr(item.id)}" ${done ? 'checked' : ''}><span class="check-box">${ic('check')}</span><span class="check-text">${esc(item.text)}${item.hint ? '<span class="check-hint">' + esc(item.hint) + '</span>' : ''}${duePill ? '<span class="check-due-wrap">' + duePill + '</span>' : ''}</span></label>
        <div class="check-item-actions">
          <button class="check-edit" type="button" data-action="edit-check-item" data-checklist-id="${attr(active.id)}" data-item-id="${attr(item.id)}" title="Редактировать пункт" aria-label="Редактировать пункт">${ic('edit')}</button>
          <button class="check-remove" type="button" data-action="remove-check" data-checklist-id="${attr(active.id)}" data-item-id="${attr(item.id)}" title="Удалить пункт" aria-label="Удалить пункт">${ic('trash')}</button>
        </div>
      </div>`;
    }).join('');
    return `<div class="check-group">${g ? '<div class="check-group-title">' + esc(g) + '</div>' : ''}<div class="check-items">${its}</div></div>`;
  }).join('');
  const allLists = lists.reduce((a, l) => { const p = checklistProgress(l); return { done: a.done + p.done, total: a.total + p.total }; }, { done: 0, total: 0 });
  const dueCount = lists.reduce((a, l) => a + l.items.filter(i => i.dueDate && !isChecked(i)).length, 0);
  return `
  <div class="page-lead">${allLists.done} из ${allLists.total} пунктов отмечено. Любой пункт и любой список можно переименовать, удалить, добавить или задать срок — изменения сохраняются в этом браузере. Пункты со сроком автоматически попадают в «Фокус на сегодня».</div>
  <div class="check-layout">
    <aside class="check-nav" aria-label="Списки чек-листов">${nav}<button class="check-new" type="button" data-action="new-checklist">${ic('plus')} Новый чек-лист</button></aside>
    <section class="check-section">
      <div class="check-head">
        <span class="check-ico">${ic(active.icon || 'check')}</span>
        <div style="flex:1;min-width:0"><div class="check-title">${esc(active.title)}</div><div class="check-desc">${esc(active.description || '')}</div></div>
        <div class="check-head-actions">
          <button class="icon-btn check-head-btn" type="button" data-action="edit-checklist" data-checklist-id="${attr(active.id)}" title="Переименовать / изменить описание" aria-label="Редактировать список">${ic('edit')}</button>
          <button class="icon-btn check-head-btn" type="button" data-action="reset-checklist" data-checklist-id="${attr(active.id)}" title="Сбросить отметки" aria-label="Сбросить отметки">${ic('refresh')}</button>
          <button class="icon-btn check-head-btn danger" type="button" data-action="delete-checklist" data-checklist-id="${attr(active.id)}" title="Удалить список" aria-label="Удалить список">${ic('trash')}</button>
        </div>
      </div>
      <div class="check-progress-row"><span class="check-count"><b>${prog.done}</b> / ${prog.total}</span><div class="progress"><div class="progress-bar ${prog.pct === 100 ? 'green' : ''}" style="width:${prog.pct}%"></div></div><span class="check-count">${prog.pct}%</span>${dueCount ? '<span class="pill pill-orange">' + ic('calendar') + ' со сроком: ' + dueCount + '</span>' : ''}</div>
      ${active.items.length ? '<div class="check-groups">' + groupsHtml + '</div>' : '<div class="check-empty">В этом списке пока нет пунктов — добавь первый ниже.</div>'}
      <form class="check-add" data-form="add-check" data-checklist-id="${attr(active.id)}">
        <input id="check-add-input" type="text" placeholder="Добавить пункт в «${attr(active.title)}»…" autocomplete="off">
        <input id="check-add-due" type="date" title="Срок пункта (необязательно)" aria-label="Срок пункта">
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
  const films = getFilmParts().filter(filmMatch);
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
    <div><div class="eyebrow">ВИДЕО И ФАЙЛЫ</div><h2>Всё готово к публикации</h2><p>Точные пути к роликам, обложкам и исходникам. Копируй путь и вставляй в Проводник (Ctrl+L) или в окно загрузки.</p></div>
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
    <div class="channel-top"><span class="channel-ico">${iconForChannel(c.icon || c.id)}</span><div><div class="channel-name">${esc(c.name)}</div><div class="channel-handle">${esc(c.handle)}</div></div></div>
    <div class="channel-metric">${esc(c.metric)}</div>
    <div class="channel-sub">${esc(c.sub)}</div>
    <div class="channel-note">${esc(c.note)}</div>
    <div class="channel-actions">
      <a class="btn btn-ghost btn-xs" href="${attr(c.url)}" target="_blank" rel="noopener noreferrer">${ic('external')} Открыть</a>
      <button class="copy-btn" type="button" data-copy="${attr(c.url)}" data-copy-msg="Ссылка на канал скопирована" title="Скопировать ссылку" aria-label="Скопировать ссылку">${ic('copy')}</button>
      ${extra}
      <button class="copy-btn" type="button" data-action="edit-collection" data-kind="channels" data-id="${attr(c.id)}" title="Редактировать канал" aria-label="Редактировать канал">${ic('edit')}</button>
    </div>
  </article>`;
}
function crosspostSectionHtml() {
  const cp = data.crosspost;
  if (!cp || !Array.isArray(cp.items) || !cp.items.length) return '';
  const cards = cp.items.map(function (it, idx) {
    const files = (it.mediaPaths || []).map(function (p) {
      return '<div class="path-row" style="gap:8px"><span class="path-label">' + (it.kind === 'video' ? 'MP4' : 'PNG') + '</span><span class="path-value" style="word-break:break-all">' + esc(p) + '</span><button class="copy-btn" type="button" data-copy="' + attr(p) + '" data-copy-msg="Путь к файлу скопирован" title="Скопировать путь">' + ic('copy') + '</button></div>';
    }).join('');
    const prior = (it.publishedOn || []).map(function (p) { return '<a href="' + attr(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.platform) + ' ↗</a>'; }).join(' · ');
    const tg = '<div class="caption-card"><div class="caption-card-head"><strong>Threads · ' + esc(it.threadsChars || 0) + ' симв.</strong><button class="btn btn-soft btn-xs" type="button" data-copy="' + attr(it.threadsFull || '') + '" data-copy-msg="Текст Threads скопирован">' + ic('copy') + ' Копировать</button></div><div style="white-space:pre-wrap;line-height:1.5;font-size:12px">' + esc(it.threadsFull || '') + '</div></div>';
    const tk = '<div class="caption-card"><div class="caption-card-head"><strong>TikTok · описание и хештеги · ' + esc(it.tiktokChars || 0) + ' симв.</strong><button class="btn btn-soft btn-xs" type="button" data-copy="' + attr(it.tiktokFull || '') + '" data-copy-msg="Описание TikTok скопировано">' + ic('copy') + ' Копировать</button></div><div style="white-space:pre-wrap;line-height:1.5;font-size:12px">' + esc(it.tiktokFull || '') + '</div><div class="detail-value" style="margin-top:6px">Хук: ' + esc(it.tiktokHook || '') + '</div></div>';
    return '<details class="crosspost-item" style="border:1px solid var(--line);border-radius:12px;padding:10px 14px;background:var(--panel)"><summary style="cursor:pointer;font-weight:700">' + (idx + 1) + '. ' + esc(it.title || it.id) + ' <span style="font-weight:400;color:var(--muted)">· ' + esc(it.date || '') + ' · ' + 'вертикальное видео' + '</span></summary><div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:8px"><span class="pill">TikTok · подготовлено</span><span class="pill">Threads · подготовлено</span></div><div class="detail-value" style="margin-top:6px">' + esc(it.sourceNote || '') + (prior ? ' Ранее опубликовано: ' + prior : '') + '</div>' + (files ? '<div style="margin-top:8px"><b>Чистые файлы для загрузки:</b>' + files + '</div>' : '') + '<div style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));margin-top:10px">' + tg + tk + '</div></details>';
  }).join('');
  const cpNote = cp.status === 'prepared_not_published' ? 'Подготовлено к публикации · отправка ещё не выполнялась' : 'Готово';
  return '<section class="section" id="threads-tiktok-archive"><div class="sec-head"><div><div class="eyebrow">АРХИВ ПУБЛИКАЦИЙ · TIKTOK И THREADS</div><h2>Ранее опубликованный контент — готовые адаптации</h2><p>' + esc(cp.note || '') + '</p></div><div class="sec-side"><span class="pill pill-green">' + (cp.items || []).length + ' материалов</span><span class="pill">' + esc(cpNote) + '</span></div></div><div class="studio-alert" style="margin-bottom:10px"><b>TikTok и Threads @zgamesru подключены в Studio; автопубликация проверена 26.12.2026.</b> Опубликовать материалы можно по очереди в разделе «Публикации» → «Ранее опубликованные материалы — по порядку». Здесь — архив для копирования; берите только файлы из <code>media_clean/</code>.</div><div style="display:grid;gap:8px">' + cards + '</div></section>';
}

function viewChannels() {
  const channelsHtml = getColl('channels').map(channelCard).join('');
  const crosspostHtml = crosspostSectionHtml();
  const pubHtml = getColl('published').map(p => `<div class="published-row"><span class="pub-status ${p.status === 'warn' ? 'warn' : ''}" title="${p.status === 'warn' ? 'Есть замечание' : 'Опубликовано'}"></span><span class="pub-platform ${esc(p.platform.toLowerCase())}">${esc(p.platform)}</span><div class="pub-main"><div class="pub-title">${esc(p.title)}</div><div class="pub-note">${esc(p.note)}</div><div class="pub-actions"><a class="pub-link" href="${attr(p.url)}" target="_blank" rel="noopener noreferrer">Открыть ${ic('external')}</a><button class="copy-btn" type="button" data-copy="${attr(p.url)}" data-copy-msg="Ссылка скопирована" title="Скопировать ссылку">${ic('copy')}</button><button class="copy-btn" type="button" data-action="edit-collection" data-kind="published" data-id="${attr(p.id)}" title="Редактировать запись" aria-label="Редактировать запись">${ic('edit')}</button></div></div></div>`).join('');
  const pr = getColl('prWave').map(item => Object.assign({}, item, { current: prState(item) }));
  const sentCount = pr.filter(p => ['awaiting', 'replied', 'declined'].includes(p.current.status)).length;
  const repliedCount = pr.filter(p => p.current.status === 'replied').length;
  const prHtml = pr.map(p => {
    const st = PR_STATUSES[p.current.status] || PR_STATUSES.not_sent;
    const opts = Object.keys(PR_STATUSES).map(k => '<option value="' + k + '"' + (p.current.status === k ? ' selected' : '') + '>' + PR_STATUSES[k].label + '</option>').join('');
    const contactHtml = /^https?:/.test(p.contact) ? '<a href="' + attr(p.contact) + '" target="_blank" rel="noopener noreferrer">' + esc(p.contact) + '</a>' : (p.contact.indexOf('@') > 0 ? '<a href="mailto:' + attr(p.contact) + '">' + esc(p.contact) + '</a>' : esc(p.contact || ''));
    return `<article class="pr-card">
      <div class="pr-head"><span class="pr-id">${esc(p.id)}</span><span class="pr-name">${esc(p.name)}</span><span class="pr-target">${esc(p.target)}</span><button class="copy-btn" type="button" data-action="edit-collection" data-kind="prWave" data-id="${attr(p.id)}" title="Редактировать касание" aria-label="Редактировать касание">${ic('edit')}</button></div>
      <div class="pr-meta"><span>${ic('send')} ${esc(p.channel)}</span><span class="dot-sep"></span><span>${contactHtml}</span>${p.sentAt ? '<span class="dot-sep"></span><span>отправлено ' + esc(p.sentAt) + '</span>' : ''}</div>
      <div class="pr-note">${esc(p.note)}</div>
      <div class="pr-controls">
        <select class="pr-status-select ${st.cls}" data-pr-id="${attr(p.id)}" data-pr-status aria-label="Статус PR-касания">${opts}</select>
        <input class="pr-reply" type="text" data-pr-reply="${attr(p.id)}" value="${attr(p.current.reply)}" placeholder="Ответ / заметка после follow-up…">
        ${/^https?:/.test(p.contact) ? '<a class="copy-btn" href="' + attr(p.contact) + '" target="_blank" rel="noopener noreferrer" title="Открыть контакт">' + ic('external') + '</a>' : ''}
      </div>
    </article>`;
  }).join('');
  const articles = getColl('prArticles').map(a => { const stLabel = a.status === 'published' ? 'Опубликовано' : a.status === 'not_published' ? 'Не опубликовано' : 'Черновик / статусы'; const stClass = a.status === 'published' ? 'pill-green' : a.status === 'not_published' ? 'pill-yellow' : 'pill-blue'; return `<div class="pr-article"><span class="doc-ico">${ic('file')}</span><div style="flex:1;min-width:0"><div class="pr-article-title">${esc(a.title)}</div><div class="pr-article-note">${esc(a.note)}</div><div class="dir-actions"><span class="pill ${stClass}">${stLabel}</span><button class="btn btn-ghost btn-xs" type="button" data-copy="${attr(a.path)}" data-copy-msg="Путь к файлу скопирован">${ic('copy')} Путь</button><button class="btn btn-ghost btn-xs" type="button" data-open-doc-path="${attr(a.path)}">${ic('external')} GitHub</button><button class="copy-btn" type="button" data-action="edit-collection" data-kind="prArticles" data-id="${attr(a.id)}" title="Редактировать материал" aria-label="Редактировать материал">${ic('edit')}</button></div></div></div>`; }).join('');
  const dtypes = Array.from(new Set(getColl('prDirectory').map(d => d.type).filter(Boolean)));
  const typeOpts = '<option value="all">Все типы</option>' + dtypes.map(t => '<option value="' + attr(t) + '"' + (ui.channels.type === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  const prioOpts = '<option value="all">Любой приоритет</option>' + ['A', 'B', 'C', 'D'].map(p => '<option value="' + p + '"' + (ui.channels.priority === p ? ' selected' : '') + '>Приоритет ' + p + '</option>').join('');
  const dq = (ui.channels.search || '').trim().toLowerCase();
  const dir = getColl('prDirectory').filter(d => {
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
      <div class="dir-actions"><a class="btn btn-ghost btn-xs" href="${attr(d.url)}" target="_blank" rel="noopener noreferrer">${ic('external')} Открыть</a><button class="copy-btn" type="button" data-copy="${attr(d.url)}" data-copy-msg="Ссылка скопирована" title="Скопировать ссылку">${ic('copy')}</button><button class="copy-btn" type="button" data-action="edit-collection" data-kind="prDirectory" data-id="${attr(d.id)}" title="Редактировать площадку" aria-label="Редактировать площадку">${ic('edit')}</button></div>
    </div>
  </article>`).join('');
  const m01 = pr.find(p => p.id === 'M-01'); const m01Status = m01 ? m01.current.status : '';
  const m01Text = m01Status === 'replied' ? 'M-01 (Pikabu) ответили — зафиксировать материалы.' : m01Status === 'awaiting' ? 'M-01 (Pikabu) ждёт ответа.' : m01Status === 'declined' ? 'M-01 (Pikabu) — отказ.' : m01Status === 'blocked' ? 'M-01 (Pikabu) не отправлено: у новой учётки нет личных сообщений, комментарии не спамим.' : 'M-01 (Pikabu) не отправлено.';
  const unpublishedArts = getColl('prArticles').filter(a => ['dtf', 'pikabu'].includes(a.id) && a.status !== 'published').map(a => a.id === 'dtf' ? 'DTF-статья' : 'Pikabu-статья');
  const artText = unpublishedArts.length ? unpublishedArts.join(' и ') + ' не опубликованы — нужно решение владельца.' : 'Статьи опубликованы.';
  return `
  <section class="section">
    <div class="sec-head"><div><div class="eyebrow">ОФИЦИАЛЬНЫЕ КАНАЛЫ</div><h2>Где мы есть</h2><p>Ссылки, метрики и что проверить. Открываются в новой вкладке; иконка копирует ссылку. Карточки можно редактировать, добавлять и удалять.</p></div><div class="sec-side"><span class="pill">обновлено 22.12.2026</span><button class="btn btn-primary btn-sm" type="button" data-action="new-collection" data-kind="channels">${ic('plus')} Канал</button></div></div>
    <div class="channel-grid">${channelsHtml}</div>
  </section>
  ${crosspostHtml}
  <section class="section">
    <div class="sec-head"><div><div class="eyebrow">ОПУБЛИКОВАНО</div><h2>Журнал публикаций</h2><p>Ссылки на уже вышедшие материалы. Жёлтая точка — есть что улучшить (подпись/ссылка). Записи можно добавлять и редактировать.</p></div><div class="sec-side"><span class="pill pill-green">${getColl('published').length} ссылок</span><button class="btn btn-primary btn-sm" type="button" data-action="new-collection" data-kind="published">${ic('plus')} Запись</button></div></div>
    <div class="published-list">${pubHtml}</div>
  </section>
  <section class="section">
    <div class="sec-head"><div><div class="eyebrow">PR · ПЕРВАЯ ВОЛНА</div><h2>Касания и ответы</h2><p>Отправлено 22.12.2026. Follow-up — один раз, не раньше 29–31.12 и только если ответа нет. Касания и ответы редактируются.</p></div><div class="sec-side"><span class="pill pill-teal">${sentCount} / ${pr.length} отправлено</span><button class="btn btn-primary btn-sm" type="button" data-action="new-collection" data-kind="prWave">${ic('plus')} Касание</button></div></div>
    <div class="pr-summary">${ic('info')}<span><b>${sentCount} из ${pr.length}</b> касаний отправлены · <b>${repliedCount}</b> ${plural(repliedCount, 'ответ', 'ответа', 'ответов')}. ${m01Text} ${artText}</span></div>
    <div class="pr-layout">
      <div class="pr-wave">${prHtml}</div>
      <aside class="pr-side">
        <div class="panel" style="padding:12px">
          <div class="panel-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px"><span class="panel-title" style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--text-2)">Материалы и статусы</span><span style="display:flex;gap:6px;align-items:center"><span class="pill pill-yellow">${getColl('prArticles').filter(a => a.status !== 'published').length} не опубл.</span><button class="copy-btn" type="button" data-action="new-collection" data-kind="prArticles" title="Добавить материал" aria-label="Добавить материал">${ic('plus')}</button></span></div>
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
    <div class="sec-head"><div><div class="eyebrow">PR-КАТАЛОГ</div><h2>Куда ещё можно</h2><p>Полный список из <code class="mono">05_PR/community_list.csv</code>. Приоритет A — первая очередь; остальные — после результата первой волны. Площадки можно добавлять и редактировать.</p></div><div class="sec-side"><span class="pill">${getColl('prDirectory').length} площадок</span><button class="btn btn-primary btn-sm" type="button" data-action="new-collection" data-kind="prDirectory">${ic('plus')} Площадка</button></div></div>
    <div class="dir-toolbar">
      <label class="search-field" style="max-width:300px">${ic('search')}<input id="pr-search" type="search" placeholder="Найти площадку…" value="${attr(ui.channels.search)}"></label>
      <select class="filter-select" id="pr-type">${typeOpts}</select>
      <select class="filter-select" id="pr-priority">${prioOpts}</select>
      <span class="dir-summary">Показано ${dir.length} из ${getColl('prDirectory').length}</span>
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
  const lists = getChecklists(); let marked = 0, checkTotal = 0; lists.forEach(l => l.items.forEach(i => { checkTotal++; if (isChecked(i)) marked++; }));
  const items = getItems(); const active = items.filter(i => !isTerminalStatus(i.type, i.status));
  return {
    checks: Object.keys(state.checks || {}).length,
    calendar: Object.keys(state.calendar || {}).length,
    calendarCustom: (state.calendarCustom || []).length,
    film: Object.keys(state.film || {}).length,
    pr: Object.keys(state.pr || {}).length,
    notes: getNotes().length,
    customLists: (state.customLists || []).length,
    marked, checkTotal, lists: lists.length,
    items: items.length, itemsActive: active.length, itemsOverdue: items.filter(isOverdueItem).length, itemsPinned: items.filter(i => i.pinned && !isTerminalStatus(i.type, i.status)).length,
    itemsCustom: (state.customItems || []).length,
    itemEdits: Object.keys(state.itemOverrides || {}).length,
    tasks: items.filter(i => i.type === 'task').length, plans: items.filter(i => i.type === 'plan').length, events: items.filter(i => i.type === 'event').length,
    collections: Object.keys(state.collections || {}).length,
    activity: (state.activity || []).length
  };
}
function activityLogHtml(limit) {
  const log = (state.activity || []).slice(0, limit || 14);
  if (!log.length) return '<div class="auto-log-empty">Пока событий нет. Измени задачу, перенеси срок, выполни повторяющуюся карточку или отредактируй публикацию — событие появится здесь.</div>';
  return log.map(a => { const k = a.kind || 'auto'; return `<div class="activity-row"><span class="activity-dot kind-${attr(k)}"></span><div class="activity-body"><div class="activity-text">${esc(a.text)}</div><time class="activity-time">${esc(formatUpdated(a.at))}</time></div></div>`; }).join('');
}
function viewSettings() {
  const st = localStats();
  const theme = document.documentElement.getAttribute('data-theme') || 'dark';
  const settings = state.settings || {};
  const toggle = (key, title, desc) => `<label class="auto-toggle"><input type="checkbox" data-setting="${attr(key)}" ${settings[key] !== false ? 'checked' : ''}><span class="auto-toggle-box">${ic('check')}</span><span class="auto-toggle-text"><b>${esc(title)}</b><small>${esc(desc)}</small></span></label>`;
  const rules = [
    ['1', 'Фокус собирается сам', 'В «Фокусе на сегодня» — всё, у чего срок или плановая дата = сегодня, просроченные, закреплённые карточки, публикации на сегодня и шаги чек-листов со сроком.'],
    ['2', 'Повторы переносятся при выполнении', 'Карточка с повтором при переводе в «Готово» / «Выполнено» / «Проведено» получает следующий срок (день, будни, неделя, месяц) и возвращается в работу.'],
    ['3', 'Даты и недели считаются сами', 'Неделя публикации пересчитывается от даты (старт кампании 22.12.2026). Просрочка и дни просрочки считаются от сегодняшней даты.'],
    ['4', 'Публикации и чек-листы подтягиваются', 'Публикации на сегодня и пункты чек-листов со сроком ≤ сегодня автоматически попадают в фокус — если включены переключатели выше.'],
    ['5', 'Каждое изменение попадает в журнал', 'Создание, смена статуса, перенос даты, повтор, удаление и правки сохраняются в журнале ниже и в резервной копии.']
  ];
  return `
  <div class="page-lead">Доступ, оформление, автоматизация и резервная копия. Содержимое хранится зашифрованным; изменения сохраняются в этом браузере, дублируются в локальное зеркало IndexedDB и автоматически копируются. Открытые вкладки синхронизируются между собой.</div>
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
        <div class="setting-line"><span>Версия рабочего стола</span><b>2.1 · 23.12.2026</b></div>
        <div class="setting-line"><span>Данные собраны</span><b>${formatUpdated(data.meta.updatedAt)}</b></div>
        <div class="setting-line"><span>Часовой пояс</span><b>Asia/Barnaul</b></div>
        <div class="setting-line"><span>Правила ИИ</span><b>${ic('zap')} автоматизация включена</b></div>
      </div>
    </section>
    <section class="setting-card wide" id="automation">
      <div class="setting-head"><span class="setting-ico">${ic('zap')}</span><span class="setting-title">Автоматизация</span><span class="pill pill-teal" style="margin-left:auto">${ic('zap')} ${(state.activity || []).length} событий в журнале</span></div>
      <div class="setting-text">Рабочий стол сам следит за сроками, повторами, публикациями и шагами чек-листов. Переключатели применяются сразу и сохраняются в этом браузере.</div>
      <div class="auto-grid">
        ${toggle('autoRepeat', 'Повторы при выполнении', 'Выполненная карточка с повтором сама переносится на следующую дату и возвращается в работу.')}
        ${toggle('focusOverdue', 'Просроченные в фокусе', 'Просроченные дела и шаги чек-листов остаются в «Фокусе на сегодня», пока не выполнены или не перенесены.')}
        ${toggle('focusPublications', 'Публикации на сегодня', 'Публикации из контент-плана с датой «сегодня» и статусом не «Опубликовано» попадают в фокус.')}
        ${toggle('focusChecklist', 'Шаги чек-листов со сроком', 'Невыполненные пункты чек-листов со сроком ≤ сегодня попадают в фокус.')}
      </div>
      <div class="auto-rules">${rules.map(r => '<div class="auto-rule"><span class="auto-num">' + r[0] + '</span><div><b>' + esc(r[1]) + '</b><small>' + esc(r[2]) + '</small></div></div>').join('')}</div>
      <div class="auto-log-head"><span class="auto-log-title">${ic('clock')} Журнал автоматизации</span><span class="auto-log-sub">последние ${Math.min(14, (state.activity || []).length)} из ${(state.activity || []).length} · хранится в резервной копии</span></div>
      <div class="auto-log">${activityLogHtml(14)}</div>
    </section>
    <section class="setting-card wide">
      <div class="setting-head"><span class="setting-ico">${ic('download')}</span><span class="setting-title">Локальные изменения и резервная копия</span></div>
      <div class="setting-text">Карточки, даты, статусы, чек-листы, календарь, заметки, каналы и PR сохраняются в localStorage и дублируются в IndexedDB (локальное зеркало): даже если хранилище сайта случайно очистить, при следующем открытии Workdesk восстановит последнюю версию. Автоснимки и копии перед сбросом/импортом лежат в разделе «Резервные копии в браузере». Для переноса на другое устройство скачай JSON-копию.</div>
      <div class="setting-list">
        <div class="setting-line"><span>Карточек на досках</span><b>${st.items} · ${st.tasks} задач / ${st.plans} планов / ${st.events} событий</b></div>
        <div class="setting-line"><span>Активных / просрочено / закреплено</span><b>${st.itemsActive} / ${st.itemsOverdue} / ${st.itemsPinned}</b></div>
        <div class="setting-line"><span>Своих карточек / правок базы</span><b>${st.itemsCustom} / ${st.itemEdits}</b></div>
        <div class="setting-line"><span>Отмечено пунктов чек-листов</span><b>${st.marked} / ${st.checkTotal} (${st.lists} списков)</b></div>
        <div class="setting-line"><span>Правок публикаций / своих публикаций</span><b>${st.calendar} / ${st.calendarCustom}</b></div>
        <div class="setting-line"><span>Заметок</span><b>${st.notes}</b></div>
        <div class="setting-line"><span>Отмечено площадок фильма</span><b>${Object.keys(state.film || {}).filter(id => { const p = getFilmParts().find(x => x.id === id); return p && filmDoneCount(p) > 0; }).length} / ${getFilmParts().length} части</b></div>
        <div class="setting-line"><span>Изменено PR-касаний</span><b>${st.pr}</b></div>
        <div class="setting-line"><span>Локальное зеркало (IndexedDB)</span><b>${ic('shield')} включено · синхронизация вкладок — вкл.</b></div>
        <div class="setting-line"><span>Сохранено в браузере</span><b>${state.updatedAt ? formatBackupTime(state.updatedAt) : 'ещё не было правок'}</b></div>
      </div>
      <div class="setting-actions">
        <button class="btn btn-primary" type="button" data-action="export-backup">${ic('download')} Скачать резервную копию</button>
        <button class="btn btn-ghost" type="button" data-action="snapshot-backup">${ic('shield')} Создать снимок сейчас</button>
        <button class="btn btn-ghost" type="button" data-action="import-backup">${ic('upload')} Импортировать копию</button>
        <input id="import-file" type="file" accept="application/json,.json" hidden>
        <button class="btn btn-danger" type="button" data-action="reset-local">${ic('refresh')} Сбросить локальные изменения</button>
      </div>
    </section>
    <section class="setting-card wide" id="backup-history">
      <div class="setting-head"><span class="setting-ico">${ic('clock')}</span><span class="setting-title">Резервные копии в браузере</span><span class="pill pill-green" style="margin-left:auto">${getBackups().length} шт.</span></div>
      <div class="setting-text">Автоснимок делается после важных правок (не чаще раза в 45 секунд) и перед сбросом или импортом. Хранятся последние 24 копии в localStorage и IndexedDB — очистка основных данных их не удаляет. Любую можно восстановить или скачать в JSON.</div>
      <div class="backup-list">${getBackups().length ? getBackups().map(b => '<div class="backup-row"><div class="backup-info"><b>' + esc(b.reason || 'снимок') + '</b><span>' + esc(formatBackupTime(b.at)) + ' · ' + Math.max(1, Math.round(JSON.stringify(b.state || {}).length / 1024)) + ' КБ</span></div><div class="backup-actions"><button class="btn btn-soft btn-xs" type="button" data-action="restore-backup" data-backup-id="' + attr(b.id) + '">' + ic('refresh') + ' Восстановить</button><button class="btn btn-ghost btn-xs" type="button" data-action="download-backup" data-backup-id="' + attr(b.id) + '">' + ic('download') + ' JSON</button></div></div>').join('') : '<div class="empty-state">Снимков пока нет — первый появится после сохранения изменений.</div>'}</div>
      <div class="setting-actions"><button class="btn btn-ghost btn-sm" type="button" data-action="snapshot-backup">${ic('plus')} Сделать снимок сейчас</button></div>
    </section>
    <section class="setting-card wide">
      <div class="setting-head"><span class="setting-ico">${ic('file')}</span><span class="setting-title">О рабочем столе</span></div>
      <div class="setting-text">Приватный рабочий стол ZGames v2: доски задач, планов и событий, динамический фокус, контент-план, чек-листы и продвижение Safe Zone Runner. Исходники и отчёты — в приватном репозитории <a href="${attr(data.meta.repo)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-2)">safe-zone-runner-marketing</a>; публичная страница содержит только зашифрованный vault и интерфейс.</div>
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
let activeFilmPlatform = 'youtube';
let activeReelPlatform = 'instagram';
function updateBodyLock() {
  const locked = ($('#modal-root') && $('#modal-root').innerHTML.trim()) || ($('#search-root') && $('#search-root').innerHTML.trim());
  document.body.style.overflow = locked ? 'hidden' : '';
}
function closeModalInternal() {
  const root = $('#modal-root'); if (root) root.innerHTML = '';
  activeCalendarId = null; activeFilmId = null; updateBodyLock();
}
function formFieldHtml(f, values, isEdit) {
  const val = values[f.name] == null ? '' : values[f.name];
  const cls = 'form-field' + (f.wide ? ' form-wide' : '');
  let input = '';
  const req = f.required ? ' required' : '';
  if (f.type === 'textarea') input = `<textarea class="form-textarea" name="${attr(f.name)}" rows="${f.rows || 3}" placeholder="${attr(f.placeholder || '')}"${req}>${esc(val)}</textarea>`;
  else if (f.type === 'select') input = `<select class="form-select" name="${attr(f.name)}"${req}>${(f.options || []).map(([v, l]) => '<option value="' + attr(v) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>').join('')}</select>`;
  else if (f.type === 'color') input = `<input class="form-color" type="color" name="${attr(f.name)}" value="${attr(val || f.default || '#8ab4ff')}">`;
  else input = `<input class="form-input" type="${f.type || 'text'}" name="${attr(f.name)}" value="${attr(val)}" placeholder="${attr(f.placeholder || '')}"${req}${f.readonly ? ' readonly' : ''} autocomplete="off">`;
  return `<div class="${cls}"><label class="form-label">${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>${input}${f.hint ? '<div class="form-hint">' + esc(f.hint) + '</div>' : ''}</div>`;
}
function selectOptionsHtml(options, val) { return (options || []).map(([v, l]) => '<option value="' + attr(v) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>').join(''); }
function openItemModal(id, defaults) {
  const existing = id ? findItem(id) : null;
  if (id && !existing) return;
  const d = defaults || {}; const tk = todayKey(); const isNew = !existing;
  const type = existing ? existing.type : (d.type || 'task');
  const item = existing || { type, title: d.title || '', status: d.status || firstStatus(type), date: d.date !== undefined ? d.date : (d.today ? tk : (type === 'event' ? tk : '')), dueDate: d.dueDate !== undefined ? d.dueDate : (d.today ? tk : ''), time: d.time || '', priority: d.priority || 'medium', recurrence: 'none', tags: [], note: '', pinned: !!d.pinned, link: '' };
  const b = BOARD_DEFS[boardOfType(type)]; const stList = STATUS_DEFS[item.type] || STATUS_DEFS.task;
  const html = `<div class="drawer-backdrop"><aside class="drawer" role="dialog" aria-modal="true" aria-label="${isNew ? 'Новый элемент' : 'Редактирование'}">
    <form class="drawer-form" id="item-form" data-form="item-editor" data-orig-id="${attr(existing ? existing.id : '')}" data-orig-type="${attr(item.type)}" data-orig-status="${attr(item.status)}">
      <div class="drawer-head">
        <div class="modal-head-main">
          <div class="modal-eyebrow">${isNew ? 'НОВАЯ КАРТОЧКА' : 'КАРТОЧКА · ' + esc(typeLabel(item.type)).toUpperCase()}</div>
          <div class="modal-title">${isNew ? 'Новый элемент планера' : 'Редактировать'}</div>
          <div class="modal-sub">${isNew ? 'Задача, план или событие. После сохранения появится на своей доске и в фокусе, если срок совпадает с сегодня.' : 'Меняй статус, плановую дату, срок, повтор и заметки — доски и фокус обновятся автоматически.'}</div>
        </div>
        <button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button>
      </div>
      <div class="drawer-body">
        <div class="form-grid">
          <div class="form-field form-wide"><label class="form-label">Название <span class="req">*</span></label><input class="form-input" id="item-title" name="title" type="text" value="${attr(item.title)}" placeholder="Что нужно сделать?" required autocomplete="off"></div>
          <div class="form-field"><label class="form-label">Тип</label><select class="form-select" id="item-type" name="type">${selectOptionsHtml([['task', 'Задача'], ['plan', 'План'], ['event', 'Событие']], item.type)}</select><div class="form-hint">${existing ? 'Перенести без дубля удобнее кнопкой «В задачи / В планы» на карточке.' : 'Одинаковые названия на разных досках не создаются.'}</div></div>
          <div class="form-field"><label class="form-label">Статус</label><select class="form-select" id="item-status" name="status">${selectOptionsHtml(stList.map(s => [s.id, s.label]), item.status)}</select></div>
          <div class="form-field"><label class="form-label">Плановая дата</label><input class="form-input" type="date" name="date" value="${attr(item.date || '')}"><div class="form-hint">${item.type === 'event' ? 'Дата события.' : 'Когда планируешь начать или сделать.'}</div></div>
          <div class="form-field"><label class="form-label">Срок / дедлайн</label><input class="form-input" type="date" name="dueDate" value="${attr(item.dueDate || '')}"><div class="form-hint">Крайний срок. В фокусе учитываются обе даты.</div></div>
          <div class="form-field"><label class="form-label">Время</label><input class="form-input" type="time" name="time" value="${attr(item.time || '')}"><div class="form-hint">Необязательно; для событий и напоминаний.</div></div>
          <div class="form-field"><label class="form-label">Приоритет</label><select class="form-select" name="priority">${selectOptionsHtml(Object.keys(PRIORITIES).map(k => [k, PRIORITIES[k].label]), item.priority)}</select></div>
          <div class="form-field"><label class="form-label">Повтор</label><select class="form-select" name="recurrence">${selectOptionsHtml(Object.keys(RECURRENCES).map(k => [k, RECURRENCES[k].label]), item.recurrence || 'none')}</select><div class="form-hint">При выполнении повторяющаяся карточка сама переедет на следующую дату.</div></div>
          <div class="form-field"><label class="form-label">Теги</label><input class="form-input" type="text" name="tags" value="${attr((item.tags || []).join(', '))}" placeholder="через запятую: релиз, контент"></div>
          <div class="form-field form-wide"><label class="form-label">Ссылка</label><input class="form-input" type="url" name="link" value="${attr(item.link || '')}" placeholder="https://… (необязательно)"></div>
          <div class="form-field form-wide"><label class="form-label">Заметка / описание</label><textarea class="form-textarea" name="note" rows="4" placeholder="Детали, чек-план, ссылки на материалы…">${esc(item.note || '')}</textarea></div>
          <label class="form-check form-wide"><input type="checkbox" name="pinned" ${item.pinned ? 'checked' : ''}><span><b>Закрепить в «Фокусе на сегодня»</b><small>Карточка будет видна в фокусе даже без сегодняшней даты, пока закреплена.</small></span></label>
        </div>
        ${existing ? '<div class="form-meta">Создано: ' + formatUpdated(existing.createdAt) + ' · изменено: ' + formatUpdated(existing.updatedAt || existing.createdAt) + '</div>' : ''}
      </div>
      <div class="drawer-foot drawer-foot-split">
        <div class="drawer-foot-left">${existing ? '<button class="btn btn-danger btn-sm" type="button" data-action="delete-item" data-item-id="' + attr(existing.id) + '">' + ic('trash') + ' Удалить</button><button class="btn btn-ghost btn-sm" type="button" data-action="duplicate-item" data-item-id="' + attr(existing.id) + '">' + ic('copy') + ' Дублировать</button>' : ''}</div>
        <div class="drawer-foot-right"><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Отмена</button><button class="btn btn-primary btn-sm" type="submit">${ic('check')} Сохранить</button></div>
      </div>
    </form>
  </aside></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
  setTimeout(() => { const el = $('#item-title'); if (el) { el.focus(); if (isNew) try { const n = el.value.length; el.setSelectionRange(n, n); } catch (e) {} } }, 60);
}
function openChecklistItemModal(listId, itemId) {
  const list = getChecklists().find(l => l.id === listId); if (!list) return; const item = list.items.find(i => i.id === itemId); if (!item) return;
  const html = `<div class="modal-backdrop"><div class="modal form-modal" role="dialog" aria-modal="true" aria-label="Редактировать пункт">
    <form data-form="check-item-editor" data-list-id="${attr(listId)}" data-item-id="${attr(itemId)}">
      <div class="modal-head"><div class="modal-head-main"><div class="modal-eyebrow">${esc(list.title)}</div><div class="modal-title">Редактировать пункт</div><div class="modal-sub">Можно изменить текст, подсказку и срок. Пункт со сроком сам появляется в «Фокусе».</div></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field form-wide"><label class="form-label">Текст пункта <span class="req">*</span></label><textarea class="form-textarea" name="text" rows="3" required>${esc(item.text)}</textarea></div>
          <div class="form-field form-wide"><label class="form-label">Подсказка / детали</label><textarea class="form-textarea" name="hint" rows="2" placeholder="Необязательно">${esc(item.hint || '')}</textarea></div>
          <div class="form-field"><label class="form-label">Срок</label><input class="form-input" type="date" name="dueDate" value="${attr(item.dueDate || '')}"><div class="form-hint">Если срок сегодня или прошёл — пункт попадёт в фокус.</div></div>
          <div class="form-field"><label class="form-label">Статус</label><div class="form-static">${isChecked(item) ? 'Выполнен' : 'Не выполнен'}</div></div>
        </div>
      </div>
      <div class="modal-actions form-actions"><button class="btn btn-danger btn-sm" type="button" data-action="delete-check-item" data-list-id="${attr(listId)}" data-item-id="${attr(itemId)}">${ic('trash')} Удалить пункт</button><span style="flex:1"></span><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Отмена</button><button class="btn btn-primary btn-sm" type="submit">${ic('check')} Сохранить</button></div>
    </form>
  </div></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
}
function openChecklistMetaModal(listId) {
  const list = getChecklists().find(l => l.id === listId); if (!list) return;
  const iconOpts = [['check', 'Галочка'], ['rocket', 'Ракета'], ['send', 'Отправка'], ['chart', 'График'], ['film', 'Фильм'], ['calendar', 'Календарь'], ['globe', 'Глобус'], ['note', 'Заметка'], ['shield', 'Щит']];
  const html = `<div class="modal-backdrop"><div class="modal form-modal" role="dialog" aria-modal="true" aria-label="Редактировать чек-лист">
    <form data-form="checklist-meta" data-list-id="${attr(listId)}">
      <div class="modal-head"><div class="modal-head-main"><div class="modal-eyebrow">ЧЕК-ЛИСТ</div><div class="modal-title">Настройки списка</div><div class="modal-sub">Название, описание и иконка. Удаление списка скрывает его; сброс локальных изменений вернёт исходные.</div></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field form-wide"><label class="form-label">Название <span class="req">*</span></label><input class="form-input" name="title" type="text" value="${attr(list.title)}" required autocomplete="off"></div>
          <div class="form-field form-wide"><label class="form-label">Описание</label><textarea class="form-textarea" name="description" rows="2">${esc(list.description || '')}</textarea></div>
          <div class="form-field"><label class="form-label">Иконка</label><select class="form-select" name="icon">${selectOptionsHtml(iconOpts, list.icon || 'check')}</select></div>
        </div>
      </div>
      <div class="modal-actions form-actions"><button class="btn btn-danger btn-sm" type="button" data-action="delete-checklist" data-checklist-id="${attr(listId)}">${ic('trash')} Удалить список</button><span style="flex:1"></span><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Отмена</button><button class="btn btn-primary btn-sm" type="submit">${ic('check')} Сохранить</button></div>
    </form>
  </div></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
}

function openCalendarModal(id) {
  const item = allCalendar().find(x => x.id === id); if (!item) return;
  activeCalendarId = id; const cs = calState(item); const ov = (state.calendar || {})[id] || {};
  const types = ['Reel'];
  const stageList = STAGE_ORDER.indexOf(cs.stage) >= 0 ? STAGE_ORDER : [cs.stage].concat(STAGE_ORDER);
  const pillars = Array.from(new Set(allCalendar().map(x => x.pillar).filter(Boolean)));
  const doc = data.docs.find(x => x.path === item.contentDoc);
  const urlVal = ov.url !== undefined ? ov.url : (item.url || ''); const noteVal = ov.note !== undefined ? ov.note : (item.notes || '');
  const html = `<div class="drawer-backdrop"><aside class="drawer" role="dialog" aria-modal="true" aria-label="Редактор публикации">
    <form class="drawer-form" data-form="calendar-editor" data-cal-id="${attr(item.id)}">
      <div class="drawer-head">
        <div class="modal-head-main">
          <div class="modal-eyebrow"><span class="type-badge ${typeInfo(item.type).cls}" style="margin-right:5px">${typeInfo(item.type).label}</span>${esc(item.id)} · ${esc(item.week)} · ${esc(item.date)}</div>
          <div class="modal-title">Редактор публикации</div>
          <div class="modal-sub">Меняй дату, статус, площадки, подпись и сценарий. Неделя пересчитается от даты; публикация на сегодня появится в «Фокусе».</div>
        </div>
        <button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button>
      </div>
      <div class="drawer-body">
        <div class="form-grid">
          <div class="form-field form-wide"><label class="form-label">Название <span class="req">*</span></label><input class="form-input" name="title" type="text" value="${attr(item.title)}" required autocomplete="off"></div>
          <div class="form-field"><label class="form-label">Плановая дата</label><input class="form-input" name="date" type="date" value="${attr(item.date)}" required></div>
          <div class="form-field"><label class="form-label">Время (МСК)</label><input class="form-input" name="timeMsk" type="time" value="${attr(item.timeMsk || '')}"></div>
          <div class="form-field"><label class="form-label">Тип</label><select class="form-select" name="type">${types.map(t => '<option value="' + attr(t) + '"' + (t === item.type ? ' selected' : '') + '>' + esc(typeInfo(t).label) + ' · ' + esc(t) + '</option>').join('')}</select></div>
          <div class="form-field"><label class="form-label">Статус</label><select class="form-select" name="stage">${stageList.map(k => '<option value="' + k + '"' + (cs.stage === k ? ' selected' : '') + '>' + esc((STAGES[k] || { label: k }).label) + '</option>').join('')}</select></div>
          <div class="form-field"><label class="form-label">Столп / рубрика</label><input class="form-input" name="pillar" type="text" value="${attr(item.pillar || '')}" list="pillar-list" placeholder="A Правила / D Студия…"><datalist id="pillar-list">${pillars.map(p => '<option value="' + attr(p) + '">').join('')}</datalist></div>
          <div class="form-field"><label class="form-label">Формат</label><input class="form-input" name="format" type="text" value="${attr(item.format || '')}" placeholder="Вертикальное видео 9:16, 1080×1920"></div>
          <div class="form-field"><label class="form-label">Длительность, с</label><input class="form-input" name="durationSec" type="number" min="0" step="1" value="${attr(item.durationSec || '')}" placeholder="24"></div>
          <div class="form-field"><label class="form-label">Площадки</label><input class="form-input" name="platforms" type="text" value="${attr(item.platforms.join(', '))}" placeholder="Instagram Reels, VK Клипы, YouTube Shorts"><div class="form-hint">Через запятую.</div></div>
          <div class="form-field"><label class="form-label">Ссылка на публикацию</label><input class="form-input" name="url" type="url" value="${attr(urlVal)}" placeholder="https://… (если уже вышла)"></div>
          <div class="form-field form-wide"><label class="form-label">Источник / визуал</label><input class="form-input" name="source" type="text" value="${attr(item.source || '')}" placeholder="Реальный геймплей; таймкод…"></div>
          <div class="form-field form-wide"><label class="form-label">CTA</label><textarea class="form-textarea" name="cta" rows="2">${esc(item.cta || '')}</textarea></div>
          <div class="form-field form-wide"><label class="form-label">Моя заметка к публикации</label><textarea class="form-textarea" name="notes" rows="2" placeholder="Что учесть, что поправить, кто ответил…">${esc(noteVal)}</textarea></div>
          <div class="form-field form-wide"><label class="form-label">Готовая подпись</label><textarea class="form-textarea" name="caption" rows="4" placeholder="Текст подписи для копирования">${esc(item.caption || '')}</textarea></div>
          <div class="form-field form-wide"><label class="form-label">Сценарий / текст публикации</label><textarea class="form-textarea form-textarea-lg" name="body" rows="12" placeholder="Полный сценарий, раскадровка, текст поста…">${esc(item.body || '')}</textarea></div>
        </div>
        ${doc ? '<div class="form-meta">Исходник: <a href="' + attr(doc.githubUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(doc.title) + '</a> · ' + esc(item.contentDoc) + '</div>' : ''}
      </div>
      <div class="drawer-foot drawer-foot-split">
        <div class="drawer-foot-left"><button class="btn btn-danger btn-sm" type="button" data-action="delete-calendar" data-id="${attr(item.id)}">${ic('trash')} Удалить</button><button class="btn btn-ghost btn-sm" type="button" data-action="duplicate-calendar" data-id="${attr(item.id)}">${ic('copy')} Дублировать</button></div>
        <div class="drawer-foot-right"><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Отмена</button><button class="btn btn-primary btn-sm" type="submit">${ic('check')} Сохранить</button></div>
      </div>
    </form>
  </aside></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
}
const COLLECTION_FORMS = {
  channels: { kind: 'channels', eyebrow: 'КАНАЛЫ', singular: 'канал', title: 'Редактировать канал', fields: [
    { name: 'name', label: 'Название', type: 'text', required: true, wide: true },
    { name: 'handle', label: 'Ник / подпись', type: 'text' },
    { name: 'url', label: 'Ссылка', type: 'url', required: true, wide: true },
    { name: 'icon', label: 'Иконка', type: 'select', options: [['instagram', 'Instagram'], ['youtube', 'YouTube'], ['telegram', 'Telegram'], ['vk', 'VK'], ['store', 'RuStore'], ['globe', 'Сайт / глобус'], ['link', 'Ссылка'], ['video', 'Видео'], ['note', 'Заметка']] },
    { name: 'accent', label: 'Цвет', type: 'color' },
    { name: 'metric', label: 'Главная метрика', type: 'text', placeholder: '7 загрузок' },
    { name: 'sub', label: 'Подпись метрики', type: 'text' },
    { name: 'note', label: 'Заметка', type: 'textarea', rows: 2, wide: true },
    { name: 'extraLabel', label: 'Доп. кнопка (текст)', type: 'text', placeholder: 'Ссылка для шапки' },
    { name: 'extraUrl', label: 'Доп. ссылка', type: 'url', wide: true }
  ], defaults: { icon: 'globe', accent: '#8ab4ff', handle: '', metric: '', sub: '', note: '', extraLabel: '', extraUrl: '' } },
  published: { kind: 'published', eyebrow: 'ЖУРНАЛ ПУБЛИКАЦИЙ', singular: 'публикацию', title: 'Редактировать запись', fields: [
    { name: 'platform', label: 'Площадка', type: 'select', options: [['Instagram', 'Instagram'], ['YouTube', 'YouTube'], ['VK', 'VK'], ['Telegram', 'Telegram'], ['RuStore', 'RuStore'], ['Другое', 'Другое']] },
    { name: 'status', label: 'Состояние', type: 'select', options: [['ok', 'Опубликовано'], ['warn', 'Есть замечание']] },
    { name: 'title', label: 'Название', type: 'text', required: true, wide: true },
    { name: 'url', label: 'Ссылка', type: 'url', required: true, wide: true },
    { name: 'note', label: 'Заметка', type: 'textarea', rows: 2, wide: true }
  ], defaults: { platform: 'Instagram', status: 'ok', title: '', url: '', note: '' } },
  prWave: { kind: 'prWave', eyebrow: 'PR · ПЕРВАЯ ВОЛНА', singular: 'касание', title: 'Редактировать PR-касание', fields: [
    { name: 'id', label: 'ID', type: 'text', placeholder: 'M-06 (авто, если пусто)' },
    { name: 'name', label: 'Кому / название', type: 'text', required: true },
    { name: 'status', label: 'Статус', type: 'select', options: [['not_sent', 'Не отправлено'], ['awaiting', 'Ждём ответ'], ['replied', 'Ответили'], ['declined', 'Отказ'], ['blocked', 'Недоступно']] },
    { name: 'sentAt', label: 'Когда отправлено', type: 'text' },
    { name: 'channel', label: 'Канал', type: 'text' },
    { name: 'contact', label: 'Контакт / ссылка', type: 'text' },
    { name: 'target', label: 'Цель / описание', type: 'text', wide: true },
    { name: 'note', label: 'Заметка', type: 'textarea', rows: 3, wide: true },
    { name: 'reply', label: 'Ответ / итог', type: 'textarea', rows: 2, wide: true }
  ], defaults: { id: '', name: '', target: '', channel: '', contact: '', sentAt: '', status: 'awaiting', note: '', reply: '' } },
  prDirectory: { kind: 'prDirectory', eyebrow: 'PR-КАТАЛОГ', singular: 'площадку', title: 'Редактировать площадку', fields: [
    { name: 'id', label: 'ID', type: 'text', placeholder: 'P27 (авто, если пусто)' },
    { name: 'priority', label: 'Приоритет', type: 'select', options: [['A', 'A — высокий'], ['B', 'B — средний'], ['C', 'C — низкий'], ['D', 'D — минимальный']] },
    { name: 'name', label: 'Название', type: 'text', required: true, wide: true },
    { name: 'type', label: 'Тип площадки', type: 'text', placeholder: 'Статья / блог, Форум, VK-сообщество…' },
    { name: 'url', label: 'Ссылка', type: 'url', required: true, wide: true },
    { name: 'audience', label: 'Аудитория', type: 'text', wide: true },
    { name: 'free', label: 'Условия / бесплатность', type: 'text', wide: true },
    { name: 'contact', label: 'Контакт', type: 'text', wide: true },
    { name: 'note', label: 'Правила и заметки', type: 'textarea', rows: 3, wide: true }
  ], defaults: { id: '', type: 'Статья / блог', name: '', url: '', priority: 'B', audience: '', free: '', contact: '', note: '' } },
  prArticles: { kind: 'prArticles', eyebrow: 'МАТЕРИАЛЫ И СТАТУСЫ', singular: 'материал', title: 'Редактировать материал', fields: [
    { name: 'title', label: 'Название', type: 'text', required: true, wide: true },
    { name: 'status', label: 'Статус', type: 'select', options: [['not_published', 'Не опубликовано'], ['draft', 'Черновик / статусы'], ['published', 'Опубликовано']] },
    { name: 'path', label: 'Путь к файлу', type: 'text', wide: true, placeholder: '05_PR/…md' },
    { name: 'note', label: 'Заметка', type: 'textarea', rows: 2, wide: true }
  ], defaults: { title: '', path: '', status: 'draft', note: '' } },
  filmParts: { kind: 'filmParts', eyebrow: 'ФИЛЬМ · ЧАСТИ', singular: 'часть фильма', title: 'Редактировать часть фильма', fields: [
    { name: 'title', label: 'Название части', type: 'text', required: true, wide: true },
    { name: 'duration', label: 'Длительность (текст)', type: 'text', placeholder: '56,1 с' },
    { name: 'poster', label: 'Постер (путь)', type: 'text', placeholder: 'assets/…jpg — можно оставить пустым' },
    { name: 'verticalPath', label: 'Файл · вертикаль', type: 'text', wide: true },
    { name: 'horizontalPath', label: 'Файл · горизонталь', type: 'text', wide: true },
    { name: 'shortCaption', label: 'Короткая подпись', type: 'textarea', rows: 4, wide: true },
    { name: 'longCaption', label: 'Длинное описание · UTM', type: 'textarea', rows: 6, wide: true }
  ], defaults: { title: '', duration: '—', poster: '', verticalPath: '', horizontalPath: '', shortCaption: '', longCaption: '' } }
};
function nextCollectionId(kind, list) {
  if (kind === 'channels') return 'ch-' + Date.now();
  if (kind === 'published') return 'pub-' + Date.now();
  if (kind === 'prArticles') return 'art-' + Date.now();
  if (kind === 'prWave') { let n = 1; list.forEach(x => { const m = /^M-(\d+)/.exec(x.id || ''); if (m) n = Math.max(n, Number(m[1]) + 1); }); return 'M-' + pad2(n); }
  if (kind === 'prDirectory') { let n = 1; list.forEach(x => { const m = /^P(\d+)/.exec(x.id || ''); if (m) n = Math.max(n, Number(m[1]) + 1); }); return 'P' + pad2(n); }
  if (kind === 'filmParts') return 'film-' + Date.now();
  return kind + '-' + Date.now();
}
function openCollectionForm(kind, id) {
  const cfg = COLLECTION_FORMS[kind]; if (!cfg) return; const list = getColl(kind); const item = id ? list.find(x => x.id === id) : null; if (id && !item) return;
  if (!item && kind === 'channels') { /* no-op */ }
  const values = Object.assign({}, cfg.defaults || {}, item || {});
  if (kind === 'prWave' && item) { const ps = prState(item); values.status = ps.status; values.reply = ps.reply; }
  const fields = cfg.fields.map(f => {
    if (f.name === 'id' && item) return formFieldHtml(Object.assign({}, f, { readonly: true }), values, true);
    return formFieldHtml(f, values, !!item);
  }).join('');
  const html = `<div class="modal-backdrop"><div class="modal form-modal" role="dialog" aria-modal="true" aria-label="${attr(cfg.title)}">
    <form data-form="collection-form" data-kind="${attr(kind)}" data-orig-id="${attr(item ? item.id : '')}">
      <div class="modal-head"><div class="modal-head-main"><div class="modal-eyebrow">${esc(cfg.eyebrow)}</div><div class="modal-title">${esc(item ? cfg.title : 'Новый ' + cfg.singular)}</div><div class="modal-sub">${item ? 'Изменения сохраняются в этом браузере.' : 'Заполни поля и сохрани — карточка появится в разделе.'}</div></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="modal-body"><div class="form-grid">${fields}</div></div>
      <div class="modal-actions form-actions">
        ${item ? '<button class="btn btn-danger btn-sm" type="button" data-action="delete-collection" data-kind="' + attr(kind) + '" data-id="' + attr(item.id) + '">' + ic('trash') + ' Удалить</button>' : ''}
        <span style="flex:1"></span><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Отмена</button><button class="btn btn-primary btn-sm" type="submit">${ic('check')} Сохранить</button>
      </div>
    </form>
  </div></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
  setTimeout(() => { const el = $('#modal-root input:not([disabled]), #modal-root textarea'); if (el) el.focus(); }, 60);
}
const CAP_PLATFORM_LABELS = { youtube: 'YouTube', vk: 'VK', instagram: 'Instagram', telegram: 'Telegram' };
function normCap(v) { if (!v) return null; if (typeof v === 'string') return { caption: v }; return typeof v === 'object' ? v : null; }
function capText(c, withTitle) {
  if (!c) return '';
  let t = '';
  if (withTitle && c.title) t += String(c.title).trim() + '\n\n';
  t += String(c.caption || c.text || c.description || '').trim();
  const h = Array.isArray(c.hashtags) ? c.hashtags.join(' ') : String(c.hashtags || '').trim();
  if (h) { const first = h.split(/\s+/)[0]; if (!first || !t.includes(first)) t += (t ? '\n\n' : '') + h; }
  return t.trim();
}
function capCardHtml(label, text) {
  if (!text) return '';
  return '<div class="caption-card"><div class="caption-card-head"><strong>' + esc(label) + '</strong><div class="caption-actions"><button class="btn btn-soft btn-xs" type="button" data-copy="' + attr(text) + '" data-copy-msg="Текст скопирован">' + ic('copy') + ' Копировать</button></div></div><div class="caption-text">' + esc(text) + '</div></div>';
}
function capTabsHtml(active, action) {
  return FILM_PLATFORMS.map(p => '<button class="seg-btn' + (p.id === active ? ' active' : '') + '" type="button" data-action="' + action + '" data-platform="' + p.id + '">' + esc(CAP_PLATFORM_LABELS[p.id] || p.label) + '</button>').join('');
}
function platformCapFileHtml(cap, active, fallbackVertical, fallbackHorizontal) {
  const forceVertical = !!(fallbackVertical && fallbackHorizontal && fallbackVertical !== fallbackHorizontal && active !== 'telegram');
  const file = forceVertical ? fallbackVertical : ((cap && (cap.file || cap.filePath)) || (active === 'youtube' ? fallbackHorizontal : fallbackVertical) || '');
  let fmt = cap && (cap.format || cap.fileFormat) ? String(cap.format || cap.fileFormat) : '';
  let note = cap && cap.notes ? String(cap.notes) : '';
  if (forceVertical) { fmt = (active === 'youtube' ? 'YouTube Shorts' : 'VK Клипы') + ' · вертикаль 1080×1920 (9:16), как Instagram Reels'; note = 'Для публикации используется вертикальный файл (как для Instagram Reels).'; }
  return '<div class="platform-file"><b>Файл для ' + esc(CAP_PLATFORM_LABELS[active] || active) + ':</b> ' + esc(file) + (fmt ? '<br><b>Формат:</b> ' + esc(fmt) : '') + (note ? '<br>' + esc(note) : '') + '</div>';
}
function openFilmModal(id) {
  const part = getFilmParts().find(x => x.id === id); if (!part) return;
  activeFilmId = id;
  const fs = filmState(part);
  const caps = part.captions || {};
  const anyCaps = FILM_PLATFORMS.some(p => normCap(caps[p.id]));
  const active = FILM_PLATFORMS.some(p => p.id === activeFilmPlatform) && normCap(caps[activeFilmPlatform]) ? activeFilmPlatform : (FILM_PLATFORMS.find(p => normCap(caps[p.id])) || { id: activeFilmPlatform || 'youtube' }).id;
  activeFilmPlatform = active;
  const cap = normCap(caps[active]);
  const pathLine = (label, value) => `<div class="media-item" style="padding:8px 9px"><span class="media-badge">${label}</span><div class="media-item-main"><div class="media-path-row" style="margin-top:0"><span class="media-path" style="color:var(--text-2)">${esc(value)}</span><button class="media-copy" type="button" data-copy="${attr(value)}" data-copy-msg="Путь скопирован — вставь в Проводник">${ic('copy')} Копировать путь</button></div></div></div>`;
  const plats = FILM_PLATFORMS.map(p => '<button class="plat-btn' + (fs[p.id] ? ' active' : '') + '" type="button" data-action="toggle-film" data-film-id="' + attr(part.id) + '" data-platform="' + p.id + '" title="Переключить статус «Опубликовано»: ' + CAP_PLATFORM_LABELS[p.id] + '"><span class="check">' + (fs[p.id] ? ic('check') : '') + '</span>' + esc(CAP_PLATFORM_LABELS[p.id]) + '</button>').join('');
  let capView = '';
  if (anyCaps) {
    if (cap) {
      const full = capText(cap, true);
      const notes = cap.notes ? '<div class="detail-value" style="font-size:11px;color:var(--muted);margin-top:8px">' + esc(String(cap.notes)) + '</div>' : '';
      capView = '<div class="caption-block">' + capCardHtml('Готовая подпись · ' + (CAP_PLATFORM_LABELS[active] || active), full) + '</div>' +
        (cap.link ? '<div class="caption-block">' + capCardHtml('Ссылка / CTA для ' + (CAP_PLATFORM_LABELS[active] || active), String(cap.link)) + '</div>' : '') +
        platformCapFileHtml(cap, active, part.verticalPath, part.horizontalPath) + notes;
    } else {
      capView = '<div class="empty-state" style="padding:14px">Для этой площадки подпись ещё не заполнена. Выбери вкладку с готовой подписью или открой релиз-кит.</div>';
    }
  } else {
    capView = captionCard('Короткая подпись', part.shortCaption) + captionCard('Длинное описание', part.longCaption);
  }
  const html = `<div class="drawer-backdrop" data-close-backdrop><aside class="drawer" role="dialog" aria-modal="true" aria-label="Материалы части ${part.n}">
    <div class="drawer-head">
      <div class="modal-head-main">
        <div class="modal-eyebrow">ФИЛЬМ «ИСТОРИЯ ОДНОГО ЗАБЕГА» · ЧАСТЬ ${part.n} / ${getFilmParts().length}</div>
        <div class="modal-title">${esc(part.title)}</div>
        <div class="modal-sub">${esc(part.duration)} · 1080×1920 / 1920×1080 · <span class="pill pill-green">Готово</span></div>
      </div>
      <button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button>
    </div>
    <div class="drawer-body">
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>Отметки площадок</h4><span class="film-count">${filmDoneCount(part)}/4</span></div>
        <div class="film-platforms" style="margin-bottom:8px">${plats}</div>
        <div class="detail-value" style="font-size:10.5px;color:var(--muted)">Зелёная плашка — «Опубликовано», серая — нет. Нажми на плашку, чтобы поставить или снять отметку (с подтверждением; статус меняется в Студии, реальная отправка — кнопкой «Опубликовать»). Подписи ниже — отдельные для каждой площадки.</div>
      </div>
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>Подписи по площадкам</h4><span class="pill pill-green">${Object.keys(caps).filter(k => normCap(caps[k])).length || 4} площадки</span></div>
        <div class="seg-control caption-tabs" role="tablist" aria-label="Площадка">${capTabsHtml(active, 'film-platform-tab')}</div>
        ${capView}
      </div>
      <div class="drawer-section">
        <div class="drawer-section-title"><h4>Файлы</h4></div>
        ${pathLine('Вертикаль', part.verticalPath)}
        ${pathLine('Горизонталь', part.horizontalPath)}
      </div>
      <div class="drawer-section">
        <div class="detail-item"><div class="detail-label">Важно</div><div class="detail-value">В описаниях фильма писать «анимационный фильм», а не «реальный геймплей». Реальный геймплей — отдельный ролик 33 секунды и ролик «4 правила» от 23.12.2026. Не обещать установки, обзоры и фичеринг; бюджет 0 ₽.</div></div>
      </div>
    </div>
    <div class="drawer-foot"><button class="btn btn-ghost btn-sm" type="button" data-action="edit-collection" data-kind="filmParts" data-id="${attr(part.id)}">${ic('edit')} Редактировать часть</button>${studioMaterial('film-' + part.n) ? '<button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="film-' + attr(part.n) + '">' + ic('send') + ' Опубликовать</button>' : ''}<span style="flex:1"></span><button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button><button class="btn btn-primary btn-sm" type="button" data-action="close-modal">${ic('check')} Готово</button></div>
  </aside></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
}
function openReelCaptionsModal(platform) {
  const rp = (data.publicationCaptions && data.publicationCaptions.reels_4rules) || {};
  const active = FILM_PLATFORMS.some(p => p.id === platform) ? platform : (FILM_PLATFORMS.find(p => normCap(rp[p.id])) || { id: 'instagram' }).id;
  activeReelPlatform = active;
  const cap = normCap(rp[active]);
  const label = CAP_PLATFORM_LABELS[active] || active;
  let body = '';
  if (cap) {
    const full = capText(cap, true);
    body = '<div class="caption-block">' + capCardHtml('Готовая подпись · ' + label, full) + '</div>' +
      (cap.link ? '<div class="caption-block">' + capCardHtml('Ссылка / CTA для ' + label, String(cap.link)) + '</div>' : '') +
      platformCapFileHtml(cap, active, '04_Content/media/reels/SZR_vertical_1080x1920_pravila_real.mp4', '04_Content/media/reels/SZR_vertical_1080x1920_pravila_real.mp4') +
      (cap.notes ? '<div class="detail-value" style="font-size:11px;color:var(--muted);margin-top:8px">' + esc(String(cap.notes)) + '</div>' : '');
  } else { body = '<div class="empty-state" style="padding:14px">Подпись для площадки не найдена — открой файл captions_real.md в медиатеке.</div>'; }
  const html = `<div class="modal-backdrop"><div class="modal" style="max-width:760px" role="dialog" aria-modal="true" aria-label="Подписи ролика «4 правила» по площадкам">
    <div class="modal-head"><div class="modal-head-main"><div class="modal-eyebrow">РЕАЛЬНЫЙ ГЕЙМПЛЕЙ · 23.12.2026 · 29,75 С · 1080×1920 · 60 FPS</div><div class="modal-title">Ролик «4 правила выживания» — подписи по площадкам</div><div class="modal-sub">Отдельная готовая подпись для каждой площадки. Отметки «Опубликовано» переключаются плашками площадок на карточке ролика; реальная публикация — только после подтверждения.</div></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="modal-body">
      <div class="seg-control caption-tabs" role="tablist" aria-label="Площадка">${capTabsHtml(active, 'reel-platform-tab')}</div>
      ${body}
      <div class="platform-file"><b>Мастер для всех площадок:</b> 04_Content/media/reels/SZR_vertical_1080x1920_pravila_real.mp4 — только вертикаль 1080×1920, 60 fps, 54,35 МБ, реальный геймплей.<br><b>Обложка:</b> SZR_vertical_cover_1080x1920_real.jpg · <b>Постер:</b> SZR_vertical_poster_frame_1080x1920_real.jpg<br><b>Фактчек:</b> доступны 3 героя, ещё 3 — скоро; 2 режима; 6 предметов снаряжения; 5 навыков в Ангаре; есть реклама с вознаграждением и внутриигровые покупки. Не писать «без рекламы» и «офлайн».</div>
    </div>
    <div class="modal-actions form-actions">${studioMaterial('reel-4rules') ? '<button class="btn btn-primary btn-sm" type="button" data-action="studio-publish" data-ready-id="reel-4rules">' + ic('send') + ' Опубликовать ролик</button>' : ''}<button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">Закрыть</button><button class="btn btn-primary btn-sm" type="button" data-action="close-modal">${ic('check')} Готово</button></div>
  </div></div>`;
  $('#modal-root').innerHTML = html; updateBodyLock();
}
function closeSearchInternal() {
  const root = $('#search-root'); if (root) root.innerHTML = '';
  ui.searchResults = []; ui.searchIndex = 0; ui.searchQuery = '';
  updateBodyLock();
}
function buildSearchIndex() {
  const items = [];
  getItems().forEach(it => items.push({ group: 'Доски · ' + BOARD_DEFS[boardOfType(it.type)].title, icon: 'columns', title: typeLabel(it.type) + ' · ' + it.title, sub: statusInfo(it.type, it.status).label + ((it.dueDate || it.date) ? ' · ' + formatCalDate(it.dueDate || it.date) : '') + (it.note ? ' · ' + it.note.replace(/\s+/g, ' ').slice(0, 70) : ''), hay: [it.title, it.note, it.status, typeLabel(it.type), (it.tags || []).join(' ')].join(' '), go: { view: 'boards', kind: 'item', id: it.id, board: boardOfType(it.type) } }));
  allCalendar().forEach(x => items.push({ group: 'Контент-план', icon: 'send', title: x.id + ' · ' + x.title, sub: formatCalDate(x.date) + ' · ' + x.timeMsk + ' МСК · ' + x.type + ' · ' + (STAGES[calState(x).stage] || STAGES.planned).label, hay: [x.id, x.title, x.body, x.caption, x.notes, x.source, x.cta, x.pillar, x.platforms.join(' ')].join(' '), go: { view: 'publications', kind: 'calendar', id: x.id } }));
  getChecklists().forEach(l => l.items.forEach(it => items.push({ group: 'Чек-листы', icon: 'checks', title: it.text, sub: l.title + ' · ' + (isChecked(it) ? 'выполнено' : 'не выполнено'), hay: [it.text, l.title].join(' '), go: { view: 'checklists', kind: 'checklist', checklistId: l.id, itemId: it.id } })));
  getNotes().forEach(n => items.push({ group: 'Заметки', icon: 'note', title: n.title || 'Без названия', sub: (n.body || '').replace(/\s+/g, ' ').slice(0, 110), hay: [n.title, n.body, (n.tags || []).join(' ')].join(' '), go: { view: 'notes', kind: 'note', id: n.id } }));
  getFilmParts().forEach(p => items.push({ group: 'Фильм', icon: 'film', title: 'Часть ' + p.n + ' · ' + p.title, sub: p.duration + ' · подписи и файлы', hay: [p.title, p.shortCaption, p.longCaption, p.verticalPath, p.horizontalPath, 'часть ' + p.n].join(' '), go: { view: 'publications', kind: 'film', id: p.id } }));
  data.media.groups.forEach(g => g.items.forEach(it => items.push({ group: 'Медиатека', icon: 'video', title: it.label, sub: g.title + ' · ' + it.meta, hay: [it.label, it.note, it.meta, it.path, g.title].join(' '), go: { view: 'media', kind: 'media' } })));
  getColl('channels').forEach(c => items.push({ group: 'Каналы', icon: 'globe', title: c.name + ' · ' + c.handle, sub: c.metric + ' · ' + c.url, hay: [c.name, c.handle, c.note, c.url, c.metric].join(' '), go: { view: 'channels', kind: 'channel' } }));
  getColl('published').forEach(p => items.push({ group: 'Опубликовано', icon: 'external', title: p.title, sub: p.platform + ' · ' + p.url, hay: [p.platform, p.title, p.note, p.url].join(' '), go: { view: 'channels', kind: 'channel' } }));
  getColl('prWave').forEach(p => items.push({ group: 'PR · первая волна', icon: 'send', title: p.id + ' · ' + p.name, sub: p.channel + (p.sentAt ? ' · отправлено ' + p.sentAt : ''), hay: [p.id, p.name, p.target, p.channel, p.note, p.contact].join(' '), go: { view: 'channels', kind: 'channel' } }));
  getColl('prDirectory').forEach(d => items.push({ group: 'PR-каталог', icon: 'globe', title: d.id + ' · ' + d.name, sub: d.type + ' · приоритет ' + d.priority + ' · ' + d.url, hay: [d.id, d.name, d.type, d.audience, d.note, d.contact, d.url].join(' '), go: { view: 'channels', kind: 'channel' } }));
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
    const shortcuts = [['boards', 'columns', 'Доски: задачи, планы, события'], ['publications', 'send', 'Публикации и контент-план'], ['media', 'video', 'Медиатека и пути к файлам'], ['checklists', 'checks', 'Чек-листы'], ['channels', 'globe', 'Каналы, PR и журнал публикаций'], ['docs', 'file', 'Документы и отчёты'], ['notes', 'note', 'Заметки']];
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
  const html = `<div class="search-overlay"><div class="search-box" role="dialog" aria-modal="true" aria-label="Глобальный поиск"><div class="search-input-wrap">${ic('search')}<input class="search-input" id="global-search" type="text" placeholder="Задачи, планы, события, публикации, чек-листы, заметки, файлы, PR…" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div><div class="search-results" id="search-results">${searchResultsHtml('')}</div><div class="search-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> выбрать</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> закрыть</span></div></div></div>`;
  $('#search-root').innerHTML = html; updateBodyLock();
  setTimeout(() => { const inp = $('#global-search'); if (inp) inp.focus(); }, 30);
}
function chooseSearchResult(index) {
  const r = ui.searchResults && ui.searchResults[index]; if (!r) return;
  const go = r.go; closeSearchInternal();
  if (go.kind === 'item') { ui.boards.current = go.board || 'tasks'; if (currentView === 'boards') { rerender(true); openItemModal(go.id); } else navigateToThen('boards', () => openItemModal(go.id)); }
  else if (go.kind === 'calendar') { navigateToThen('publications', () => openCalendarModal(go.id)); }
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
  const y = window.scrollY; renderView();
  const el = $(sel);
  if (el) { el.focus(); try { const n = el.value.length; el.setSelectionRange(n, n); } catch (e) {} }
  requestAnimationFrame(() => window.scrollTo(0, y));
}
function addChecklistItem(listId, text, dueDate) {
  const list = getChecklists().find(l => l.id === listId); if (!list) return;
  const now = Date.now(); const due = dueDate || '';
  if (list.custom) {
    const cl = (state.customLists || []).find(l => l.id === listId); if (!cl) return;
    cl.items.push({ id: 'custom:' + now, text, dueDate: due, done: false });
  } else {
    if (!state.extraItems) state.extraItems = {};
    if (!state.extraItems[listId]) state.extraItems[listId] = [];
    state.extraItems[listId].push({ id: 'extra:' + now, text, dueDate: due, group: 'Добавлено вручную', done: false });
  }
  saveState(); searchIndexCache = null;
}
function removeChecklistItem(listId, itemId) {
  deleteChecklistItemById(itemId); searchIndexCache = null;
  logActivity('Удалён пункт чек-листа', 'delete'); saveState();
  rerender(true); toast('Пункт удалён');
}
function resetChecklist(listId) {
  const list = getChecklists().find(l => l.id === listId); if (!list) return;
  if (!window.confirm('Сбросить все отметки в чек-листе «' + list.title + '»?')) return;
  list.items.forEach(item => { state.checks[item.id] = false; });
  saveState(); rerender(true); toast('Отметки сброшены');
}
function exportBackup() {
  const payload = { app: 'zgames-workdesk', version: 3, exportedAt: new Date().toISOString(), overlay: state };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); const url = URL.createObjectURL(blob);
  a.href = url; a.download = 'zgames-workdesk-backup-' + todayKey() + '.json';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast('Резервная копия скачана');
}
async function importBackupFile(file) {
  try {
    const text = await file.text(); const parsed = JSON.parse(text); const imported = parsed.overlay || parsed.state || parsed;
    if (!imported || typeof imported !== 'object' || (!('checks' in imported) && !('notes' in imported) && !('calendar' in imported) && !('itemOverrides' in imported) && !('customItems' in imported) && !('settings' in imported))) throw new Error('bad backup');
    if (!window.confirm('Заменить локальные изменения данными из резервной копии? Текущие отметки, заметки, доски и настройки будут перезаписаны, но сначала сохранятся в резервных копиях браузера.')) return;
    createSnapshot('перед импортом', true);
    state = normalizeState(imported);
    applyTheme(state.theme || 'dark'); saveState(); searchIndexCache = null; renderView(); toast('Данные из копии загружены · прежняя версия — в резервных копиях');
  } catch (e) { toast('Не получилось импортировать: файл повреждён или это не резервная копия', 'error'); }
}
function resetLocal() {
  if (!window.confirm('Сбросить ВСЕ локальные изменения: доски, задачи, планы, события, отметки, статусы, заметки, чек-листы, PR и фильм? Текущая версия сначала сохранится в резервных копиях браузера — её можно будет восстановить в Настройках.')) return;
  createSnapshot('перед сбросом', true);
  const theme = document.documentElement.getAttribute('data-theme') || 'dark';
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  state = blankState(); state.theme = theme; applyTheme(theme); saveState(); searchIndexCache = null; renderView(); rerender(true); toast('Локальные изменения сброшены · прежняя версия сохранена в резервных копиях');
}
function restoreBackupById(id) {
  const bk = getBackups().find(x => x.id === id); if (!bk) { toast('Резервная копия не найдена', 'error'); return; }
  if (!window.confirm('Восстановить состояние от ' + formatBackupTime(bk.at) + ' («' + bk.reason + '»)? Текущее состояние сначала сохранится в резервных копиях.')) return;
  createSnapshot('перед восстановлением', true);
  state = normalizeState(JSON.parse(JSON.stringify(bk.state))); applyTheme(state.theme || 'dark'); saveState(); searchIndexCache = null; closeModalInternal(); renderChrome(); renderView(); rerender(true); toast('Восстановлено состояние от ' + formatBackupTime(bk.at));
}
function downloadBackupById(id) {
  const bk = getBackups().find(x => x.id === id); if (!bk) { toast('Копия не найдена', 'error'); return; }
  const payload = { app: 'zgames-workdesk', version: 3, exportedAt: new Date().toISOString(), backupAt: bk.at, reason: bk.reason, overlay: bk.state };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); const url = URL.createObjectURL(blob); a.href = url; a.download = 'zgames-workdesk-backup-' + String(bk.at || '').slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1200); toast('Копия скачана');
}
function updateTheme(value) { applyTheme(value); saveState(); rerender(true); }
function openNewChecklistModal() {
  const html = '<div class="modal-backdrop"><div class="modal" style="max-width:460px" role="dialog" aria-modal="true" aria-label="Новый чек-лист"><div class="modal-head"><div class="modal-head-main"><div class="modal-eyebrow">НОВЫЙ СПИСОК</div><div class="modal-title">Новый чек-лист</div><div class="modal-sub">Например: «Монтаж Reels» или «Подготовка к релизу».</div></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Закрыть">' + ic('x') + '</button></div><div class="modal-body"><form id="new-checklist-form"><label class="form-label" for="new-checklist-name">Название</label><input class="form-input" id="new-checklist-name" type="text" maxlength="80" placeholder="Название чек-листа" autocomplete="off"><div class="modal-actions form-actions"><button class="btn btn-primary" type="submit">' + ic('plus') + ' Создать чек-лист</button><button class="btn btn-ghost" type="button" data-action="close-modal">Отмена</button></div></form></div></div></div>';
  $('#modal-root').innerHTML = html; updateBodyLock(); setTimeout(() => { const inp = $('#new-checklist-name'); if (inp) inp.focus(); }, 50);
}
function saveItemFromForm(form) {
  const orig = form.dataset.origId || ''; const old = orig ? findItem(orig) : null;
  const type = form.elements.type.value; const title = (form.elements.title.value || '').trim();
  if (!title) { toast('Введи название', 'error'); try { form.elements.title.focus(); } catch (e) {} return; }
  const vals = { title, type, status: form.elements.status.value, date: form.elements.date.value || '', dueDate: form.elements.dueDate.value || '', time: form.elements.time.value || '', priority: form.elements.priority.value || 'medium', recurrence: form.elements.recurrence.value || 'none', tags: (form.elements.tags.value || '').split(',').map(x => x.trim()).filter(Boolean), link: (form.elements.link.value || '').trim(), note: form.elements.note.value || '', pinned: !!form.elements.pinned.checked };
  if (!statusList(type).some(s => s.id === vals.status)) vals.status = firstStatus(type);
  if (!old) {
    const dupNew = findDuplicateAnywhere(title, '');
    if (dupNew) { toast('Такая карточка уже есть: «' + dupNew.title + '» (' + typeLabel(dupNew.type) + ') — дубли не создаём', 'error'); return; }
    const it = createItem(vals); logActivity('Создано: ' + typeLabel(it.type) + ' «' + it.title + '»' + ((it.dueDate || it.date) ? ' · ' + formatCalDate(it.dueDate || it.date) : ''), 'create'); saveState();
    closeModalInternal(); rerender(true); toast('Создано: ' + typeLabel(it.type) + ' «' + it.title + '»'); return;
  }
  const typeChanged = old.type !== type;
  if (typeChanged || normCardTitle(old.title) !== normCardTitle(title)) { const dupEdit = findDuplicateAnywhere(title, orig); if (dupEdit) { toast('Уже есть карточка «' + dupEdit.title + '» (' + typeLabel(dupEdit.type) + ') — дубли не создаём', 'error'); return; } }
  const patch = Object.assign({}, vals); delete patch.status;
  if (typeChanged) {
    patch.status = vals.status; patch.completedAt = isTerminalStatus(type, vals.status) ? (old.completedAt || new Date().toISOString()) : '';
    updateItem(orig, patch); logActivity('Изменено: «' + vals.title + '»', 'edit'); saveState();
    closeModalInternal(); rerender(true); toast('Сохранено'); return;
  }
  const dateChanged = (old.date || '') !== vals.date || (old.dueDate || '') !== vals.dueDate;
  updateItem(orig, patch);
  if (dateChanged) logActivity('Даты: «' + vals.title + '» · ' + ([vals.date ? 'план ' + formatCalDate(vals.date) : '', vals.dueDate ? 'срок ' + formatCalDate(vals.dueDate) : ''].filter(Boolean).join(' · ') || 'без дат'), 'move');
  if (old.status !== vals.status) {
    const res = applyStatusChange(orig, vals.status, true);
    if (res && res.repeatNext) toast('Повтор: «' + vals.title + '» перенесено на ' + formatCalDate(res.repeatNext));
    else toast('Статус: «' + vals.title + '» → ' + statusInfo(type, vals.status).label);
  } else {
    logActivity('Изменено: «' + vals.title + '»', 'edit'); saveState(); toast('Сохранено');
  }
  closeModalInternal(); rerender(true);
}
function saveCalendarFromForm(form) {
  const id = form.dataset.calId; const item = allCalendar().find(x => x.id === id); if (!item) return;
  const title = (form.elements.title.value || '').trim(); if (!title) { toast('Введи название', 'error'); return; }
  const dateVal = form.elements.date.value || ''; if (!dateVal) { toast('Укажи дату', 'error'); return; }
  const patch = { title, date: dateVal, timeMsk: form.elements.timeMsk.value || '', type: form.elements.type.value || item.type, pillar: form.elements.pillar.value || '', format: form.elements.format.value || '', durationSec: form.elements.durationSec.value || '', platforms: (form.elements.platforms.value || '').split(',').map(x => x.trim()).filter(Boolean), stage: form.elements.stage.value || 'planned', url: (form.elements.url.value || '').trim(), source: form.elements.source.value || '', cta: form.elements.cta.value || '', notes: form.elements.notes.value || '', caption: form.elements.caption.value || '', body: form.elements.body.value || '', updatedAt: new Date().toISOString() };
  updateCalendarItem(id, patch);
  logActivity('Публикация: «' + title + '» · ' + formatCalDate(dateVal) + ' · ' + ((STAGES[patch.stage] || { label: patch.stage }).label), 'edit'); saveState();
  closeModalInternal(); rerender(true); toast('Публикация сохранена');
}
function saveCheckItemFromForm(form) {
  const listId = form.dataset.listId, itemId = form.dataset.itemId; const text = (form.elements.text.value || '').trim();
  if (!text) { toast('Введи текст пункта', 'error'); return; }
  updateChecklistItemFields(itemId, { text, hint: form.elements.hint.value || '', dueDate: form.elements.dueDate.value || '' });
  logActivity('Изменён пункт чек-листа: «' + trunc(text, 50) + '»', 'edit'); saveState();
  closeModalInternal(); rerender(true); toast('Пункт сохранён');
}
function saveCheckMetaFromForm(form) {
  const listId = form.dataset.listId; const title = (form.elements.title.value || '').trim(); if (!title) { toast('Введи название', 'error'); return; }
  updateChecklistMeta(listId, { title, description: form.elements.description.value || '', icon: form.elements.icon.value || 'check' });
  logActivity('Изменён чек-лист: «' + title + '»', 'edit'); saveState();
  closeModalInternal(); rerender(true); toast('Чек-лист сохранён');
}
function saveCollectionFromForm(form) {
  const kind = form.dataset.kind; const orig = form.dataset.origId || ''; const cfg = COLLECTION_FORMS[kind]; if (!cfg) return;
  const list = ensureColl(kind); const existing = orig ? list.find(x => x.id === orig) : null;
  const values = {};
  cfg.fields.forEach(f => { const el = form.elements[f.name]; if (!el) return; if (f.type === 'color') values[f.name] = el.value || f.default || '#8ab4ff'; else values[f.name] = String(el.value || '').trim(); });
  if (!values.name && cfg.fields.some(f => f.name === 'name')) { toast('Заполни название', 'error'); return; }
  if (!values.name && cfg.fields.some(f => f.name === 'title')) values.name = values.title;
  if (existing) {
    const keepId = existing.id; Object.assign(existing, values, { id: keepId });
    if (kind === 'prWave') { const x = state.pr[existing.id] || {}; x.status = existing.status || 'awaiting'; x.reply = existing.reply || ''; state.pr[existing.id] = x; }
    logActivity('Изменено: ' + (existing.name || existing.title || existing.id), 'edit'); saveColl(kind); closeModalInternal(); rerender(true); toast('Сохранено'); return;
  }
  let id = (values.id || '').trim();
  if (!id) id = nextCollectionId(kind, list);
  if (list.some(x => x.id === id)) { toast('ID «' + id + '» уже занят', 'error'); return; }
  if (kind === 'channels') { if (!values.icon) values.icon = 'globe'; if (!values.accent) values.accent = '#8ab4ff'; }
  const item = Object.assign({}, values, { id });
  if (kind === 'filmParts') { item.n = list.reduce((m, x) => Math.max(m, Number(x.n) || 0), 0) + 1; if (!item.duration) item.duration = '—'; }
  if (kind === 'prArticles' && !item.status) item.status = 'draft';
  if (kind === 'published' && !item.status) item.status = 'ok';
  if (kind === 'prDirectory' && !item.priority) item.priority = 'B';
  list.push(item);
  if (kind === 'prWave') { if (!state.pr) state.pr = {}; state.pr[id] = { status: item.status || 'awaiting', reply: item.reply || '' }; }
  logActivity('Создано: ' + (item.name || item.title || id), 'create'); saveColl(kind); closeModalInternal(); rerender(true); toast('Добавлено');
}
function handleClick(e) {
  const t = e.target; if (!(t instanceof Element)) return;
  if (t.classList.contains('search-overlay')) { closeSearchInternal(); return; }
  if (t.classList.contains('modal-backdrop') || t.classList.contains('drawer-backdrop')) { closeModalInternal(); return; }
  const shortcut = t.closest('[data-search-shortcut]'); if (shortcut) { const v = shortcut.dataset.searchShortcut; closeSearchInternal(); navigate(v); return; }
  const searchRes = t.closest('[data-search-index]'); if (searchRes) { chooseSearchResult(Number(searchRes.dataset.searchIndex)); return; }
  const nav = t.closest('[data-nav]'); if (nav) { navigate(nav.dataset.nav); return; }
  const boardSwitch = t.closest('[data-board-switch]');
  if (boardSwitch) { ui.boards.current = boardSwitch.dataset.boardSwitch; ui.boards.search = ''; ui.boards.priority = 'all'; rerender(true); window.scrollTo(0, 0); return; }
  const boardView = t.closest('[data-board-view]');
  if (boardView) { ui.boards.view[ui.boards.current] = boardView.dataset.boardView; rerender(true); return; }
  const boardDateField = t.closest('[data-board-datefield]');
  if (boardDateField) { ui.boards.dateField[ui.boards.current] = boardDateField.dataset.boardDatefield; rerender(true); return; }
  const weekTab = t.closest('[data-week]'); if (weekTab) { ui.cal.week = weekTab.dataset.week; rerender(true); return; }
  const upRow = t.closest('.up-row'); if (upRow) { openCalendarModal(upRow.dataset.calendarId); return; }
  const calRow = t.closest('.cal-row'); if (calRow && !t.closest('select,button,a,input,textarea')) { openCalendarModal(calRow.dataset.calendarId); return; }
  const kcard = t.closest('.kcard'); if (kcard && !t.closest('button,a,input,select,textarea')) { openItemModal(kcard.dataset.itemId); return; }
  const noteSelect = t.closest('[data-note-select]'); if (noteSelect) { ui.notes.selectedId = noteSelect.dataset.noteSelect; ui.notes.justCreated = false; renderView(); return; }
  const openNote = t.closest('[data-open-note]'); if (openNote) { ui.notes.selectedId = openNote.dataset.openNote; ui.notes.search = ''; navigate('notes'); return; }
  const cp = t.closest('[data-copy]'); if (cp) { e.preventDefault(); copyStyleButton(cp); copyText(cp.dataset.copy, cp.dataset.copyMsg || 'Скопировано'); return; }
  const actEl = t.closest('[data-action]');
  if (actEl) {
    e.preventDefault(); const act = actEl.dataset.action;
    if (act === 'close-modal') { closeModalInternal(); return; }
    if (act === 'studio-refresh') { studioRefresh(true); return; }
    if (act === 'studio-start') { studioStart(); return; }
    if (act === 'studio-publish') { studioOpenPublish(actEl.dataset.readyId); return; }
    if (act === 'studio-publish-plan') { studioOpenPlanPublish(actEl.dataset.planId); return; }
    if (act === 'studio-publish-confirm') { studioPublishConfirm(actEl.dataset.readyId); return; }
    if (act === 'studio-manual-confirm') { studioManualConfirm(actEl.dataset.readyId); return; }
    if (act === 'studio-manual-mark') { studioManualMarkPublished(actEl.dataset.readyId, actEl.dataset.platform); return; }
    if (act === 'studio-publish-cancel') { studioPublishCancel(actEl.dataset.readyId, actEl); return; }
    if (act === 'studio-unpublish') { studioUnpublishPlatform(actEl.dataset.readyId, actEl.dataset.platform); return; }
    if (act === 'new-note') { createNote(); return; }
    if (act === 'open-film') { openFilmModal(actEl.dataset.filmId); return; }
    if (act === 'film-platform-tab') { activeFilmPlatform = actEl.dataset.platform || 'youtube'; if (activeFilmId) openFilmModal(activeFilmId); return; }
    if (act === 'open-reel-captions') { openReelCaptionsModal(actEl.dataset.platform || 'instagram'); return; }
    if (act === 'reel-platform-tab') { openReelCaptionsModal(actEl.dataset.platform || 'instagram'); return; }
    if (act === 'toggle-film') { studioToggleFilm(actEl.dataset.filmId, actEl.dataset.platform); return; }
    if (act === 'new-item') { openItemModal(null, { type: actEl.dataset.itemType || 'task', status: actEl.dataset.itemStatus || '', today: actEl.dataset.defaultToday === '1' }); return; }
    if (act === 'convert-item') { convertItem(actEl.dataset.itemId, actEl.dataset.targetType); return; }
    if (act === 'edit-item') { openItemModal(actEl.dataset.itemId); return; }
    if (act === 'delete-item') {
      const it = findItem(actEl.dataset.itemId); if (!it) return;
      if (!window.confirm('Удалить «' + it.title + '»? Это действие нельзя отменить.')) return;
      deleteItemRaw(it.id); logActivity('Удалено: «' + it.title + '»', 'delete'); saveState(); closeModalInternal(); rerender(true); toast('Удалено');
      return;
    }
    if (act === 'duplicate-item') {
      const src = findItem(actEl.dataset.itemId); if (!src) return;
      const now = new Date().toISOString(); const copy = JSON.parse(JSON.stringify(src)); copy.id = newItemId(src.type); copy.title = src.title + ' (копия)'; copy.status = firstStatus(src.type); copy.completedAt = ''; copy.pinned = false; copy.createdAt = now; copy.updatedAt = now; delete copy.lastDoneAt;
      saveCustomItem(copy); logActivity('Дублировано: «' + src.title + '»', 'create'); saveState(); closeModalInternal();
      if (currentView === 'boards') rerender(true); else navigate('boards');
      setTimeout(() => openItemModal(copy.id), currentView === 'boards' ? 20 : 120); toast('Создана копия');
      return;
    }
    if (act === 'toggle-item-done') {
      const it = findItem(actEl.dataset.itemId); if (!it) return;
      const next = isTerminalStatus(it.type, it.status) ? firstStatus(it.type) : 'done';
      applyStatusChange(it.id, next); rerender(true); return;
    }
    if (act === 'focus-done') {
      const it = findItem(actEl.dataset.itemId); if (!it) return;
      applyStatusChange(it.id, 'done'); rerender(true); return;
    }
    if (act === 'postpone-item') {
      const it = findItem(actEl.dataset.itemId); if (!it) return; const days = Number(actEl.dataset.days || 1);
      const nd = postponeItemById(it.id, days); rerender(true); toast('«' + it.title + '» перенесено на ' + (nd ? formatCalDate(nd) : '+' + days + ' дн.'));
      return;
    }
    if (act === 'new-calendar') { const c = createCalendarItem({}); logActivity('Создана публикация: «' + c.title + '»', 'create'); saveState(); rerender(true); openCalendarModal(c.id); toast('Публикация создана'); return; }
    if (act === 'edit-calendar' || act === 'open-calendar') { openCalendarModal(actEl.dataset.id || actEl.dataset.calendarId); return; }
    if (act === 'duplicate-calendar') { const id = actEl.dataset.id; const src = allCalendar().find(x => x.id === id); const copy = duplicateCalendarItem(id); if (copy) { logActivity('Дублирована публикация: «' + (src ? src.title : copy.title) + '»', 'create'); saveState(); closeModalInternal(); rerender(true); openCalendarModal(copy.id); toast('Публикация скопирована'); } return; }
    if (act === 'delete-calendar') {
      const id = actEl.dataset.id; const it = allCalendar().find(x => x.id === id); if (!it) return;
      if (!window.confirm('Удалить публикацию «' + it.title + '»? Это действие нельзя отменить.')) return;
      deleteCalendarItem(id); logActivity('Удалена публикация: «' + it.title + '»', 'delete'); saveState(); closeModalInternal(); rerender(true); toast('Публикация удалена'); return;
    }
    if (act === 'focus-done-calendar') {
      const id = actEl.dataset.id; const it = allCalendar().find(x => x.id === id); if (!it) return;
      updateCalendarItem(id, { stage: 'published', updatedAt: new Date().toISOString() }); logActivity('Публикация опубликована: «' + it.title + '»', 'status'); saveState(); rerender(true); toast('«' + it.title + '» — опубликовано'); return;
    }
    if (act === 'postpone-calendar') {
      const id = actEl.dataset.id; const it = allCalendar().find(x => x.id === id); if (!it) return; const days = Number(actEl.dataset.days || 1); const d = postponeCalendar(id, days); rerender(true); toast('«' + it.title + '» перенесена на ' + formatCalDate(d)); return;
    }
    if (act === 'edit-check-item') { openChecklistItemModal(actEl.dataset.checklistId, actEl.dataset.itemId); return; }
    if (act === 'edit-checklist') { openChecklistMetaModal(actEl.dataset.checklistId); return; }
    if (act === 'delete-checklist') {
      const list = getChecklists().find(l => l.id === actEl.dataset.checklistId); if (!list) return;
      if (!window.confirm('Удалить чек-лист «' + list.title + '» со всеми пунктами? (Локально; сброс настроек вернёт исходный.)')) return;
      deleteChecklistById(list.id); logActivity('Удалён чек-лист: «' + list.title + '»', 'delete'); saveState(); const rest = getChecklists(); ui.checklistId = rest.length ? rest[0].id : ''; closeModalInternal(); rerender(true); toast('Чек-лист удалён'); return;
    }
    if (act === 'delete-check-item') {
      const itemId = actEl.dataset.itemId; if (!window.confirm('Удалить этот пункт из чек-листа?')) return;
      deleteChecklistItemById(itemId); logActivity('Удалён пункт чек-листа', 'delete'); saveState(); closeModalInternal(); rerender(true); toast('Пункт удалён'); return;
    }
    if (act === 'focus-done-check') { const id = actEl.dataset.itemId; setChecked(id, true); logActivity('Выполнен шаг чек-листа', 'status'); saveState(); rerender(true); toast('Шаг выполнен'); return; }
    if (act === 'postpone-check') {
      const id = actEl.dataset.itemId; const all = getChecklists(); let found = null; all.forEach(l => { const x = l.items.find(i => i.id === id); if (x) found = { item: x, list: l }; });
      if (!found) return; const days = Number(actEl.dataset.days || 1); const nd = addDays(found.item.dueDate || todayKey(), days);
      updateChecklistItemFields(id, { dueDate: nd }); logActivity('Шаг чек-листа перенесён на ' + formatCalDate(nd) + ': «' + trunc(found.item.text, 40) + '»', 'move'); saveState(); rerender(true); toast('Шаг перенесён на ' + formatCalDate(nd)); return;
    }
    if (act === 'remove-check') { removeChecklistItem(actEl.dataset.checklistId, actEl.dataset.itemId); return; }
    if (act === 'reset-checklist') { resetChecklist(actEl.dataset.checklistId); return; }
    if (act === 'new-checklist') { openNewChecklistModal(); return; }
    if (act === 'new-collection') { openCollectionForm(actEl.dataset.kind, null); return; }
    if (act === 'edit-collection') { openCollectionForm(actEl.dataset.kind, actEl.dataset.id); return; }
    if (act === 'delete-collection') {
      const kind = actEl.dataset.kind, id = actEl.dataset.id; const list = ensureColl(kind); const item = list.find(x => x.id === id); if (!item) return;
      if (!window.confirm('Удалить «' + (item.name || item.title || item.id) + '»? Это действие нельзя отменить.')) return;
      const idx = list.findIndex(x => x.id === id); if (idx >= 0) list.splice(idx, 1);
      if (kind === 'prWave' && state.pr) delete state.pr[id];
      logActivity('Удалено: ' + (item.name || item.title || item.id), 'delete'); saveColl(kind); closeModalInternal(); rerender(true); toast('Удалено'); return;
    }
    if (act === 'lock') { closeSearchInternal(); closeModalInternal(); lockApp(); return; }
    if (act === 'pin-note') { togglePinNote(actEl.dataset.noteId); return; }
    if (act === 'copy-note') { const n = getNotes().find(x => x.id === actEl.dataset.noteId); if (n) copyText((n.title || '') + '\n\n' + (n.body || ''), 'Заметка скопирована'); return; }
    if (act === 'delete-note') { deleteSelectedNote(actEl.dataset.noteId); return; }
    if (act === 'export-backup') { exportBackup(); return; }
    if (act === 'snapshot-backup') { const snap = createSnapshot('вручную', true); if (currentView === 'settings') rerender(true); toast(snap ? 'Снимок сохранён · ' + formatBackupTime(snap.at) : 'Не удалось создать снимок', snap ? '' : 'error'); return; }
    if (act === 'restore-backup') { restoreBackupById(actEl.dataset.backupId); return; }
    if (act === 'download-backup') { downloadBackupById(actEl.dataset.backupId); return; }
    if (act === 'import-backup') { const f = $('#import-file'); if (f) f.click(); return; }
    if (act === 'reset-local') { resetLocal(); return; }
    if (act === 'set-theme') { updateTheme(actEl.dataset.themeValue || 'dark'); return; }
    if (act === 'open-doc-path') { const doc = data.docs.find(d => d.path === actEl.dataset.openDocPath); if (doc) window.open(doc.githubUrl, '_blank', 'noopener,noreferrer'); return; }
  }
}
function copyStyleButton(el) { el.style.color = 'var(--green)'; setTimeout(() => { el.style.color = ''; }, 650); }
function handleInput(e) {
  const t = e.target; if (!(t instanceof Element)) return;
  if (t.id === 'cal-search') { ui.cal.search = t.value; rerenderWithFocus('#cal-search'); return; }
  if (t.id === 'board-search') { ui.boards.search = t.value; rerenderWithFocus('#board-search'); return; }
  if (t.id === 'media-search') { ui.media.search = t.value; rerenderWithFocus('#media-search'); return; }
  if (t.id === 'pr-search') { ui.channels.search = t.value; rerenderWithFocus('#pr-search'); return; }
  if (t.id === 'docs-search') { ui.docs.search = t.value; rerenderWithFocus('#docs-search'); return; }
  if (t.id === 'notes-search') { ui.notes.search = t.value; const list = $('#note-list'); if (list) list.innerHTML = noteListInner(); return; }
  if (t.id === 'note-title' || t.id === 'note-tags' || t.id === 'note-body') { noteFieldSave(); return; }
  if (t.id === 'global-search') { ui.searchQuery = t.value; ui.searchIndex = 0; const res = $('#search-results'); if (res) res.innerHTML = searchResultsHtml(t.value.trim()); return; }
  if (t.id === 'drawer-cal-url') { setCalState(activeCalendarId || t.dataset.calId, { url: t.value }); return; }
  if (t.id === 'drawer-cal-note') { setCalState(activeCalendarId || t.dataset.calId, { note: t.value }); return; }
  if (t.dataset && t.dataset.prReply) { setPrState(t.dataset.prReply, { reply: t.value }); return; }
  if (t.dataset && t.dataset.studioEdit) {
    let val = t.value;
    if (t.dataset.studioEdit === 'sourcePath') {
      const clean = studioCleanSourcePath(val);
      if (clean !== val) { val = clean; t.value = clean; }
    }
    studioDraftSet(t.dataset.readyId, t.dataset.studioEditPlatform, t.dataset.studioEdit, val); return;
  }
}
function handleChange(e) {
  const t = e.target; if (!(t instanceof Element)) return;
  if (t.matches('[data-studio-edit="sourcePath"]')) {
    const clean = studioCleanSourcePath(t.value);
    if (clean !== t.value) t.value = clean;
    studioDraftSet(t.dataset.readyId, t.dataset.studioEditPlatform, 'sourcePath', clean);
    return;
  }
  if (t.matches('[data-studio-platform]')) {
    const rid = t.dataset.readyId || ''; const plat = t.value;
    studioDraftSet(rid, plat, 'checked', t.checked);
    const root = $('#modal-root'); const btn = root && root.querySelector('[data-action="studio-publish-confirm"]');
    if (btn) btn.disabled = !$$('#modal-root [data-studio-platform]:checked').some(function (x) { return !x.disabled && x.dataset.studioPublished !== '1'; });
    return;
  }
  if (t.matches('[data-studio-cover]')) {
    const rid = t.dataset.readyId || '', plat = t.dataset.platform || '';
    studioDraftSet(rid, plat, 'coverPath', t.value); studioDraftSet(rid, plat, 'coverUrl', '');
    const m = studioMaterial(rid); const idx = m && (m.covers || []).findIndex(function (c) { return c.path === t.value; });
    const img = document.getElementById('studio-cover-preview-' + plat);
    if (img && idx >= 0) { img.style.visibility = 'visible'; img.src = studioMediaUrl('/api/materials/' + encodeURIComponent(rid) + '/covers/' + idx); }
    return;
  }
  if (t.matches('[data-studio-cover-file]')) { studioUploadCover(t); return; }
  if (t.matches('[data-check-id]')) { setChecked(t.dataset.checkId, t.checked); rerender(true); return; }
  if (t.matches('[data-calendar-stage]')) {
    const id = t.dataset.calendarStage; const it = allCalendar().find(x => x.id === id); setCalState(id, { stage: t.value }); if (it) { logActivity('Публикация: «' + it.title + '» → ' + ((STAGES[t.value] || { label: t.value }).label), 'status'); saveState(); } rerender(true); toast('Статус: ' + (STAGES[t.value] || STAGES.planned).label); return;
  }
  if (t.matches('[data-pr-status]')) { const id = t.dataset.prId; setPrState(id, { status: t.value }); const list = ensureColl('prWave'); const item = list.find(x => x.id === id); if (item) { item.status = t.value; saveColl('prWave'); } rerender(true); toast('Статус касания обновлён'); return; }
  if (t.id === 'item-type') { const sel = $('#item-status'); if (sel) { const cur = sel.value; const list = statusList(t.value); sel.innerHTML = list.map(s => '<option value="' + s.id + '">' + esc(s.label) + '</option>').join(''); if (list.some(s => s.id === cur)) sel.value = cur; } return; }
  if (t.id === 'cal-type') { ui.cal.type = t.value; rerender(true); return; }
  if (t.id === 'cal-stage') { ui.cal.status = t.value; rerender(true); return; }
  if (t.id === 'pr-type') { ui.channels.type = t.value; rerender(true); return; }
  if (t.id === 'pr-priority') { ui.channels.priority = t.value; rerender(true); return; }
  if (t.id === 'docs-folder') { ui.docs.folder = t.value; rerender(true); return; }
  if (t.id === 'board-priority') { ui.boards.priority = t.value; rerender(true); return; }
  if (t.matches('[data-setting]')) { const key = t.dataset.setting; if (!state.settings) state.settings = {}; state.settings[key] = t.checked; saveState(); logActivity('Автоматизация: ' + (t.checked ? 'вкл' : 'выкл') + ' · ' + key, 'auto'); saveState(); rerender(true); toast('Настройка сохранена'); return; }
  if (t.id === 'import-file') { const f = t.files && t.files[0]; if (f) importBackupFile(f); t.value = ''; return; }
}
async function handleSubmit(e) {
  const form = e.target;
  if (form.id === 'unlock-form') {
    e.preventDefault(); const pwEl = $('#unlock-password'); const btn = $('#unlock-submit'); const errEl = $('#unlock-error'); const gate = $('#gate'); const rem = $('#unlock-remember'); const password = pwEl.value;
    errEl.hidden = true; errEl.textContent = '';
    if (!password) { errEl.textContent = 'Введи пароль доступа.'; errEl.hidden = false; pwEl.focus(); return; }
    gate.classList.add('loading'); btn.disabled = true; pwEl.disabled = true;
    try { await unlockWithPassword(password, !!rem.checked); pwEl.value = ''; errEl.hidden = true; }
    catch (err) { const msg = String(err && err.message || ''); errEl.textContent = /vault|fetch|Failed to fetch|NetworkError|load/i.test(msg) && !/operation-specific/i.test(msg) ? 'Не удалось загрузить данные. Проверь соединение и обнови страницу.' : 'Неверный пароль. Проверь раскладку и пароль — и попробуй ещё раз.'; errEl.hidden = false; }
    finally { gate.classList.remove('loading'); btn.disabled = false; pwEl.disabled = false; if (!data) { pwEl.focus(); pwEl.select(); } }
    return;
  }
  if (form.id === 'new-checklist-form') {
    e.preventDefault(); const inp = form.querySelector('#new-checklist-name'); const title = ((inp && inp.value) || '').trim();
    if (!title) { toast('Введи название чек-листа', 'error'); if (inp) inp.focus(); return; }
    const id = 'custom-' + Date.now(); if (!Array.isArray(state.customLists)) state.customLists = [];
    state.customLists.push({ id, title, description: 'Пользовательский чек-лист · добавляй пункты ниже', icon: 'check', items: [] });
    saveState(); searchIndexCache = null; closeModalInternal(); ui.checklistId = id; rerender(true); toast('Чек-лист «' + title + '» создан'); return;
  }
  const df = form.dataset.form;
  if (df === 'add-check') {
    e.preventDefault(); const input = form.querySelector('#check-add-input'); const dueEl = form.querySelector('#check-add-due'); const val = (input.value || '').trim();
    if (!val) { toast('Введи текст пункта', 'error'); input.focus(); return; }
    addChecklistItem(form.dataset.checklistId, val, dueEl ? dueEl.value : ''); input.value = ''; if (dueEl) dueEl.value = '';
    rerender(true); toast('Пункт добавлен'); requestAnimationFrame(() => { const inp = $('#check-add-input'); if (inp) inp.focus(); }); return;
  }
  if (df === 'focus-add') {
    e.preventDefault(); const input = $('#focus-add-input'); const val = (input.value || '').trim(); if (!val) { toast('Напиши, что сделать', 'error'); input.focus(); return; }
    const res = quickCreate('tasks', val, { today: true }); if (res.error) { toast(res.error, 'error'); return; }
    input.value = ''; rerender(true); const it = res.item; toast(it.dueDate === todayKey() || it.date === todayKey() ? 'Добавлено в фокус: «' + it.title + '»' : 'Создано на ' + formatCalDate(it.dueDate || it.date) + ': «' + it.title + '»'); requestAnimationFrame(() => { const inp = $('#focus-add-input'); if (inp) inp.focus(); }); return;
  }
  if (df === 'quick-add') {
    e.preventDefault(); const boardKey = form.dataset.board || ui.boards.current; const input = $('#quick-add-input'); const val = (input.value || '').trim(); if (!val) { toast('Напиши название', 'error'); input.focus(); return; }
    const res = quickCreate(boardKey, val, {}); if (res.error) { toast(res.error, 'error'); return; }
    input.value = ''; rerender(true); toast('Добавлено: «' + res.item.title + '»' + ((res.item.dueDate || res.item.date) ? ' · ' + formatCalDate(res.item.dueDate || res.item.date) : '')); requestAnimationFrame(() => { const inp = $('#quick-add-input'); if (inp) inp.focus(); }); return;
  }
  if (df === 'item-editor') { e.preventDefault(); saveItemFromForm(form); return; }
  if (df === 'calendar-editor') { e.preventDefault(); saveCalendarFromForm(form); return; }
  if (df === 'check-item-editor') { e.preventDefault(); saveCheckItemFromForm(form); return; }
  if (df === 'checklist-meta') { e.preventDefault(); saveCheckMetaFromForm(form); return; }
  if (df === 'collection-form') { e.preventDefault(); saveCollectionFromForm(form); return; }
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
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.closest && !e.target.closest('select,button,a,input,textarea')) {
    const row = e.target.closest('.cal-row'); if (row) { e.preventDefault(); openCalendarModal(row.dataset.calendarId); return; }
    const kc = e.target.closest('.kcard'); if (kc) { e.preventDefault(); openItemModal(kc.dataset.itemId); return; }
  }
}
let dragItemId = null;
function handleDragStart(e) {
  const card = e.target && e.target.closest ? e.target.closest('.kcard') : null; if (!card) return;
  if (e.target.closest('button,a,input,select,textarea')) { e.preventDefault(); return; }
  dragItemId = card.dataset.itemId; card.classList.add('dragging'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragItemId); } catch (err) {}
}
function handleDragOver(e) {
  if (!dragItemId) return; const col = e.target && e.target.closest ? e.target.closest('.kcol[data-drop-kind]') : null; if (!col) return;
  e.preventDefault(); try { e.dataTransfer.dropEffect = 'move'; } catch (err) {}
  document.querySelectorAll('.kcol.dragover').forEach(x => { if (x !== col) x.classList.remove('dragover'); }); col.classList.add('dragover');
}
function handleDragLeave(e) { const col = e.target && e.target.closest ? e.target.closest('.kcol') : null; if (col && !(e.relatedTarget && col.contains(e.relatedTarget))) col.classList.remove('dragover'); }
function handleDrop(e) {
  const col = e.target && e.target.closest ? e.target.closest('.kcol[data-drop-kind]') : null; if (!col) return;
  e.preventDefault(); const id = dragItemId; dragItemId = null; col.classList.remove('dragover'); if (!id) return;
  const kind = col.dataset.dropKind; const val = col.dataset.dropValue || ''; const it = findItem(id); if (!it) return;
  if (kind === 'status') {
    const label = statusInfo(it.type, val).label; const res = applyStatusChange(id, val, true); rerender(true);
    if (res && res.repeatNext) toast('Повтор: «' + it.title + '» перенесено на ' + formatCalDate(res.repeatNext)); else toast('«' + it.title + '» → ' + label);
  } else if (kind === 'date') {
    const field = col.dataset.dropField || 'date'; moveItemDate(id, field, val); rerender(true); const label = (BOARD_DEFS[boardOfType(it.type)].dateFields.find(f => f.id === field) || { label: 'Дата' }).label; toast(val ? '«' + it.title + '» · ' + label + ' → ' + formatCalDate(val) : '«' + it.title + '» · дата очищена');
  }
}
function handleDragEnd() { dragItemId = null; document.querySelectorAll('.kcol.dragover').forEach(x => x.classList.remove('dragover')); document.querySelectorAll('.kcard.dragging').forEach(x => x.classList.remove('dragging')); }
async function init() {
  applyTheme(state.theme || 'dark');
  setupSync();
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
  document.addEventListener('dragstart', handleDragStart);
  document.addEventListener('dragover', handleDragOver);
  document.addEventListener('dragleave', handleDragLeave);
  document.addEventListener('drop', handleDrop);
  document.addEventListener('dragend', handleDragEnd);
  const pw = $('#unlock-password'); const stored = storedKey();
  if (stored) { $('#gate').classList.add('loading'); try { await tryStoredKey(); } catch (e) { clearStoredKey(); } $('#gate').classList.remove('loading'); }
  if (!data && pw) setTimeout(() => { try { pw.focus(); } catch (e) {} }, 80);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
