import * as L from './logic.js';
import { MUSCLES, ORDERS, sortMuscles, UNITS, POOL, matches, defaultExercises, defaultPlan, defaultVideo, videoOf, videoTip, isVideoUrl, pauseOf, newStep, absProposal, restProposal, setsProposal, CYCLE, BARS, SIZES, barOf, defaultBar } from './plan.js';
import * as db from './db.js';
import { lineChart } from './chart.js';
import * as V from './level.js';
import * as F from './food.js';
import { BASE } from './foods.js';
import { startCamera, stopCamera, scanPhoto, validEan } from './scan.js';

const { fmt, num } = L;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const DAY = 864e5;
const native = window.Android || null; // presente solo nell'app Android

const S = {
  plan: [], exercises: [], settings: structuredClone(L.DEFAULT_SETTINGS), block: { ...L.DEFAULT_BLOCK },
  sessions: [], body: [], foods: [], diary: [], timer: null, ask: null,
  tab: 'home', page: null, sid: null, bodyDate: null, sel: null, draft: null, day: L.dayKey(),
  prog: { sel: null, metric: 'kg', range: 90 }, med: 90, update: null, offline: null, afterSid: null,
  peek: false, // durante il recupero mostra la seduta invece del tempo
  exm: '', // gruppo scelto nell'elenco esercizi
  foodDate: null, meal: 0, eat: null, form: null, online: null, foodq: '', // pasti: giorno, pasto, alimento aperto, ricerca
  pick: null, slot: null, // ricerca di un esercizio e posto della scheda in modifica
};

/* ---------- Utilità ---------- */

const dateIt = (t, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('it-IT', o);
const timeIt = (t) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function ago(t) {
  const n = L.daysBetween(L.dayKey(t), L.dayKey());
  return n <= 0 ? 'oggi' : n === 1 ? 'ieri' : n < 14 ? `${n} giorni fa` : dateIt(t, { day: 'numeric', month: 'short', year: 'numeric' });
}
const kgText = (kg) => (kg === null ? '' : `${fmt(kg)} kg`);
const entryText = (e) => (!e ? '–' : e.kg === null ? `${e.reps} rip.` : `${fmt(e.kg)} × ${e.reps}`);
const rirOf = (e) => (!e || e.rir === null ? '–' : e.rir === 5 ? '5+' : e.rir);
const target = (i, uni) => `${i.sets} × ${i.min}–${i.max}${uni ? ' per lato' : ''}`;
const restText = (r) => (r > 60 && r % 60 === 0 ? `${r / 60} min` : `${r} s`);
const byId = (id) => S.exercises.find((e) => e.id === id) || null;
const nameOf = (i) => byId(i.exId)?.name || i.name;
const activePlan = () => S.plan.filter((w) => !w.archived);
const rules = () => ({ limit: S.settings.painLimit, monitored: new Set(S.exercises.filter((e) => e.monitored).map((e) => e.id)), loads: kgsOf });
// Pesi che si possono comporre con i tuoi dischi; null se l'esercizio non usa un bilanciere
const loadCache = {};
function loadsOf(exId) {
  const b = barOf(byId(exId)), g = S.settings.gear;
  if (!b || !Object.values(g.plates).some((n) => n > 1)) return null;
  return (loadCache[JSON.stringify([g[b], g.plates])] ??= L.plateLoads(g[b], g.plates));
}
const kgsOf = (exId) => loadsOf(exId)?.map((x) => x.kg) || null;
function sideText(exId, kg) {
  const x = kg !== null && loadsOf(exId)?.find((l) => l.kg === kg);
  return !x ? '' : x.side.length ? `${x.side.map((k) => fmt(k)).join(' + ')} per lato` : 'solo il bilanciere';
}
const pauseId = (id, rest) => pauseOf(byId(id), rest);
const pauseIn = (s, it) => pauseId(it.exId, s.blocks.find((b) => b.items.includes(it)).rest);
const about = (min) => Math.max(5, Math.round((min * L.pace(S.sessions, pauseId)) / 5) * 5);
const week = () => L.blockWeek(S.block);
const options = (list, cur) => list.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(n)}</option>`).join('');
const seg = (act, cur, list) => `<div class="seg" role="group">${list.map(([v, n]) =>
  `<button data-act="${act}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${n}</button>`).join('')}</div>`;
// I tuoi esercizi più quelli del catalogo che non hai ancora
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const allExercises = () => [...S.exercises, ...POOL.filter((p) => !S.exercises.some((e) => e.id === p.id || same(e.name, p.name)))];
const exOf = (id) => byId(id) || POOL.find((e) => e.id === id) || null;
// Porta un esercizio nel tuo archivio, se non c'è già
function own(id) {
  if (!byId(id)) S.exercises.push(structuredClone(POOL.find((e) => e.id === id)));
  byId(id).archived = false;
}
const usedIn = (id) => S.plan.filter((w) => w.blocks.some((b) => b.items.some((i) => i.exId === id || i.early?.exId === id)));

const ICON = {
  home: '<path d="M3 12h18M6 7v10M18 7v10M2.5 9.5v5M21.5 9.5v5"/>',
  pasti: '<path d="M7 3v7M4 3v4.5a3 3 0 0 0 6 0V3M7 10.5V21M17 3c-2 1.4-3 3.800-3 6.500V13h3m0-10v18"/>',
  storico: '<path d="M12 7v5l3 2M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3 4v4h4"/>',
  progressi: '<path d="M4 4v16h16M7.5 15l4-4 3 2.5 5-6"/>',
  corpo: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9.5a5.5 5.5 0 0 1 8 0l-2.5 2.5h-3z"/>',
  altro: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
};
const CHECK = '<svg class="ok" viewBox="0 0 24 24" role="img" aria-label="fatta"><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 13l4.5 4.5L19 7"/></svg>';
const TABS = [['home', 'Seduta'], ['pasti', 'Pasti'], ['storico', 'Storico'], ['progressi', 'Progressi'], ['corpo', 'Corpo'], ['altro', 'Altro']];

let toastT;
function toast(text, bad = false) {
  const t = $('toast');
  t.textContent = text;
  t.className = bad ? 'on bad' : 'on';
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.className = bad ? 'bad' : ''; }, bad ? 7000 : 2400);
}

// Ogni scrittura passa da qui: se fallisce, lo si vede subito.
let askedPersist = false;
async function save(p) {
  try {
    await p;
    if (!askedPersist) { askedPersist = true; navigator.storage?.persist?.().catch(() => {}); }
    return true;
  } catch (e) {
    console.error(e);
    toast('Non salvato! Esporta un backup e riapri l\'app.', true);
    return false;
  }
}
const saveSession = (s) => save(db.put('sessions', s));
const saveKv = (...keys) => save(db.setKv(Object.fromEntries(keys.map((k) => [k, S[k]]))));

/* ---------- Fogli ---------- */

const sheetEl = $('sheet');
let onClose = null; // cosa fare alla chiusura del foglio aperto
function sheet(html, keep = false) {
  stopCamera();
  const y = sheetEl.scrollTop;
  sheetEl.innerHTML = html;
  if (!sheetEl.open) {
    sheetEl.inert = true; // altrimenti il fuoco va al primo campo e si apre la tastiera
    sheetEl.showModal();
    sheetEl.inert = false;
    sheetEl.focus();
  }
  sheetEl.scrollTop = keep ? y : 0;
  haltInSheet();
}
// Si agisce subito, senza aspettare l'evento "close", che può arrivare in ritardo
function closeSheet() {
  stopCamera();
  if (sheetEl.open) sheetEl.close();
  const f = onClose, after = S.afterSid;
  onClose = null;
  S.afterSid = S.pick = S.slot = null;
  sheetEl.innerHTML = '';
  if (current() || after) render();
  if (f) f(); else if (after) maybeAskAfter();
}
function ask(title, text, buttons) {
  return new Promise((ok) => {
    sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="stack">${
      buttons.map(([label, , cls = ''], i) => `<button class="btn ${cls}" data-ask="${i}">${esc(label)}</button>`).join('')
    }<button class="btn link" data-ask="-1">Annulla</button></div>`);
    onClose = () => ok(null);
    sheetEl.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', () => {
      onClose = () => ok(buttons[+b.dataset.ask]?.[1] ?? null);
      closeSheet();
    }));
  });
}
sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });
sheetEl.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); }); // tasto Esc
/* ---------- Seduta: selezione ---------- */

const live = () => S.sessions.find((s) => s.endedAt === null) || null;
const current = () => S.sessions.find((s) => s.id === S.sid) || null;
const itemAt = (s, p) => s.blocks[p.b].items[p.i];

function select(pos) {
  S.sel = pos;
  S.closed = false;
  const s = current();
  if (!pos || !s) { S.draft = null; return; }
  const v = L.getEntry(itemAt(s, pos), pos.s, pos.side) || L.prefill(S.sessions, s, pos);
  S.draft = { kg: v.kg === null ? '' : fmt(v.kg), reps: String(v.reps), rir: v.rir };
}
function openSession(id) {
  S.sid = id;
  const s = current();
  select(s && s.endedAt === null ? L.nextSet(s) : null);
  render(true);
  if (s && (s.endedAt !== null || L.countDone(s))) showSelected(); // appena iniziata si vedono riscaldamento e durata
}
const showSelected = () => document.querySelector('.cell[aria-pressed="true"]')?.closest('.ex').scrollIntoView({ block: 'start' });

/* ---------- Timer, suono, schermo ---------- */

let audio = null;
function unlockAudio() {
  if (!S.settings.sound) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = S.settings.loud ? 'playback' : 'transient';
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch (e) { console.warn('Audio non disponibile', e); }
}
let bell = null, rangAt = 0; // uscita dei toni, per zittirli di colpo
function hush() { bell?.disconnect(); bell = null; rangAt = 0; }
async function beep() {
  if (!S.settings.sound || !audio) return;
  const asked = Date.now();
  try {
    if (audio.state !== 'running') await audio.resume();
    if (Date.now() - asked > 1000) return; // sbloccato tardi: suonerà al prossimo giro
    if (!bell) { bell = audio.createGain(); bell.connect(audio.destination); }
    [[0, 880], [0.28, 880], [0.56, 1320]].forEach(([dt, f], i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + 0.02 + dt;
      const len = i === 2 ? 0.5 : 0.18;
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.9, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(bell);
      o.start(t);
      o.stop(t + len + 0.02);
    });
  } catch (e) { console.warn('Suono non riuscito', e); }
}

// A recupero finito suona ogni due secondi, finché non tocchi Ferma o registri la serie dopo
const isOver = () => !!S.timer && L.remaining(S.timer) <= 0;
function ring() {
  if (Date.now() - rangAt < 2000) return;
  rangAt = Date.now();
  if (!audio) unlockAudio();
  if (native) navigator.vibrate?.([250, 120, 250]);
  beep();
}
const HALT = '<button class="halt" data-act="tstop">Ferma</button>';
// Un foglio aperto copre il pannello: Ferma deve restare a portata
function haltInSheet() {
  const old = sheetEl.querySelector('.halt'), want = sheetEl.open && isOver();
  if (want && !old) sheetEl.insertAdjacentHTML('afterbegin', HALT); else if (!want) old?.remove();
}

// Il recupero ha una schermata sua: quando inizia o finisce si ridisegna la seduta. Altrove basta il pannello.
function refresh() {
  if (!current()) { renderDock(); return; }
  render(resting());
  showSelected();
}
const resting = () => !!S.timer && !isOver() && !S.peek && !!S.sel && current()?.endedAt === null;

let ticker = null;
function setTimer(t) {
  if (!t && !S.timer) return;
  hush();
  if (!S.timer) S.peek = false;
  S.timer = t;
  saveKv('timer');
  runTimer();
  refresh();
  syncWake();
}
function runTimer() {
  clearInterval(ticker);
  if (S.timer) ticker = setInterval(tick, 200);
  const t = S.timer, on = t && t.end > Date.now();
  native?.timer(on ? t.end : 0, t?.side ? 'Cambia lato' : 'Pronto per la prossima serie', !S.settings.sound ? 0 : S.settings.loud ? 2 : 1);
}
function tick() {
  const t = S.timer;
  if (!t) return;
  const left = L.remaining(t);
  if (left <= 0 && native?.silenced() === t.end) { setTimer(null); return; } // già fermato dalla notifica
  if (left < -1800) { setTimer(null); return; } // dimenticato: si toglie dopo mezz'ora
  if (left <= 0) {
    if (!t.rung) { t.rung = true; saveKv('timer'); refresh(); }
    if (!native || document.visibilityState === 'visible') ring(); // su Android, ad app nascosta, suona la notifica
  }
  const n = $('time');
  if (!n) return;
  const txt = (left <= 0 ? '+' : '') + L.clock(left);
  if (n.firstChild.data !== txt) n.firstChild.data = txt;
  moveLevel();
}
// Lo schermo si svuota col tempo
function moveLevel() {
  const el = $('level'), t = S.timer;
  if (el && t) el.style.height = `${Math.min(100, Math.max(0, ((t.end - Date.now()) / 1000 / t.total) * 100))}%`;
}

let lock = null, locking = false;
async function syncWake() {
  const want = S.settings.wake && document.visibilityState === 'visible' && !!live() && (S.sid === live().id || !!S.timer);
  if (native) { native.awake(want); return; }
  if (!want) { const l = lock; lock = null; l?.release().catch(() => {}); return; }
  if (lock || locking || !navigator.wakeLock) return;
  locking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', (e) => { if (lock === e.target) lock = null; });
  } catch (e) { console.warn('Schermo sempre acceso non disponibile', e?.name); }
  locking = false;
}
document.addEventListener('visibilitychange', () => {
  syncWake();
  if (document.visibilityState !== 'visible') { if ($('cam')?.srcObject) closeSheet(); return; } // la fotocamera non resta accesa
  tick();
  S.reg?.update().catch(() => {});
  if (S.day !== L.dayKey()) { // l'app è rimasta aperta da ieri
    S.day = L.dayKey();
    if (!current() && !sheetEl.open) { render(); maybeAskAfter(); }
  }
});
document.addEventListener('pointerup', () => { if (live()) syncWake(); if (isOver()) unlockAudio(); });

/* ---------- Disegno ---------- */

function render(top = false) {
  const v = $('view'), y = v.scrollTop, s = current();
  document.documentElement.dataset.theme = S.settings.theme;
  const views = { home: viewHome, pasti: viewMeals, storico: viewHistory, progressi: viewProgress, corpo: viewBody, altro: viewOther };
  const pages = { gear: viewGear, plan: viewPlan, exercises: viewExercises, medical: viewMedical, block: viewBlock, goals: viewGoals };
  const rest = resting();
  v.innerHTML = rest ? viewRest(s) : s ? viewSession(s) : S.page ? pages[S.page.k]() : views[S.tab]();
  v.classList.toggle('in-session', !!s && !rest);
  v.classList.toggle('rest', rest);
  v.scrollTop = top ? 0 : y;
  if (!s && !S.page && S.tab === 'progressi') drawChart();
  const tabs = $('tabs');
  tabs.hidden = !!s;
  tabs.innerHTML = TABS.map(([k, n]) => `<button data-act="tab" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>
    <svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg><span>${n}</span></button>`).join('');
  renderDock();
  syncWake();
}
const back = (label = 'Altro') => `<button class="back" data-act="back">‹ ${label}</button>`;

/* ---------- Seduta consigliata ---------- */

const askNow = () => (S.ask?.day === L.dayKey() ? S.ask : { day: L.dayKey(), tennis: null });

function viewHome() {
  const act = live(), today = L.dayKey(), q = askNow();
  const done = S.sessions.filter((s) => s.endedAt !== null).sort((a, b) => b.startedAt - a.startedAt);
  const rec = act ? null : L.recommend(activePlan(), S.sessions, today, q);
  const sub = (w) => {
    const l = done.find((s) => s.workoutId === w.id);
    return `${plural(w.blocks.reduce((t, b) => t + b.items.length, 0), 'esercizio', 'esercizi')}${w.blocks.length ? ` · circa ${about(L.minutes(L.makeSession(w, S.exercises, week()), pauseId))} min` : ''} · ${l ? `ultima ${ago(l.startedAt)}` : 'mai fatta'}`;
  };
  const yn = (k, text) => `<div class="yn"><span>${text}</span>${[[true, 'Sì'], [false, 'No']].map(([v, n]) =>
    `<button data-act="tomorrow" data-k="${k}" data-v="${v}" aria-pressed="${q[k] === v}">${n}</button>`).join('')}</div>`;
  const others = activePlan().filter((w) => w.id !== rec?.workout?.id);
  return `<h1>${act ? 'Seduta in corso' : 'Oggi'}</h1>${installNote()}${updateNote()}${blockNote()}
    ${act ? `<div class="starts"><button class="start next" data-act="open" data-id="${esc(act.id)}"><b>${esc(act.name)}</b><span>${L.countDone(act)} serie su ${L.countAll(act)}</span>${strip(doneSets(act))}<i>Riprendi</i></button></div>` : `
    <div class="starts">${rec.workout ? `<button class="start next" data-act="start" data-id="${esc(rec.workout.id)}"><b>${esc(rec.workout.name)}</b><span>${sub(rec.workout)}</span>${homeStairs(rec.workout)}<i>Inizia</i></button>`
      : '<div class="start rest"><b>Riposo</b></div>'}</div>
    <p class="why">${esc(rec.reason)}</p>
    ${L.tennisMatters(activePlan(), S.sessions, today) ? `<div class="card asks">${yn('tennis', 'Domani giochi a tennis?')}</div>` : ''}`}
    ${others.length ? `<h2>${rec?.workout ? 'Oppure scegli tu' : 'Tutte le sedute'}</h2><div class="list">${others.map((w) =>
      `<button class="row" data-act="start" data-id="${esc(w.id)}"><span><b>${esc(w.name)}</b><small>${sub(w)}</small></span><span class="end">›</span></button>`).join('')}</div>` : ''}
    ${act ? '' : absNote() || restNote() || moreNote()}${weekStrip(today)}${backupNote(done)}`;
}
const doneSets = (s) => L.itemsOf(s).map((i) => [i.log.length, L.setsDone(i)]);
// Storico a gradini del primo esercizio che ne ha uno
function homeStairs(w) {
  const s = L.makeSession(w, S.exercises, week());
  for (const [b, block] of s.blocks.entries()) for (const [i, it] of block.items.entries()) {
    const h = stairsOf(s, { b, i, s: 0, side: it.uni ? 'L' : null });
    if (h) return `${h}<span>${esc(nameOf(it))}</span>`;
  }
  return '';
}
// Le ultime sedute e quello che stai per fare. Con meno di due sedute non c'è ancora una scala.
function stairsOf(s, p) {
  const old = L.steps(S.sessions, itemAt(s, p).exId, s.id), mine = S.sel === p && S.draft;
  if (old.length < 2) return '';
  const now = mine ? { kg: num(mine.kg), reps: num(mine.reps) || 0 } : L.prefill(S.sessions, s, p);
  return V.stairs([...old, L.stepOf(now)]);
}
// Avanzamento: una tacca per serie, un gruppo per esercizio
function strip(groups) {
  let x = 0, r = '';
  groups.forEach(([all, ok]) => {
    for (let k = 0; k < all; k++) { r += `<rect class="${k < ok ? 'on' : ''}" x="${x}" width="8" height="16" rx="2"/>`; x += 11; }
    x += 7;
  });
  return `<svg class="strip" viewBox="0 0 ${Math.max(1, x - 10)} 16" preserveAspectRatio="xMinYMid" aria-hidden="true">${r}</svg>`;
}
function weekStrip(today) {
  const days = Array.from({ length: 7 }, (_, k) => L.addDays(today, k - 6));
  return `<h2>Ultimi 7 giorni</h2><ol class="week">${days.map((d) => {
    const names = [...new Set(S.sessions.filter((s) => L.dayKey(s.startedAt) === d && L.countDone(s)).map((s) => ({ upper: 'Upper', lower: 'Lower' }[s.type] || 'Altro')))];
    const t = L.dayToMs(d);
    return `<li class="${names.length ? 'did' : ''} ${d === today ? 'today' : ''}"><small>${dateIt(t, { weekday: 'short' })}</small><b>${dateIt(t, { day: 'numeric' })}</b><small>${names.join(' ') || '<i aria-label="nessuna seduta"></i>'}</small></li>`;
  }).join('')}</ol>`;
}
function volumeCard(today) {
  const a = L.volume(S.sessions, L.addDays(today, 1 - CYCLE), today), b = L.volume(S.sessions, L.addDays(today, -13), today);
  const p = L.planVolume(activePlan(), S.exercises, week());
  const rows = MUSCLES.filter((m) => p[m] || b[m]);
  return `<h2>Serie per muscolo</h2><div class="card"><table class="nums"><thead><tr><th>Muscolo</th><th>${CYCLE} giorni</th><th>14 giorni</th></tr></thead><tbody>${
    rows.map((m) => `<tr><td>${m}<svg class="meter" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6"/><rect class="on" width="${p[m] ? Math.min(100, Math.round(((a[m] || 0) / p[m]) * 100)) : a[m] ? 100 : 0}" height="6"/></svg></td><td><b>${a[m] || 0}</b> / ${p[m] || 0}</td><td>${b[m] || 0}</td></tr>`).join('')
  }</tbody></table><p class="soft">Il secondo numero sono le serie previste facendo una volta tutte le sedute.</p></div>`;
}
const blockText = () => (S.block.start
  ? `Blocco ${S.block.n}, settimana ${week()} di ${S.block.weeks}` : `Il blocco ${S.block.n} inizia con la prossima seduta`);
const blockNote = () => (S.block.start && week() > S.block.weeks
  ? `<div class="notice blue"><span>Il blocco ${S.block.n} è finito. Guarda i progressi e scegli se cambiare qualche esercizio.</span><button class="btn" data-act="page" data-k="block">Vedi fine blocco</button></div>`
  : `<p class="lead">${blockText()}. Margine previsto: ${L.rirLabel(L.targetRir(week()))}.</p>`);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installNote = () => (isIos() && !standalone()
  ? '<p class="notice blue">Prima di registrare, installa l\'app: Condividi, poi «Aggiungi alla schermata Home». Usala sempre da lì: i dati scritti qui in Safari possono non comparire nell\'app installata.</p>' : '');
const updateNote = () => (S.update
  ? '<div class="notice blue"><span>È pronta una nuova versione. I tuoi dati restano.</span><button class="btn" data-act="update">Aggiorna adesso</button></div>' : '');
function absNote() {
  const l = S.settings.abs ? absProposal(S.plan, S.exercises) : [];
  return l.length ? `<h2>Mancano gli addominali</h2><div class="card asks">${l.map((x) => `<p><b>${esc(x.name)}</b>, alla fine: ${esc(exOf(x.exId).name)} ${target(x)}</p>`).join('')}
    <div class="duo"><button class="btn" data-act="noabs">No, grazie</button><button class="btn main" data-act="addabs">Aggiungi</button></div></div>` : '';
}
function restNote() {
  const l = S.settings.rests ? restProposal(S.plan, S.exercises) : [], by = {};
  l.forEach((x) => { by[x.id] = (by[x.id] || 0) + x.save; });
  return l.length ? `<h2>Recuperi più corti</h2><div class="card asks"><p>Con la pausa per cambiare lato, ogni braccio o gamba riposa già a lungo. A serie finita bastano 60 secondi: fino a ${plural(Math.max(1, Math.round(Math.max(...Object.values(by)) / 60)), 'minuto', 'minuti')} in meno a seduta.</p>
    <p class="soft">${esc([...new Set(l.map((x) => nameOf(x)))].join(', '))}.</p>
    <div class="duo"><button class="btn" data-act="norests">Lascia così</button><button class="btn main" data-act="cutrests">Accorcia</button></div></div>` : '';
}
// Minuti a seduta, in media, con quelle serie
const meanMin = (plan) => plan.reduce((t, w) => t + L.minutes(L.makeSession(w, S.exercises, 3), pauseId), 0) / plan.length;
function addSets(plan) {
  const ids = new Set(setsProposal(plan, S.exercises).map((x) => x.slotId));
  plan.forEach((w) => w.blocks.forEach((b) => b.items.forEach((i) => { if (ids.has(i.slotId)) i.sets++; })));
  return plan;
}
function moreNote() {
  const l = S.settings.more ? setsProposal(S.plan, S.exercises) : [];
  if (!l.length) return '';
  const p = activePlan().filter((w) => w.blocks.length), min = Math.max(1, Math.round(meanMin(addSets(structuredClone(p))) - meanMin(p)));
  return `<h2>Una serie in più?</h2><div class="card asks"><p>Con 4 sedute in ${CYCLE} giorni questi muscoli fanno poche serie: ${esc([...new Set(l.map((x) => exOf(x.exId).muscle.toLowerCase()))].join(', '))}.</p>
    <p class="soft">Una serie in più a: ${esc([...new Set(l.map((x) => exOf(x.exId).name))].join('; '))}. In media ${plural(min, 'minuto', 'minuti')} in più a seduta.</p>
    <div class="duo"><button class="btn" data-act="nomore">Lascia così</button><button class="btn main" data-act="addmore">Aggiungi</button></div></div>`;
}
function backupNote(done) {
  const b = S.settings.lastBackup;
  if (done.length < 3 || (b && Date.now() - b < 14 * DAY)) return '';
  return `<div class="notice"><span>${b ? `Ultimo backup ${ago(b)}.` : 'Non hai ancora fatto un backup.'} I dati stanno solo su questo telefono.</span>
    <button class="btn" data-act="export">Esporta backup</button></div>`;
}

/* ---------- Schermata della seduta ---------- */

function tipHtml(s, it, b, i) {
  const ref = `data-b="${b}" data-i="${i}"`, ended = s.endedAt !== null;
  const over = L.isComplete(it) || it.stopped || ended;
  const g = over ? L.outcome(it, s, rules()) : L.advice(S.sessions, it, s, rules());
  const box = (cls, text, btn = '') => `<div class="tip ${cls}"><span>${text}</span>${btn}</div>`;
  const alt = ended ? '' : `<button data-act="swap" ${ref}>Alternative</button>`;
  if (!g) {
    if (over || L.setsDone(it)) return '';
    if (it.applied !== null) return box('', `Oggi riparti da ${kgText(it.applied)}.`);
    const f = L.stall(S.sessions, it, s, kgsOf(it.exId));
    if (!f) return '';
    return box('flat', `Fermo da ${L.STALL} volte${f.at ? ` a ${kgText(f.at)}` : ''}. ${f.kg ? `Scendi a ${kgText(f.kg)} e risali, oppure cambia variante.` : 'Prova una variante per qualche settimana.'}`,
      `<div class="btns">${f.kg ? `<button data-act="apply" ${ref} data-kg="${f.kg}">Usa ${kgText(f.kg)}</button>` : ''}${alt}</div>`);
  }
  switch (g.type) {
    case 'stop': return g.today
      ? box('pain', `Hai segnato «${g.gave ? 'ha ceduto / si stacca' : 'meno forza'}». ${ended ? 'Nessun aumento.' : 'Meglio interrompere questo esercizio per oggi.'} È consigliato un controllo medico.`,
        over ? '' : `<button data-act="stop" ${ref}>Interrompi</button>`)
      : box('pain', `L'ultima volta hai segnato «${g.gave ? 'ha ceduto / si stacca' : 'meno forza'}»: nessun aumento. È consigliato un controllo medico.`, alt);
    case 'pain': return box('pain', `Fastidio ${g.pain}/10${g.today ? '' : ' l\'ultima volta'}: nessun aumento.`, alt);
    case 'back': {
      if (it.applied !== null) return box('', `Oggi riparti da ${kgText(it.applied)}.`);
      const what = g.kg ? `oggi ${kgText(g.kg)} invece di ${kgText(g.at)}, poi risali` : `${g.at ? `resta a ${kgText(g.at)} e ` : ''}lascia 3 ripetizioni di margine`;
      return box('', `Rientro dopo ${g.days} giorni di pausa: ${what}.`, g.kg ? `<button data-act="apply" ${ref} data-kg="${g.kg}">Usa</button>` : '');
    }
    case 'worse': return box('pain', 'Il giorno dopo era peggio: nessun aumento.', alt);
    case 'nopain': return box('wait', 'Tutte al massimo, ma il fastidio non è registrato: nessun aumento proposto.', over ? `<button data-act="pain" ${ref}>Registra</button>` : '');
    case 'noafter': return box('wait', 'Tutte al massimo, ma il giorno dopo non è registrato: nessun aumento proposto.', `<button data-act="after" data-id="${esc(g.sid)}">Rispondi</button>`);
    case 'reps': return box('', `${over ? 'Tutte al massimo. La prossima volta resta' : 'Resta'} a ${kgText(g.kg)} e sali fino a ${g.goal} ripetizioni in ogni serie${over && g.wait ? ', se il giorno dopo non è peggio' : ''}: ${kgText(g.next)} è un salto grande.`);
    default: {
      const what = g.kg === null ? 'aumenta la difficoltà' : g.type === 'level' ? `porta ogni serie a ${kgText(g.kg)}` : `prova ${kgText(g.kg)}`;
      if (over) return box('', `Tutte al massimo. La prossima volta ${what}${g.wait ? ', se il giorno dopo non è peggio' : ''}.`);
      if (g.kg !== null && it.applied === g.kg) return box('', `Oggi provi ${kgText(g.kg)}.`);
      return box('', `L'ultima volta tutte al massimo: ${what}.`, g.kg === null ? '' : `<button data-act="apply" ${ref} data-kg="${g.kg}">Usa</button>`);
    }
  }
}

const slotOf = (s, it) => S.plan.find((w) => w.id === s.workoutId)?.blocks.flatMap((b) => b.items).find((x) => x.slotId === it.slotId);
function lowerTip(s, it, b, i) {
  if (s.endedAt !== null || slotOf(s, it)?.exId !== it.exId || !L.canLower(S.sessions, it, s, rules())) return '';
  const r = `${L.LOWER.min}–${L.LOWER.max}`;
  return `<div class="tip"><span>Fastidio basso nelle ultime ${L.LOWER.times} volte: se vuoi, passa a ${r}.</span><button data-act="lower" data-b="${b}" data-i="${i}">Passa a ${r}</button></div>`;
}

// Avvicinamento: i kg seguono quelli che stai per usare nella prima serie
function rampBase(s, it, p) {
  if (S.sel && S.draft && S.sel.b === p.b && S.sel.i === p.i && S.sel.s === 0) return num(S.draft.kg);
  return L.prefill(S.sessions, s, { ...p, s: 0, side: it.uni ? 'L' : null }).kg;
}
const rampAt = (kg, r, it) => L.rampKg(kg, r.pct, it.step, kgsOf(it.exId));
const rampText = (kg, r, it) => { const k = rampAt(kg, r, it); return k === null ? `${r.pct * 100}%` : kgText(k); };
const rampSide = (s, it, r) => (it.uni && r.side && pauseIn(s, it) ? (it.rampL ? 'destra' : 'sinistra') : '');
function rampWait(s, it, k) {
  const w = L.rampRest(s, it, k, pauseIn(s, it));
  if (w.side && w.side === w.rest && !it.rampL) return `${restText(w.rest)} dopo ogni lato`;
  const l = !it.uni ? '' : !L.RAMP[k].side ? 'lati di seguito' : it.rampL ? 'ora destra' : w.side ? `${restText(w.side)} tra i lati` : '';
  return [l, w.rest ? `${l ? 'poi' : 'recupero'} ${restText(w.rest)}` : ''].filter(Boolean).join(', ');
}
// La serie di avvicinamento che viene adesso, se hai iniziato a farle; -1 se non ce ne sono
function rampNext(s, it) {
  if (L.setsDone(it) || !L.rampItems(s).includes(it) || !(it.rampL || it.ramp?.some(Boolean))) return -1;
  return it.rampL ? L.RAMP.findIndex((r) => r.side) : L.RAMP.findIndex((_, j) => !it.ramp[j]);
}
function rampHtml(s, it, b, i, list) {
  if (s.endedAt !== null || !list.includes(it) || L.setsDone(it) || it.stopped || L.RAMP.every((_, k) => it.ramp?.[k])) return '';
  const base = rampBase(s, it, { b, i });
  return `<div class="ramp"><p>Avvicinamento</p>${L.RAMP.map((r, k) => `<button data-act="ramp" data-b="${b}" data-i="${i}" data-n="${k}" aria-pressed="${!!it.ramp?.[k]}">
    <span><b data-ramp="${k}">${rampText(base, r, it)}</b><small>${r.pct * 100}% · ${r.reps} rip.${it.uni ? ' per lato' : ''}</small><small data-rampl="${k}">${sideText(it.exId, rampAt(base, r, it))}</small>${it.ramp?.[k] ? '' : `<small>${rampWait(s, it, k)}</small>`}</span>${it.ramp?.[k] ? CHECK : ''}</button>`).join('')}</div>`;
}
function refreshRamp() {
  if (S.sel?.s !== 0) return;
  const it = itemAt(current(), S.sel);
  document.querySelectorAll(`[data-act="ramp"][data-b="${S.sel.b}"][data-i="${S.sel.i}"] span`).forEach((x, k) => { x.querySelector('[data-ramp]').textContent = rampText(num(S.draft.kg), L.RAMP[k], it); x.querySelector('[data-rampl]').textContent = sideText(it.exId, rampAt(num(S.draft.kg), L.RAMP[k], it)); });
}

// Oggi e l'ultima volta, serie per serie
function compareHtml(s, it, b, i, prev, edit) {
  const sides = it.uni ? ['L', 'R'] : [null], idx = it.log.map((_, si) => si);
  const now = idx.map((si) => sides.map((d) => L.getEntry(it, si, d))), was = idx.map((si) => sides.map((d) => L.lastEntry(prev, si, d)));
  const kgOf = (list) => [...new Set(list.flat().filter(Boolean).map((e) => e.kg))];
  const kn = kgOf(now), kw = kgOf(was), load = UNITS[it.unit].load || [...kn, ...kw].some((k) => k !== null);
  const plan = kn.length || edit ? null : L.prefill(S.sessions, s, { b, i, s: 0, side: sides[0] }).kg;
  const kgCell = (k) => (!load ? '' : `<td class="kg">${k.length > 1 ? '' : k.length && k[0] !== null ? fmt(k[0]) : '–'}</td>`);
  const reps = (es, mixed) => (!es.some(Boolean) ? '' : es.map((e, k) => `<span>${it.uni ? `<em>${k ? 'D' : 'S'}</em>` : ''}${e ? e.reps : '–'}${mixed && e && e.kg !== null ? `<small>${fmt(e.kg)}</small>` : ''}</span>`).join(''));
  const up = (es, ws) => es.every((e, k) => e && ws[k] && ((e.kg || 0) > (ws[k].kg || 0) || ((e.kg || 0) === (ws[k].kg || 0) && e.reps >= ws[k].reps)))
    && es.some((e, k) => e.reps !== ws[k].reps || (e.kg || 0) !== (ws[k].kg || 0));
  const cells = idx.map((si) => {
    const on = S.sel && S.sel.b === b && S.sel.i === i && S.sel.s === si, full = L.isFull(it, it.log[si]), better = up(now[si], was[si]);
    const say = now[si].some(Boolean) ? `: ${now[si].map(entryText).join(', ')}${better ? ', meglio dell\'ultima volta' : ''}` : ': da fare';
    return `<td><button class="cell ${full ? 'did' : ''}" data-act="set" data-b="${b}" data-i="${i}" data-s="${si}" aria-pressed="${!!on}" aria-label="Serie ${si + 1}${say}">${reps(now[si], kn.length > 1)}${better ? '<i>↑</i>' : ''}</button></td>`;
  }).join('');
  return `<div class="cmp-box"><table class="cmp ${it.log.length > 4 ? 'many' : ''}"><thead><tr><td></td>${load ? '<th>kg</th>' : ''}${idx.map((si) => `<th>${si + 1}</th>`).join('')}</tr></thead>
    <tbody><tr><th>${edit ? 'Fatto' : 'Oggi'}</th>${kn.length || plan === null ? kgCell(kn) : `<td class="kg">${fmt(plan)}</td>`}${cells}</tr>
    <tr class="was"><th>Ultima volta${prev[0] ? `<small>${ago(prev[0].session.startedAt)}</small>` : ''}</th>${kgCell(kw)}${was.map((w) => `<td>${reps(w, kw.length > 1) || '–'}</td>`).join('')}</tr></tbody></table></div>`;
}

/* ---------- Colonne della serie ---------- */

// Dischi da mettere per lato, oppure i pesi più vicini che puoi comporre
function platesHtml(exId, kg) {
  const l = loadsOf(exId);
  if (!l || kg === null) return '';
  const t = sideText(exId, kg);
  if (t) return `Dischi: <b>${t}</b>`;
  const near = [l.filter((x) => x.kg < kg).at(-1), l.find((x) => x.kg > kg)].filter(Boolean);
  return `<span>Con i tuoi dischi:</span>${near.map((x) => `<button data-act="setkg" data-kg="${x.kg}">${kgText(x.kg)}</button>`).join('')}`;
}

function drawColumns() {
  const box = $('gauges'), s = current();
  if (!box || !s || !S.sel) return;
  const it = itemAt(s, S.sel), last = L.lastEntry(L.previous(S.sessions, it, s), S.sel.s, S.sel.side);
  const kg = num(S.draft.kg), reps = num(S.draft.reps) || 0, load = UNITS[it.unit].load || S.draft.kg !== '' || !!S.draft.more;
  // Con l'obiettivo di ripetizioni la fascia va dal massimo previsto all'obiettivo, solo a quel peso
  const g = s.endedAt === null ? L.advice(S.sessions, it, s, rules()) : null, goal = g?.type === 'reps' ? g.goal : 0;
  const band = goal && kg === g.kg ? [it.max, goal] : [it.min, it.max];
  if (box.dataset.load !== String(load)) {
    box.innerHTML = `<div class="levels">${load ? V.column('kg', it.unit === 'mano' ? 'kg per mano' : 'kg') : ''}${V.column('reps', 'ripetizioni')}</div>${load ? '' : '<button class="more" data-act="morekg">Aggiungi kg</button>'}${load && loadsOf(it.exId) ? '<div id="plates"></div>' : ''}`;
    if (!box.dataset.load) V.dragColumns(box, {
      get: (f) => ({ v: num(S.draft[f]) || 0, step: f === 'kg' ? itemAt(current(), S.sel).step : 1, list: f === 'kg' ? kgsOf(itemAt(current(), S.sel).exId) : null }),
      set(f, v) { S.draft[f] = fmt(v); refreshRamp(); drawColumns(); },
      end() {
        S.dragged = true; // il clic che segue non è un tocco
        setTimeout(() => { S.dragged = false; }, 60);
        if (S.closed) { S.closed = false; renderDock(); } else drawColumns();
      },
    });
    box.dataset.load = String(load);
  }
  if ($('plates')) $('plates').innerHTML = platesHtml(it.exId, kg);
  // Mentre trascini la scala resta ferma; si adatta quando lasci
  if (!box.classList.contains('hold')) box.max = { kg: V.kgMax(Math.max(kg || 0, last?.kg || 0)), reps: V.repsMax(Math.max(reps, last?.reps || 0, band[1])) };
  for (const f of ['kg', 'reps']) {
    const el = $(f);
    if (!el) continue;
    if (el !== document.activeElement) el.value = S.draft[f];
    V.setColumn(el.closest('.col'), f === 'kg' ? { v: kg || 0, max: box.max.kg, last: last?.kg } : { v: reps, max: box.max.reps, last: last?.reps, band });
  }
}

/* ---------- Recupero ---------- */

function viewRest(s) {
  const p = S.sel, it = itemAt(s, p), t = S.timer, D = S.draft, kg = num(D.kg);
  // Se restano serie di avvicinamento, viene prima quella
  const k = rampNext(s, it);
  const next = k >= 0 ? `avvicinamento, ${rampText(kg, L.RAMP[k], it)} × ${L.RAMP[k].reps}${rampSide(s, it, L.RAMP[k]) ? `, ${rampSide(s, it, L.RAMP[k])}` : ''}`
    : `serie ${p.s + 1} di ${it.log.length}${p.side ? (p.side === 'L' ? ', sinistra' : ', destra') : ''}${D.reps ? `: ${kg === null ? `${D.reps} ripetizioni` : `${D.kg} × ${D.reps}`}` : ''}`;
  const side = sideText(it.exId, k >= 0 ? rampAt(kg, L.RAMP[k], it) : kg);
  return `<div id="level"></div><div class="rest-in"><div class="rest-top"><h1>${t.side ? 'Cambio lato' : 'Recupero'}${it.uni && (t.side || k < 0) ? `<small>${t.side ? 'pausa tra i lati' : 'serie finita'}</small>` : ''}</h1><button class="btn" data-act="peek">Vedi la seduta</button></div>
    <div class="t" id="time">${L.clock(L.remaining(t))}</div>
    <div class="rest-next">${stairsOf(s, p)}<p><b>${esc(nameOf(it))}</b>${next}${side ? `<br>${side}` : ''}</p></div></div>`;
}

// Il video si apre fuori dall'app; seduta e timer restano salvati
const videoLink = (e, cls = '', text = 'Video') => (videoOf(e) ? `<a class="${cls}" data-video href="${esc(videoOf(e))}" target="_blank" rel="noopener noreferrer">${text}</a>` : '');

// Seduta corta: compare solo se fa risparmiare almeno qualche minuto
function shortHtml(s) {
  if (s.short) return '<button class="more" data-act="unshort">Seduta corta: rimetti le serie tolte</button>';
  const n = L.spare(s).length;
  if (n < 2) return '';
  const c = structuredClone(s);
  L.shorten(c);
  const save = Math.round((L.minutes(s, pauseId) - L.minutes(c, pauseId)) * L.pace(S.sessions, pauseId));
  return save < 3 ? '' : `<button class="more" data-act="short">Ho poco tempo: ${n} serie in meno, −${save} min</button>`;
}

function viewSession(s) {
  const edit = s.endedAt !== null, mon = rules().monitored, ramps = edit ? [] : L.rampItems(s);
  const blocks = s.blocks.map((b, bi) => `<section class="block">
    ${b.items.length > 1 ? `<header>In coppia · recupero ${restText(b.rest)} tra gli esercizi</header>` : ''}
    ${b.items.map((it, ii) => {
      const prev = L.previous(S.sessions, it, s), ref = `data-b="${bi}" data-i="${ii}"`;
      const on = S.sel?.b === bi && S.sel?.i === ii;
      const memo = [it.pain !== null ? `Fastidio ${it.pain}/10` : '', it.gave ? 'Ha ceduto / si stacca' : '', it.weak ? 'Meno forza' : '', it.note].filter(Boolean).join(' · ');
      const old = prev[0]?.item.note, ex = byId(it.exId), tech = ex?.note, tip = videoTip(ex);
      const pause = it.uni ? pauseOf(ex, b.rest) : 0, state = on ? 'now-on' : L.isComplete(it) || it.stopped ? 'over' : '';
      const n = L.setsDone(it), notes = [tech, tip && `Video: ${tip}.`, old && !edit ? `Nota precedente: ${old}` : ''].filter(Boolean);
      if (!edit && !on) return `<button class="row ex-mini ${state}" data-act="focusex" ${ref}><span><b>${esc(nameOf(it))}</b><small>${[target(it, it.uni), memo ? esc(memo) : '', mon.has(it.exId) && it.pain === null && n ? 'fastidio da segnare' : ''].filter(Boolean).join(' · ')}</small></span>
        <span class="end">${L.isComplete(it) ? CHECK : it.stopped ? 'interrotto' : n ? `${n} di ${it.log.length}` : ''}</span></button>`;
      return `<article class="ex ${state}"><div class="ex-top"><div class="ex-name"><h3>${esc(nameOf(it))}</h3>${videoLink(ex)}</div>
        <p>${target(it, it.uni)}${it.unit !== 'kg' ? ` · ${UNITS[it.unit].label}` : ''} · margine ${L.rirLabel(it.rir)}${b.items.length > 1 || it.uni ? '' : ` · recupero ${restText(b.rest)}`}${it.uni ? `<br>${pause === b.rest ? `recupero ${restText(pause)} dopo ogni lato` : [pause ? `${restText(pause)} tra i lati` : '', b.items.length > 1 ? '' : `${restText(b.rest)} a serie finita`].filter(Boolean).join(', poi ')}` : ''}</p></div>
        ${tipHtml(s, it, bi, ii)}${lowerTip(s, it, bi, ii)}${rampHtml(s, it, bi, ii, ramps)}
        ${on ? '<div id="gauges"></div>' : ''}${compareHtml(s, it, bi, ii, prev, edit)}
        ${memo ? `<p class="memo">${esc(memo)}</p>` : ''}
        <div class="ex-foot"><button data-act="pain" ${ref} class="${it.pain > S.settings.painLimit || it.gave || it.weak ? 'hurt' : ''}">${mon.has(it.exId) && it.pain === null && L.setsDone(it) ? 'Segna fastidio' : 'Fastidio e nota'}</button>
        ${edit ? '' : it.stopped && !L.isComplete(it) ? `<button data-act="resume" ${ref}>Riprendi esercizio</button>` : `<button data-act="swap" ${ref}>Sostituisci</button>`}
        <button data-act="addset" ${ref}>+ serie</button></div>
        ${notes.length ? `<details class="notes"><summary>Nota tecnica</summary>${notes.map((x) => `<p class="memo">${esc(x)}</p>`).join('')}</details>` : ''}</article>`;
    }).join('')}</section>`).join('');
  const a = s.after;
  return `<div class="head stick"><button class="back" data-act="closesession">‹ ${edit ? 'Storico' : 'Sedute'}</button>${strip(doneSets(s))}
      ${edit ? '' : '<button class="btn" data-act="finish">Termina</button>'}</div>
    <h1>${esc(s.name)}</h1><p class="lead">${edit
      ? `${dateIt(s.startedAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. Tocca una serie per correggerla.`
      : `Iniziata alle ${timeIt(s.startedAt)} · ${L.countDone(s)} serie su ${L.countAll(s)}${L.nextSet(s) ? ` · circa ${about(L.minutes(s, pauseId))} min` : ''}`}</p>
    ${edit ? '' : shortHtml(s)}
    ${s.warmup ? `<button class="warm" data-act="warm" aria-pressed="${s.warmed}"><span><b>Riscaldamento</b>${esc(s.warmup)}</span>${s.warmed ? CHECK : '<i>Fatto</i>'}</button>` : ''}
    ${blocks}
    <div class="stack card">${edit ? `<div class="fields"><label class="wide">Data della seduta<input class="f" type="date" id="sdate" value="${L.dayKey(s.startedAt)}" max="${L.dayKey()}"></label></div>
      <p class="soft">Giorno dopo: ${a.feel || 'non registrato'}. Fastidio di notte: ${a.night === null ? 'non registrato' : a.night ? 'sì' : 'no'}.</p>
      <button class="btn" data-act="after" data-id="${esc(s.id)}">Modifica il giorno dopo</button>` : ''}
    <button class="btn danger" data-act="delsession">Elimina seduta</button></div>`;
}

function renderDock() {
  const d = $('dock'), s = current();
  const over = isOver(), working = !!s && (s.endedAt === null || !!S.sel); // Ferma c'è in ogni schermata
  haltInSheet();
  if (!working && !over) { d.hidden = true; d.innerHTML = ''; return; }
  const t = over || s.endedAt === null ? S.timer : null, closed = S.sel && S.closed;
  d.hidden = !!closed && !t; // chiuso: resta solo il recupero, se sta scorrendo
  let h = '';
  d.classList.toggle('calm', resting());
  if (resting()) {
    d.innerHTML = '<div class="duo"><button class="btn ghost" data-act="tadd" data-n="-15" aria-label="Togli 15 secondi">−15 s</button><button class="btn ghost" data-act="tadd" data-n="15" aria-label="Aggiungi 15 secondi">+15 s</button></div><button class="btn main" data-act="tstop">Pronto</button>';
    tick();
    return;
  }
  if (t) {
    const left = L.remaining(t);
    h += `<div class="timer ${over ? 'over' : 'run'}"><div class="t" id="time">${over ? '+' : ''}${L.clock(left)}<small>${t.side ? (over ? 'Tocca all\'altro lato' : 'Cambio lato') : over ? 'Recupero finito' : S.sel && rampNext(s, itemAt(s, S.sel)) >= 0 ? 'Poi avvicinamento' : S.sel ? `Poi serie ${S.sel.s + 1} di ${itemAt(s, S.sel).log.length}` : 'Recupero'}</small></div>
      ${over ? HALT : '<button data-act="tadd" data-n="-15" aria-label="Togli 15 secondi">−15</button><button data-act="tadd" data-n="15" aria-label="Aggiungi 15 secondi">+15</button><button data-act="tstop">Salta</button>'}</div>`;
  }
  if (closed || !working) { /* niente campi */ } else if (S.sel) {
    const p = S.sel, it = itemAt(s, p), done = L.getEntry(it, p.s, p.side), D = S.draft, extra = p.s >= it.sets;
    const label = p.side === 'L' ? 'Sinistra fatta' : p.side === 'R' ? 'Destra fatta' : 'Serie fatta';
    h += `${it.uni ? `<div class="sides" role="group" aria-label="Lato">${[['L', 'Sinistra'], ['R', 'Destra']].map(([k, n]) =>
      `<button data-act="side" data-side="${k}" aria-pressed="${p.side === k}">${n}${L.getEntry(it, p.s, k) ? ' ✓' : ''}</button>`).join('')}</div>` : ''}
    <div class="rir" role="group" aria-label="Ripetizioni di margine"><span>Margine, previsto ${L.rirLabel(it.rir)}</span>${[0, 1, 2, 3, 4, 5].map((n) =>
      `<button data-act="rir" data-n="${n}" aria-pressed="${D.rir === n}">${n === 5 ? '5+' : n}</button>`).join('')}</div>
    ${done || s.endedAt !== null || extra
      ? `<div class="duo"><button class="btn ghost" data-act="delset">${done ? 'Cancella' : extra ? 'Togli serie' : 'Annulla'}</button><button class="btn main" data-act="saveset">${done ? 'Aggiorna' : label}</button></div>`
      : `<button class="btn main" data-act="saveset">${label}</button>`}`;
  } else h += '<button class="btn main" data-act="finish">Termina seduta</button>';
  d.innerHTML = h;
  drawColumns();
  tick();
}

/* ---------- Fogli della seduta ---------- */

function painSheet(b, i, auto = false, note = false) {
  const it = itemAt(current(), { b, i }), ref = `data-b="${b}" data-i="${i}"`, alarm = it.gave || it.weak;
  sheet(`<h2>${esc(nameOf(it))}</h2><p>Quanto fastidio, da 0 a 10?</p><div class="pains">${Array.from({ length: 11 }, (_, n) =>
      `<button class="${n > S.settings.painLimit ? 'hi' : ''}" data-act="setpain" ${ref} data-n="${n}" aria-pressed="${it.pain === n}">${n}</button>`).join('')}
      ${it.pain !== null ? `<button class="none" data-act="setpain" ${ref}>Togli</button>` : ''}</div>
    <div class="flags"><button data-act="flag" data-f="gave" ${ref} aria-pressed="${it.gave}">Ha ceduto / si stacca</button>
      <button data-act="flag" data-f="weak" ${ref} aria-pressed="${it.weak}">Meno forza</button>
      ${it.note || note ? '' : `<button data-act="shownote" ${ref}>Nota</button>`}</div>
    ${alarm ? `<div class="tip pain"><span>Meglio interrompere questo esercizio per oggi. Nessun aumento, ed è consigliato un controllo medico. Decidi tu.</span>${
      current().endedAt === null && !it.stopped && !L.isComplete(it) ? `<button data-act="stop" ${ref}>Interrompi</button>` : ''}</div>` : ''}
    ${it.note || note ? `<div class="fields"><label class="wide">Nota<textarea class="f" id="note" maxlength="2000" ${ref}>${esc(it.note)}</textarea></label></div>` : ''}
    <div class="stack"><button class="btn ${it.pain === null && auto ? 'link' : 'main'}" data-act="close">${it.pain === null && auto ? 'Non registrare' : 'Fatto'}</button></div>`, true);
}

function afterSheet(id) {
  const s = S.sessions.find((x) => x.id === id), a = s.after;
  S.afterSid = id;
  if (!a.asked) { a.asked = true; saveSession(s); } // senza risposta resta "non registrato"
  const btn = (k, v, n) => `<button data-act="setafter" data-k="${k}" data-v="${v}" aria-pressed="${a[k] === v}">${n}</button>`;
  sheet(`<h2>Il giorno dopo ${esc(s.name)}</h2><p class="soft">Seduta di ${ago(s.startedAt) === 'ieri' ? 'ieri' : dateIt(s.startedAt, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
    <h3>Rispetto a prima?</h3><div class="flags three">${btn('feel', 'meglio', 'Meglio')}${btn('feel', 'uguale', 'Uguale')}${btn('feel', 'peggio', 'Peggio')}</div>
    <h3>Ha dato fastidio di notte?</h3><div class="flags two">${btn('night', false, 'No')}${btn('night', true, 'Sì')}</div>
    <div class="stack"><button class="btn main" data-act="close">${a.feel || a.night !== null ? 'Fatto' : 'Non registrare'}</button></div>`, true);
}
function maybeAskAfter() {
  if (sheetEl.open || current() || live()) return;
  const p = L.pendingAfter(S.sessions, rules().monitored);
  if (p.length) afterSheet(p[0].id);
}

function swapSheet(b, i) {
  const it = itemAt(current(), { b, i }), ex = byId(it.exId), here = new Set([it.exId]);
  const row = (e) => `<button class="row" data-act="swapto" data-b="${b}" data-i="${i}" data-ex="${esc(e.id)}"><span><b>${esc(e.name)}</b><small>${esc(e.muscle)}</small></span></button>`;
  const ok = (e) => e && !e.archived && !here.has(e.id);
  const alts = (ex?.alts || []).map(byId).filter(ok);
  alts.forEach((e) => here.add(e.id));
  const same = S.exercises.filter((e) => ok(e) && e.muscle === it.muscle), rest = S.exercises.filter((e) => ok(e) && e.muscle !== it.muscle);
  sheet(`<h2>Al posto di ${esc(nameOf(it))}</h2>${alts.length ? `<div class="list">${alts.map(row).join('')}</div>` : ''}
    ${same.length ? `<h3>Altri per ${it.muscle.toLowerCase()}</h3><div class="list">${same.map(row).join('')}</div>` : ''}
    <details><summary>Altri muscoli</summary><div class="list">${rest.map(row).join('')}</div></details>
    <div class="stack"><button class="btn" data-act="find" data-m="swap" data-b="${b}" data-i="${i}">Cerca nel catalogo</button><button class="btn link" data-act="close">Annulla</button></div>`);
}

/* ---------- Storico ---------- */

function viewHistory() {
  const list = S.sessions.filter((s) => s.endedAt !== null).sort((a, b) => b.startedAt - a.startedAt);
  if (!list.length) return '<h1>Storico</h1><div class="card empty">Qui trovi le sedute terminate. Potrai aprirle e correggerle.</div>';
  let month = '', h = '<h1>Storico</h1>';
  for (const s of list) {
    const m = dateIt(s.startedAt, { month: 'long', year: 'numeric' });
    if (m !== month) { h += `${month ? '</div>' : ''}<h2>${m}</h2><div class="list">`; month = m; }
    h += `<button class="row" data-act="open" data-id="${esc(s.id)}"><span><b>${esc(s.name)}</b><small>${dateIt(s.startedAt)}</small></span>
      <span class="end">${L.countDone(s)} serie<br>${Math.round((s.endedAt - s.startedAt) / 60000)} min</span></button>`;
  }
  return `${h}</div>`;
}

/* ---------- Corpo ---------- */

const kg1 = (n) => n.toFixed(1).replace('.', ',');
// Calorie e macro dei giorni con i pasti vengono dal diario. Oggi non entra in medie e grafici finché non è finito.
const bodyDays = (whole) => F.withMeals(S.body, S.diary).map((b) => (!whole && b.meals && b.date === L.dayKey() ? { ...b, kcal: null, protein: null, carbs: null, fat: null } : b));
const hasMeals = (date) => S.diary.some((x) => x.date === date);
const FROM_MEALS = ['kcal', 'protein', 'carbs', 'fat'];
function viewBody() {
  const date = S.bodyDate || L.dayKey(), goals = S.settings.goals;
  const body = bodyDays(true), d = body.find((b) => b.date === date) || {}, auto = hasMeals(date);
  const ws = L.weeks(bodyDays(false)).filter((w) => w.n || w.kcal !== null);
  const now = ws.find((w) => w.start === L.weekStart(L.dayKey()) && w.n);
  const before = now && ws.find((w) => w.start === L.addDays(now.start, -7) && w.n);
  const diff = before ? L.round(now.weight - before.weight, 1) : null;
  const days = body.sort((a, b) => (a.date < b.date ? 1 : -1));
  return `<h1>Corpo</h1>
    ${now ? `<div class="card"><p class="soft">Peso medio di questa settimana, ${plural(now.n, 'pesata', 'pesate')}</p><p class="big">${kg1(now.weight)} <small>kg</small></p>
      <p class="soft">${diff === null ? 'Nessuna pesata la settimana scorsa' : diff === 0 ? 'Uguale alla settimana scorsa' : `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))} kg rispetto alla settimana scorsa`}${goals.kgBody !== null ? ` · obiettivo ${fmt(goals.kgBody)} kg` : ''}</p></div>` : ''}
    <div class="card"><div class="fields">
      <label class="wide">Giorno<input class="f" type="date" id="bdate" value="${date}" max="${L.dayKey()}"></label>
      ${L.BODY_FIELDS.map(([f, n, u]) => `<label>${n} (${u})<input class="f" data-body="${f}" inputmode="decimal" autocomplete="off" value="${fmt(d[f])}" ${auto && FROM_MEALS.includes(f) ? 'disabled' : ''}>${goals[f] !== null ? `<small>Obiettivo ${fmt(goals[f])}</small>` : ''}</label>`).join('')}
      </div>${auto ? '<p class="soft gap">Calorie e macro di questo giorno vengono da Pasti.</p>' : ''}<div class="stack gap"><button class="btn main" data-act="savebody">Salva giorno</button><button class="btn link" data-act="page" data-k="goals">Imposta obiettivi</button></div></div>
    ${ws.length ? `<h2>Settimane</h2><div class="card"><table><thead><tr><th>Dal lunedì</th><th>Peso medio</th><th>Kcal medie</th></tr></thead><tbody>${
      ws.slice(0, 12).map((w) => `<tr><td>${dateIt(L.dayToMs(w.start), { day: 'numeric', month: 'short' })}</td><td>${w.n ? `${kg1(w.weight)} kg` : '–'}</td><td>${w.kcal === null ? '–' : fmt(w.kcal, 0)}</td></tr>`).join('')
    }</tbody></table></div>` : ''}
    ${days.length ? `<h2>Giorni</h2><div class="list">${days.slice(0, 120).map((b) => `<button class="row" data-act="bodyday" data-date="${b.date}"><span><b>${dateIt(L.dayToMs(b.date), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</b>
      <small>${L.BODY_FIELDS.slice(1).filter(([f]) => b[f] !== null).map(([f, n, u]) => `${n} ${fmt(b[f])} ${u}`).join(' · ')}</small></span><span class="end val">${b.kgBody !== null ? `${fmt(b.kgBody)} kg` : ''}</span></button>`).join('')}</div>` : ''}`;
}
// 4 kcal per grammo di proteine e carboidrati, 9 di grassi
const goalSum = (g) => (F.MACROS.every(([f]) => g[f]) ? `Questi macro fanno circa ${kcalText(F.energy({ ...g, fiber: 0 }))} kcal.` : '');
const viewGoals = () => `${back('Indietro')}<h1>Obiettivi</h1><p class="lead">Tutti facoltativi. Lascia vuoto ciò che non ti serve.</p>
  <div class="card"><div class="fields">${L.BODY_FIELDS.map(([f, n, u]) => `<label>${n} (${u})<input class="f" data-goal="${f}" inputmode="decimal" autocomplete="off" value="${fmt(S.settings.goals[f])}"></label>`).join('')}</div><p class="soft gap" id="goalsum">${goalSum(S.settings.goals)}</p>
  <div class="stack gap"><button class="btn main" data-act="savegoals">Salva obiettivi</button></div></div>`;

/* ---------- Progressi ---------- */

const BODY_CHARTS = { 'corpo:peso': 'Peso', 'corpo:vita': 'Girovita', 'corpo:kcal': 'Calorie', 'corpo:macro': 'Macro' };

function viewProgress() {
  const P = S.prog, names = new Map(), muscles = new Set();
  S.sessions.forEach((s) => L.itemsOf(s).forEach((i) => { if (L.setsDone(i)) { names.set(i.exId, nameOf(i)); muscles.add(i.muscle); } }));
  const ex = [...names].sort((a, b) => a[1].localeCompare(b[1], 'it')).map(([k, n]) => [`ex:${k}`, n]);
  const mu = MUSCLES.filter((m) => muscles.has(m)).map((m) => [`mu:${m}`, m]);
  const all = [...ex, ...mu, ...Object.entries(BODY_CHARTS)];
  if (!all.some(([k]) => k === P.sel)) P.sel = all[0][0];
  const group = (n, l) => (l.length ? `<optgroup label="${n}">${options(l, P.sel)}</optgroup>` : '');
  return `<h1>Progressi</h1><div class="card">
    <div class="fields"><label class="wide">Cosa vuoi vedere<select class="f" id="psel">${group('Esercizi', ex)}${group('Serie a settimana', mu)}${group('Corpo', Object.entries(BODY_CHARTS))}</select></label></div>
    ${P.sel.startsWith('ex:') ? seg('pmetric', P.metric, [['kg', 'Carico'], ['reps', 'Ripetizioni'], ['pain', 'Fastidio']]) : ''}
    ${seg('prange', P.range, [[30, '1 mese'], [90, '3 mesi'], [365, '1 anno'], [0, 'Tutto']])}
    <div class="chart" id="chart"></div><div id="ctable"></div></div>${volumeCard(L.dayKey())}`;
}

function drawChart() {
  const P = S.prog, host = $('chart'), from = P.range ? Date.now() - P.range * DAY : 0;
  const body = bodyDays(false), pts = (f) => body.filter((b) => b[f] !== null).sort((a, b) => (a.date < b.date ? -1 : 1)).map((b) => ({ x: L.dayToMs(b.date), y: b[f] }));
  let series, unit, note = '', empty = 'Nessun dato in questo periodo. Inseriscilo in Corpo o in Pasti.';
  if (P.sel === 'corpo:peso') {
    unit = 'kg';
    series = [
      { name: 'Media settimanale', slot: 1, points: L.weeks(body).filter((w) => w.n).reverse().map((w) => ({ x: L.dayToMs(L.addDays(w.start, 3)), y: L.round(w.weight, 1) })) },
      { name: 'Pesata', slot: 1, faint: true, line: false, points: pts('kgBody') },
    ];
  } else if (P.sel === 'corpo:vita') { unit = 'cm'; series = [{ name: 'Girovita', slot: 1, points: pts('waist') }];
  } else if (P.sel === 'corpo:kcal') { unit = 'kcal'; series = [{ name: 'Calorie', slot: 1, points: pts('kcal') }];
  } else if (P.sel === 'corpo:macro') {
    unit = 'g';
    series = [['Proteine', 'protein'], ['Carboidrati', 'carbs'], ['Grassi', 'fat']].map(([name, f], i) => ({ name, slot: i + 1, points: pts(f) }));
  } else if (P.sel.startsWith('mu:')) {
    unit = 'serie'; note = 'Serie fatte per settimana, dal lunedì'; empty = 'Nessuna serie in questo periodo.';
    series = [{ name: 'Serie', slot: 1, points: L.weeklySets(S.sessions, P.sel.slice(3)) }];
  } else {
    unit = { kg: 'kg', reps: 'rip.', pain: '/ 10' }[P.metric];
    note = { kg: 'Carico più alto di ogni seduta', reps: 'Media di ripetizioni per serie', pain: 'Fastidio registrato, da 0 a 10' }[P.metric];
    empty = { kg: 'Nessun carico in questo periodo.', reps: 'Nessuna serie in questo periodo.', pain: 'Nessun fastidio registrato in questo periodo.' }[P.metric];
    series = [{ name: 'Valore', slot: 1, points: L.metric(L.exerciseHistory(S.sessions, P.sel.slice(3)), P.metric) }];
  }
  series = series.map((s) => ({ ...s, points: s.points.filter((p) => p.x >= from) })).filter((s) => s.points.length);
  if (!series.length) { host.innerHTML = `<p class="empty">${empty}</p>`; return; }
  lineChart(host, { series, unit, label: note || BODY_CHARTS[P.sel] });
  const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort((a, b) => b - a).slice(0, 200);
  $('ctable').innerHTML = `${note ? `<p class="soft">${note}</p>` : ''}<details><summary>Vedi i valori</summary><table><thead><tr><th>Data</th>${
    series.map((s) => `<th>${s.name} (${unit})</th>`).join('')}</tr></thead><tbody>${
    xs.map((x) => `<tr><td>${dateIt(x, { day: 'numeric', month: 'short', year: '2-digit' })}</td>${series.map((s) => `<td>${fmt(s.points.find((p) => p.x === x)?.y ?? null, 1) || '–'}</td>`).join('')}</tr>`).join('')
  }</tbody></table></details>`;
}

/* ---------- Pasti ---------- */

const foodDay = () => S.foodDate || L.dayKey();
const entriesOf = (date, meal = null) => S.diary.filter((x) => x.date === date && (meal === null || x.meal === meal)).sort((a, b) => a.at - b.at);
const kcalText = (n) => Math.round(n).toLocaleString('it-IT', { useGrouping: 'always' });
const perText = (f) => (f.per === 'pz' ? 'per porzione' : `per 100 ${f.per}`);
const qtyText = (x) => (x.per === 'pz' ? `${fmt(x.qty)} ${x.qty === 1 ? 'porzione' : 'porzioni'}` : `${fmt(x.qty)} ${x.per}`);
const dayName = (date) => { const n = L.daysBetween(date, L.dayKey()); return n === 0 ? 'Oggi' : n === 1 ? 'Ieri' : dateIt(L.dayToMs(date), { weekday: 'short', day: 'numeric', month: 'short' }); };

function viewMeals() {
  const date = foodDay(), all = entriesOf(date), t = F.totals(all), g = S.settings.goals, left = g.kcal ? g.kcal - t.kcal : null;
  const part = (v, goal) => Math.min(100, Math.max(0, (v / goal) * 100));
  const macro = ([f, name]) => {
    const goal = g[f], miss = goal ? Math.round(goal - t[f]) : null, h = goal ? part(t[f], goal) : 0;
    return `<div class="mac ${miss !== null && miss < 0 ? 'past' : ''}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect y="${100 - h}" width="100" height="${h}"/></svg>
      <small>${name}</small><b>${miss === null ? Math.round(t[f]) : Math.abs(miss)} g</b><small>${miss === null ? 'mangiati' : `${miss < 0 ? 'in più' : 'mancano'}<br>${Math.round(t[f])} di ${fmt(goal)}`}</small></div>`;
  };
  return `<div class="head"><h1>Pasti</h1><div class="days"><button data-act="foodday" data-n="-1" aria-label="Giorno prima">‹</button><b>${dayName(date)}</b><button data-act="foodday" data-n="1" aria-label="Giorno dopo" ${date < L.dayKey() ? '' : 'disabled'}>›</button></div></div>
    <div class="card fuel"><p class="soft">${left === null ? 'Calorie mangiate' : left < 0 ? 'Oltre l\'obiettivo di' : 'Mancano'}</p><p class="big">${kcalText(left === null ? t.kcal : Math.abs(left))} <small>kcal</small></p>
      ${left === null ? '' : `<svg class="meter" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6"/><rect class="on" width="${part(t.kcal, g.kcal)}" height="6"/></svg><p class="soft">${kcalText(t.kcal)} di ${kcalText(g.kcal)}</p>`}
      <div class="macs">${F.MACROS.map(macro).join('')}</div>
      ${t.missing ? `<p class="soft gap">${plural(t.missing, 'alimento non ha', 'alimenti non hanno')} tutti i macro: il conto è parziale.</p>` : ''}
      ${g.kcal && F.MACROS.every(([f]) => g[f]) ? '' : '<button class="btn gap" data-act="page" data-k="goals">Imposta calorie e macro</button>'}</div>
    <div class="stack gap"><button class="btn main" data-act="scan">Scansiona codice</button></div>
    ${F.MEALS.map((name, m) => {
      const l = entriesOf(date, m), old = l.length ? [] : entriesOf(L.addDays(date, -1), m);
      return `<section class="block meal"><div class="meal-top"><span><b>${name}</b>${l.length ? `<small>${kcalText(F.totals(l).kcal)} kcal</small>` : ''}</span>${old.length ? `<button class="again" data-act="again" data-m="${m}">Come il giorno prima</button>` : ''}<button class="plus" data-act="addfood" data-m="${m}" aria-label="Aggiungi a ${name}">+</button></div>
        ${l.map((x) => `<button class="row" data-act="eatedit" data-id="${esc(x.id)}"><span><b>${esc(x.name)}</b><small>${qtyText(x)}${x.brand ? ` · ${esc(x.brand)}` : ''}</small></span><span class="end">${kcalText(F.scaled(x, 'kcal'))}</span></button>`).join('')}</section>`;
    }).join('')}`;
}

/* Scelta dell'alimento: prima i tuoi, poi gli alimenti semplici, poi la rete */
const foodRow = (f) => `<button class="row" data-act="foodpick" data-id="${esc(f.id)}"><span><b>${esc(f.name || 'Senza nome')}</b><small>${esc([f.brand, f.n.kcal === null ? 'valori da completare' : `${kcalText(f.n.kcal)} kcal ${perText(f)}`].filter(Boolean).join(' · '))}</small></span><span class="end">›</span></button>`;
const baseLeft = () => { const has = new Set(S.foods.map((f) => f.id)); return BASE.filter((f) => !has.has(f.id)); };
function foodList() {
  const q = S.foodq.trim(), o = S.online;
  if (!q) {
    const l = [...S.foods].sort((a, b) => b.used - a.used).slice(0, 30);
    return l.length ? `<h3>Usati di recente</h3><div class="list">${l.map(foodRow).join('')}</div>` : '<p class="empty">Scansiona un prodotto o cerca un alimento. Quelli che usi restano qui, anche senza rete.</p>';
  }
  const l = F.find([...S.foods, ...baseLeft()], q), net = o?.q === q ? o : null;
  const news = (net?.list || []).filter((f) => !S.foods.some((x) => x.id === f.id || F.sameCode(x.code, f.code)));
  return `${l.length ? `<div class="list">${l.map(foodRow).join('')}</div>` : ''}
    ${!net ? `<div class="stack"><button class="btn ${l.length ? '' : 'main'}" data-act="online">Cerca «${esc(q)}» online</button></div>`
      : net.wait ? '<p class="empty">Cerco online…</p>' : net.error ? `<p class="empty">${net.error}</p><div class="stack"><button class="btn" data-act="online">Riprova</button></div>`
        : `<h3>Online</h3>${news.length ? `<div class="list">${news.map(foodRow).join('')}</div><p class="soft gap">Dati di Open Food Facts, inseriti dagli utenti (licenza ODbL).</p>` : '<p class="empty">Nessun altro prodotto trovato. Prova con meno parole, oppure crealo tu.</p>'}`}`;
}
function foodSheet(meal) {
  Object.assign(S, { meal, foodq: '', online: null, eat: null, form: null });
  sheet(`<div class="pick-top"><div class="pick-title"><h2>${F.MEALS[meal]}</h2><button data-act="close">Annulla</button></div>
    <input class="f" id="fq" type="search" placeholder="Cerca un alimento" aria-label="Cerca un alimento" autocomplete="off" autocorrect="off" enterkeyhint="search" maxlength="80">
    <div class="duo"><button class="btn main" data-act="scan" data-m="${meal}">Scansiona</button><button class="btn" data-act="newfood">Crea nuovo</button></div></div><div id="flist">${foodList()}</div>`);
}
const findFood = (id) => S.foods.find((f) => f.id === id) || BASE.find((f) => f.id === id) || S.online?.list?.find((f) => f.id === id) || null;

async function fromNet(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try {
    const r = await fetch(url, { signal: c.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`risposta ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}
const netError = () => (navigator.onLine ? 'Il database online non risponde. Riprova tra poco.' : 'Sei senza rete: puoi usare i tuoi alimenti, quelli semplici o crearne uno.');

// Quantità, con i valori che cambiano mentre scrivi. e: { food, qty, meal, entry }
function eatSheet(e) {
  S.eat = e;
  S.form = null;
  const f = e.food, u = f.per === 'pz' ? 'porzioni' : f.per;
  const chips = [...new Set([f.last, f.portion, ...(f.per === 'pz' ? [0.5, 1, 2] : [50, 100, 150, 200])].filter(Boolean))].slice(0, 5);
  sheet(`<h2>${esc(f.name)}</h2><p class="soft">${esc([f.brand, `${kcalText(f.n.kcal)} kcal ${perText(f)}`].filter(Boolean).join(' · '))}</p>
    ${F.odd(f.n) && f.src !== 'base' ? '<div class="tip wait gap"><span>Calorie e macro non tornano tra loro: controlla l\'etichetta. Con l\'alcol è normale.</span></div>' : f.src === 'off' && !f.count ? '<div class="tip gap"><span>Dati inseriti dagli utenti: la prima volta confrontali con l\'etichetta.</span></div>' : ''}
    <div class="qty"><button data-act="eatstep" data-n="-1" aria-label="Meno">−</button><label><input id="eq" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${esc(e.qty)}" aria-label="Quantità"><small>${u}</small></label><button data-act="eatstep" data-n="1" aria-label="Più">+</button></div>
    <div class="chips">${chips.map((q) => `<button data-act="eatqty" data-q="${q}">${q === f.portion && f.per !== 'pz' ? '1 porzione, ' : ''}${fmt(q)}${f.per === 'pz' ? '' : ` ${f.per}`}</button>`).join('')}</div>
    <div id="esum"></div>
    <div class="fields"><label class="wide">Pasto<select class="f" id="emeal">${options(F.MEALS.map((n, i) => [i, n]), e.meal)}</select></label></div>
    <div class="stack"><button class="btn main" data-act="eat">${e.entry ? 'Salva' : 'Aggiungi'}</button>${e.entry ? '<button class="btn danger" data-act="eatdel">Togli dal pasto</button>' : ''}
    <button class="btn link" data-act="fixfood">Correggi i valori</button><button class="btn link" data-act="close">Annulla</button></div>`);
  drawEat();
}
function drawEat() {
  const f = S.eat.food, q = num(S.eat.qty) || 0, v = (k) => F.scaled(f, k, q);
  $('esum').innerHTML = `<p class="big">${kcalText(v('kcal'))} <small>kcal</small></p><p class="soft">${F.MACROS.map(([k, n]) => `${n} <b>${v(k) === null ? '–' : `${fmt(v(k), 1)} g`}</b>`).join(' · ')}</p>`;
}

// Alimento nuovo o da correggere. o: { food, note, back } dove back è la voce da riaprire dopo
function foodForm({ food = {}, note = '', back: from = null }) {
  const f = { id: null, name: '', brand: '', code: '', per: 'g', portion: null, n: {}, ...food }, saved = f.id && S.foods.some((x) => x.id === f.id);
  S.form = { food: f, from };
  sheet(`<h2>${saved || from ? 'Correggi i valori' : 'Nuovo prodotto'}</h2>${note ? `<p class="soft">${esc(note)}</p>` : ''}
    <div class="fields gap"><label class="wide">Nome<input class="f" id="n-name" maxlength="150" autocomplete="off" value="${esc(f.name)}"></label>
      <label>Marca<input class="f" id="n-brand" maxlength="80" autocomplete="off" value="${esc(f.brand)}"></label>
      <label>Codice a barre<input class="f" id="n-code" inputmode="numeric" maxlength="14" autocomplete="off" value="${esc(f.code)}"></label>
      <label>Valori per<select class="f" id="n-per">${options([['g', '100 g'], ['ml', '100 ml'], ['pz', '1 porzione']], f.per)}</select></label>
      <label>Porzione (g o ml)<input class="f" id="n-portion" inputmode="decimal" autocomplete="off" placeholder="facoltativa" value="${fmt(f.portion)}"></label>
      ${F.NUTRIENTS.map(([k, n, u]) => `<label ${k === 'kcal' ? 'class="wide"' : ''}>${n} (${u})<input class="f" data-nut="${k}" inputmode="decimal" autocomplete="off" ${k === 'kcal' ? '' : 'placeholder="–"'} value="${fmt(f.n[k])}"></label>`).join('')}</div>
    <p class="soft gap">Servono solo nome e calorie, ma senza proteine, carboidrati e grassi il conto dei macro resta parziale.</p>
    <div class="stack"><button class="btn main" data-act="savefood">Salva e scegli la quantità</button>${saved ? '<button class="btn danger" data-act="delfood">Elimina dai miei alimenti</button>' : ''}<button class="btn link" data-act="close">Annulla</button></div>`);
}

function scanSheet(meal) {
  S.meal = meal;
  const cam = !!navigator.mediaDevices?.getUserMedia;
  sheet(`<div class="pick-title"><h2>Scansiona codice</h2><button data-act="close">Annulla</button></div>
    ${cam ? '<div class="cam"><video id="cam" playsinline muted></video><i></i><button id="torch" data-act="torch" aria-pressed="false" hidden>Luce</button></div><p class="soft" id="camsay">Tieni il codice nella cornice, a circa 15 cm. Se è sfocato, allontanati un po\'.</p>' : '<p class="soft">Qui la fotocamera non è disponibile: scrivi il codice.</p>'}
    <div class="code"><input class="f" id="code" inputmode="numeric" maxlength="14" autocomplete="off" enterkeyhint="search" placeholder="Oppure scrivi il codice" aria-label="Codice a barre"><button class="btn" data-act="sendcode">Cerca</button></div>
    ${native ? '' : '<div class="stack"><label class="btn">Usa una foto<input type="file" id="shot" accept="image/*" capture="environment" hidden></label></div>'}`);
  if (!cam) return;
  startCamera($('cam'), (code) => { navigator.vibrate?.(60); lookup(code); }).then((torch) => {
    S.torch = torch;
    if (torch && $('torch')) $('torch').hidden = false;
  }).catch((e) => {
    console.warn('Fotocamera', e?.name);
    if ($('camsay')) { $('camsay').textContent = e?.name === 'NotAllowedError' ? `Permesso della fotocamera negato. ${native ? 'Consentilo nelle impostazioni di Android' : 'Riaprila e consenti'}, oppure scrivi il codice${native ? '' : ' o usa una foto'}.` : `La fotocamera non si accende. Scrivi il codice${native ? '' : ' o usa una foto'}.`; document.querySelector('.cam').hidden = true; }
  });
}
const openFood = (food, meal = S.meal) => eatSheet({ food, meal, entry: null, qty: fmt(food.last || food.portion && food.per !== 'pz' && food.portion || (food.per === 'pz' ? 1 : 100)) });
let asked = 0;
async function lookup(raw) {
  const code = F.cleanCode(raw), mine = S.foods.filter((f) => F.sameCode(f.code, code)).sort((a, b) => b.used - a.used)[0], me = ++asked;
  if (mine) { openFood(mine); return; }
  sheet(`<h2>Cerco il prodotto</h2><p class="soft">Codice ${esc(code)}</p><div class="stack"><button class="btn link" data-act="close">Annulla</button></div>`);
  onClose = () => { asked++; };
  const label = F.byWeight(code) ? ' È un\'etichetta del banco: la prossima volta lo riconosco anche con un peso diverso.' : ' La prossima volta lo riconosco, anche senza rete.';
  let p, bad = '';
  try { p = await fromNet(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${F.OFF_FIELDS}`); } catch (e) { bad = navigator.onLine ? 'Il database online non risponde.' : 'Sei senza rete.'; }
  if (me !== asked) return; // chiuso nel frattempo
  onClose = null;
  const f = p?.product && p.status !== 0 ? { ...F.fromOff(p.product), id: `o${code}`, code } : null;
  if (f?.name && f.n.kcal !== null) openFood(f);
  else foodForm({ food: f || { code }, note: `${bad || (f ? 'Nel database mancano dei dati.' : 'Questo prodotto non è nel database.')} Copia i valori dall'etichetta.${label}` });
}

/* ---------- Altro ---------- */

function viewOther() {
  const st = S.settings, o = S.offline, old = S.plan.filter((w) => w.archived);
  const check = (k, n, sub) => `<label class="check"><span><b>${n}</b><small>${sub}</small></span><input type="checkbox" data-set="${k}" ${st[k] ? 'checked' : ''}></label>`;
  const planRow = (w) => `<button class="row" data-act="page" data-k="plan" data-id="${esc(w.id)}"><span><b>${esc(w.name)}</b><small>${
    esc(w.blocks.flatMap((b) => b.items.map((i) => byId(i.exId).name)).join(', ')) || 'Vuota'}</small></span><span class="end">›</span></button>`;
  const link = (k, n, sub) => `<button class="row" data-act="page" data-k="${k}"><span><b>${n}</b><small>${sub}</small></span><span class="end">›</span></button>`;
  return `<h1>Altro</h1>${updateNote()}
    <h2>Schede</h2><div class="list">${activePlan().map(planRow).join('')}<button class="row" data-act="addplan"><b>Nuova scheda</b><span class="end">+</span></button></div>
    ${old.length ? `<details><summary>Schede archiviate (${old.length})</summary><div class="list">${old.map(planRow).join('')}</div></details>` : ''}
    <h2>Allenamento</h2><div class="list">
      ${link('exercises', 'Esercizi', 'Archivio, alternative ed esercizi seguiti per il fastidio')}
      ${link('gear', 'Bilancieri e dischi', `${fmt(st.gear.big)} kg, EZ ${fmt(st.gear.ez)} kg, ${plural(Object.values(st.gear.plates).reduce((a, n) => a + n, 0), 'disco', 'dischi')}`)}
      ${link('block', 'Blocco', blockText())}
      ${link('medical', 'Riepilogo per il medico', 'Testo da copiare con ciò che hai registrato')}
      ${link('goals', 'Obiettivi', 'Peso, girovita, calorie e macro')}
      <label class="check"><span><b>Soglia del fastidio</b><small>Sopra questo valore nessun aumento.</small></span><select class="f slim" id="limit">${options(Array.from({ length: 10 }, (_, n) => [n, n]), st.painLimit)}</select></label></div>
    <h2>Timer e schermo</h2><div class="list">
      ${check('sound', 'Suono a fine recupero', `Suona finché non tocchi Ferma. ${native ? 'Anche a schermo bloccato, se permetti le notifiche.' : 'Tieni l\'app aperta: a schermo bloccato non può suonare.'}`)}
      ${check('loud', 'Suono prioritario', native ? 'Suona al volume della sveglia, anche in modalità silenziosa.' : 'Prova a suonare anche in modalità silenziosa. Può fermare la musica.')}
      ${check('wake', 'Schermo acceso durante la seduta', native || navigator.wakeLock ? 'Si riattiva da solo quando torni nell\'app.' : 'Non supportato da questo browser.')}
      <button class="row" data-act="testsound"><b>Prova il suono</b></button></div>
    <h2>Aspetto</h2>${seg('theme', st.theme, [['auto', native ? 'Come il telefono' : 'Come iPhone'], ['light', 'Chiaro'], ['dark', 'Scuro']])}
    <h2>Backup</h2><div class="card stack"><p class="soft">${st.lastBackup ? `Ultimo backup ${ago(st.lastBackup)}.` : 'Nessun backup finora.'} Contiene tutto ciò che hai registrato. Conservalo in un posto privato.</p>
      <button class="btn main" data-act="export">Esporta backup</button><button class="btn" data-act="import">Importa backup</button>
      <input type="file" id="file" accept=".json,application/json" hidden><button class="btn danger" data-act="wipe">Cancella tutti i dati</button></div>
    <h2>App</h2><div class="list"><div class="row"><span><b>${o?.ready ? 'Pronta per l\'uso offline' : 'Non ancora pronta offline'}</b>
      <small>${o?.ready ? `Versione ${esc(o.version)}` : 'Apri l\'app con la rete attiva e attendi qualche secondo.'}</small></span></div></div>
    <h2>Dati degli alimenti</h2><p class="soft">Prodotti: Open Food Facts, licenza ODbL. Alimenti semplici: USDA FoodData Central. Quando cerchi, a Open Food Facts arriva solo il codice o il testo cercato: i tuoi pasti restano sul telefono.</p>`;
}

function viewGear() {
  const g = S.settings.gear, bar = (k) => `<label>${BARS[k]} (kg)<input class="f" data-bar="${k}" inputmode="decimal" autocomplete="off" value="${fmt(g[k])}"></label>`;
  const kgs = (k) => L.plateLoads(g[k], g.plates).map((x) => fmt(x.kg)).join(' · ');
  return `${back()}<h1>Bilancieri e dischi</h1><p class="lead">Servono a dirti cosa caricare per lato e a proporre solo pesi che puoi comporre.</p>
    <div class="card"><div class="fields">${bar('big')}${bar('ez')}</div></div>
    <h2>Quanti dischi hai</h2><div class="list">${SIZES.map((x) => `<label class="check"><b>${fmt(x)} kg</b><select class="f slim" data-plate="${x}">${options([...new Set([0, 2, 4, 6, 8, g.plates[x] || 0])].sort((a, b) => a - b).map((n) => [n, n]), g.plates[x] || 0)}</select></label>`).join('')}</div>
    <h2>Pesi possibili</h2><div class="card"><p><b>Grande</b><br>${kgs('big')}</p><p class="gap"><b>EZ</b><br>${kgs('ez')}</p></div>
    <p class="soft gap">Il bilanciere usato da ogni esercizio si cambia in Esercizi.</p>`;
}

const countBy = () => S.exercises.reduce((n, e) => { if (!e.archived) n[e.muscle] = (n[e.muscle] || 0) + 1; return n; }, {});
const muscles = () => sortMuscles(S.settings.order, countBy());
const orderSelect = () => `<select class="f" data-order aria-label="Ordine dei gruppi">${options(ORDERS, S.settings.order)}</select>`;
function viewExercises() {
  const row = (e) => `<div class="swipe"><i aria-hidden="true">Elimina</i><i aria-hidden="true">Elimina</i><button class="row" data-act="exercise" data-id="${esc(e.id)}"><span><b>${esc(e.name)}</b><small>${[
    UNITS[e.unit].name, e.uni ? 'un lato alla volta' : '', e.monitored ? 'seguito per il fastidio' : ''].filter(Boolean).join(' · ')}</small></span><span class="end">›</span></button></div>`;
  const count = countBy(), less = S.settings.order === 'less', all = muscles();
  const old = S.exercises.filter((e) => e.archived && (!S.exm || e.muscle === S.exm));
  // Con «Meno esercizi» o un gruppo scelto si vedono anche i gruppi vuoti, con il tasto per riempirli
  const group = (m) => {
    const l = S.exercises.filter((e) => e.muscle === m && !e.archived), add = less || S.exm;
    return l.length || S.exm || (less && m !== 'Altro') ? `<h2 class="group"><span>${m} <small>${l.length}</small></span>${add ? `<button data-act="find" data-m="add" data-muscle="${m}" aria-label="Aggiungi esercizi: ${m}">Aggiungi</button>` : ''}</h2>${l.length ? `<div class="list">${l.map(row).join('')}</div>` : ''}` : '';
  };
  return `${back()}<h1>Esercizi</h1><div class="stack gap"><button class="btn main" data-act="find" data-m="add">Aggiungi dal catalogo</button><button class="btn" data-act="exercise">Crea un esercizio tuo</button></div>
    <div class="two"><select class="f" id="exm" aria-label="Muscolo">${options([['', 'Tutti i muscoli'], ...all.map((m) => [m, `${m} (${count[m] || 0})`])], S.exm)}</select>${orderSelect()}</div>
    <p class="soft">Per eliminare un esercizio, scorrilo di lato.</p>
    ${(S.exm ? [S.exm] : all).map(group).join('')}
    ${old.length ? `<h2>Archiviati</h2><div class="list">${old.map(row).join('')}</div>` : ''}`;
}
function exerciseSheet(id) {
  const e = byId(id) || { name: S.pick?.q.trim() || '', muscle: S.pick?.m || MUSCLES[0], unit: 'kg', step: 5, uni: false, monitored: false, note: '', alts: [], archived: false };
  const others = S.exercises.filter((x) => x.id !== id && (!x.archived || e.alts.includes(x.id)));
  const pick = (x) => `<label class="check"><span>${esc(x.name)}</span><input type="checkbox" data-alt="${esc(x.id)}" ${e.alts.includes(x.id) ? 'checked' : ''}></label>`;
  sheet(`<h2>${id ? esc(e.name) : 'Nuovo esercizio'}</h2><div class="fields">
    <label class="wide">Nome<input class="f" id="f-name" maxlength="120" autocomplete="off" value="${esc(e.name)}"></label>
    <label>Muscolo<select class="f" id="f-muscle">${options(MUSCLES.map((m) => [m, m]), e.muscle)}</select></label>
    <label>Scatto minimo (kg)<input class="f" id="f-step" inputmode="decimal" autocomplete="off" value="${fmt(e.step)}"></label>
    <label class="wide">Tipo di carico<select class="f" id="f-unit">${options(Object.entries(UNITS).map(([k, u]) => [k, u.name]), e.unit)}</select></label>
    <label class="wide">Bilanciere, se lo usi<select class="f" id="f-bar">${options([['', 'Nessuno'], ...Object.entries(BARS)], barOf(e))}</select></label></div>
    <label class="check"><span><b>Un lato alla volta</b><small>Registra sinistra e destra separate.</small></span><input type="checkbox" id="f-uni" ${e.uni ? 'checked' : ''}></label>
    <label class="check"><span><b>Segui il fastidio</b><small>Chiede il fastidio a fine esercizio e il giorno dopo.</small></span><input type="checkbox" id="f-mon" ${e.monitored ? 'checked' : ''}></label>
    <div class="fields"><label class="wide">Nota tecnica<textarea class="f" id="f-note" maxlength="1000">${esc(e.note)}</textarea></label>
      <label class="wide">Pausa tra i lati, se ne fai uno alla volta (secondi, 0 per nessuna)<input class="f" id="f-pause" inputmode="numeric" autocomplete="off" placeholder="Come il recupero" value="${e.pause ?? ''}"></label>
      <label class="wide">Video, link<input class="f" id="f-video" type="url" inputmode="url" autocomplete="off" autocapitalize="off" maxlength="500" placeholder="https://" value="${esc(videoOf(e))}"></label></div>
    ${videoTip(e) ? `<p class="soft">Video: ${esc(videoTip(e))}.</p>` : ''}${id ? `<div class="stack">${videoLink(e, 'btn', 'Guarda il video')}</div>` : ''}
    <details><summary>Alternative (${e.alts.length})</summary>${MUSCLES.map((m) => { const l = others.filter((x) => x.muscle === m); return l.length ? `<h3>${m}</h3>${l.map(pick).join('')}` : ''; }).join('')}</details>
    <div class="stack"><button class="btn main" data-act="saveexercise" ${id ? `data-id="${esc(id)}"` : ''}>Salva</button>
    ${id ? `<button class="btn" data-act="archexercise" data-id="${esc(id)}">${e.archived ? 'Ripristina' : 'Archivia'}</button><button class="btn danger" data-act="delexercise" data-id="${esc(id)}">Elimina esercizio</button>` : ''}
    <button class="btn link" data-act="close">Annulla</button></div>`);
}

/* ---------- Ricerca di un esercizio ---------- */

function pickList() {
  const P = S.pick, w = P.mode === 'slot' ? planNow() : null, there = new Set(w?.blocks.flatMap((b) => b.items.map((i) => i.exId)));
  const now = P.mode === 'swap' ? itemAt(current(), P).exId : null;
  const list = allExercises().filter((e) => e.id !== now && (P.mode !== 'add' || !byId(e.id) || e.archived) && (!P.m || e.muscle === P.m) && matches(e, P.q));
  const row = (e) => `<div class="pick"><button data-act="pick" data-ex="${esc(e.id)}"><b>${esc(e.name)}</b><small>${[
    UNITS[e.unit].name, e.uni ? 'un lato alla volta' : '', there.has(e.id) ? 'già in questa scheda' : ''].filter(Boolean).join(' · ')}</small></button>${videoLink(e)}</div>`;
  return muscles().map((m) => { const l = list.filter((e) => e.muscle === m).sort((a, b) => a.name.localeCompare(b.name, 'it')); return l.length ? `<h3>${m}</h3><div class="list">${l.map(row).join('')}</div>` : ''; }).join('')
    || '<p class="empty">Nessun esercizio trovato. Prova con meno parole, oppure crealo tu.</p>';
}
const muscleOptions = () => options([['', 'Tutti i muscoli'], ...muscles().map((m) => [m, m])], S.pick.m);
function pickSheet(p) {
  S.pick = { q: '', m: '', ...p };
  sheet(`<div class="pick-top"><div class="pick-title"><h2>Scegli l'esercizio</h2><button data-act="close">Annulla</button></div>
    <input class="f" id="pq" type="search" placeholder="Cerca per nome" aria-label="Cerca per nome" autocomplete="off" autocorrect="off" enterkeyhint="search">
    <div class="two"><select class="f" id="pm" aria-label="Muscolo">${muscleOptions()}</select>${orderSelect()}</div></div>
    <div id="plist">${pickList()}</div>${p.mode === 'swap' ? '' : '<div class="stack"><button class="btn" data-act="exercise">Crea un esercizio tuo</button></div>'}`);
}

const TYPES = [['upper', 'Upper'], ['lower', 'Lower'], ['altro', 'Altro, fuori dai consigli']];
const planNow = () => S.plan.find((w) => w.id === S.page?.id);
const earlyText = (s) => (s.early ? `prime ${s.early.until} settimane: ${s.early.exId ? byId(s.early.exId).name : `${s.early.sets} serie`}` : '');
function viewPlan() {
  const w = planNow();
  return `${back()}<h1>${esc(w.name)}</h1><p class="lead">Le modifiche valgono dalla prossima seduta. Lo storico non cambia.</p>
    <div class="card"><div class="fields"><label>Nome<input class="f" id="pname" maxlength="60" value="${esc(w.name)}"></label>
      <label>Tipo<select class="f" id="ptype">${options(TYPES, w.type)}</select></label>
      <label class="wide">Riscaldamento (non conta nel volume)<input class="f" id="pwarm" maxlength="300" value="${esc(w.warmup)}"></label></div></div>
    ${w.blocks.map((b, bi) => `<section class="block"><header>${b.items.length > 1 ? 'In coppia · ' : ''}recupero ${restText(b.rest)}</header>
      <div class="rows">${b.items.map((i, ii) => { const e = byId(i.exId); return `<button class="row" data-act="slot" data-b="${bi}" data-i="${ii}"><span><b>${esc(e.name)}</b><small>${target(i, e.uni)}${e.uni && e.pause ? ` · ${restText(e.pause)} tra i lati` : ''}${
        i.kg !== null ? ` · ${fmt(i.kg)} ${UNITS[e.unit].label}` : UNITS[e.unit].load ? '' : ` · ${UNITS[e.unit].label}`}${i.early ? `<br>${esc(earlyText(i))}` : ''}</small></span><span class="end">›</span></button>`; }).join('')}</div>
      <div class="mini"><button data-act="mv" data-b="${bi}" data-n="-1" ${bi ? '' : 'disabled'}>Sposta su</button><button data-act="mv" data-b="${bi}" data-n="1" ${bi < w.blocks.length - 1 ? '' : 'disabled'}>Sposta giù</button>
      ${b.items.length > 1 ? `<button data-act="split" data-b="${bi}">Separa</button>` : `<button data-act="join" data-b="${bi}" ${bi ? '' : 'disabled'}>Unisci sopra</button>`}</div></section>`).join('')}
    <div class="stack card"><button class="btn main" data-act="slot">Aggiungi esercizio</button><button class="btn" data-act="archplan">${w.archived ? 'Ripristina scheda' : 'Archivia scheda'}</button>
      <button class="btn danger" data-act="delplan">Elimina scheda</button></div>`;
}
function slotSheet() {
  const s = S.slot, isNew = s.b === null, { b, i } = s, ex = exOf(s.exId);
  const f = (k, n, v, mode = 'numeric', hint = '') => `<label>${n}<input class="f" id="f-${k}" inputmode="${mode}" autocomplete="off" placeholder="${hint}" value="${esc(v)}"></label>`;
  sheet(`<h2>${isNew ? 'Aggiungi esercizio' : 'Modifica esercizio'}</h2><div class="fields">
    <div class="wide chosen"><span><b>${esc(ex.name)}</b><small>${esc(ex.muscle)} · ${UNITS[ex.unit].name}</small></span>${videoLink(ex)}<button data-act="changeex">Cambia</button></div>
    ${f('sets', 'Serie', s.sets)}${ex.uni ? f('kg', 'Kg iniziali', s.kg, 'decimal') : f('rest', 'Recupero (secondi)', s.rest)}
    ${f('min', 'Ripetizioni minime', s.min)}${f('max', 'Ripetizioni massime', s.max)}
    ${ex.uni ? `${f('pause', 'Pausa tra i lati (s)', ex.pause ?? '', 'numeric', 'Uguale')}${f('rest', 'Recupero a serie finita (s)', s.rest)}` : f('kg', 'Kg iniziali', s.kg, 'decimal')}</div>
    ${ex.uni ? '<p class="soft">Una serie è sinistra più destra. Se lasci vuota la pausa tra i lati, è uguale al recupero. Se la scrivi, vale per questo esercizio in tutte le schede.</p>' : ''}
    ${s.early ? `<label class="check"><span><b>Variante iniziale</b><small>${esc(earlyText(s))}</small></span><input type="checkbox" id="f-early" checked></label>` : ''}
    <p class="soft">I kg iniziali valgono solo finché l'esercizio non ha uno storico.</p>
    <div class="stack"><button class="btn main" data-act="saveslot">Salva</button>
    ${isNew ? '' : `<button class="btn danger" data-act="delslot" data-b="${b}" data-i="${i}">Togli dalla scheda</button>`}
    <button class="btn link" data-act="close">Annulla</button></div>`);
}

function viewBlock() {
  const { sessions, rows } = L.blockSummary(S.sessions, S.exercises, S.block);
  const props = rows.length ? L.proposals(S.plan, S.exercises, S.sessions, S.block, S.settings.painLimit) : [];
  const end = S.block.start && week() > S.block.weeks;
  return `${back()}<h1>Blocco ${S.block.n}</h1><p class="lead">${S.block.start ? `Inizio: ${dateIt(L.dayToMs(S.block.start), { day: 'numeric', month: 'long' })}, ${end ? 'finito' : `settimana ${week()} di ${S.block.weeks}`}. ${plural(sessions, 'seduta', 'sedute')}.` : 'Inizia con la prossima seduta.'}</p>
    <div class="card"><div class="fields"><label class="wide">Durata del blocco<select class="f" id="bweeks">${options([8, 9, 10, 11, 12].map((n) => [n, `${n} settimane`]), S.block.weeks)}</select></label></div></div>
    ${rows.length ? `<h2>Progressi del blocco</h2><div class="list">${rows.map((r) => `<div class="row"><span><b>${esc(r.ex.name)}</b><small>${plural(r.n, 'seduta', 'sedute')}</small></span>
      <span class="end">${entryText(r.first)} → <b class="${r.better ? 'up' : ''}">${entryText(r.last)}</b></span></div>`).join('')}</div>` : ''}
    ${props.length ? `<h2>Sostituzioni proposte</h2><p class="soft">Scegli quali applicare. Senza spunta resta tutto com'è.</p><div class="list">${props.map((p) =>
      `<label class="check"><span><b>${esc(p.to.name)}</b><small>al posto di ${esc(p.from.name)}, ${p.why}</small></span><input type="checkbox" data-prop="${esc(p.from.id)}" data-to="${esc(p.to.id)}"></label>`).join('')}</div>` : ''}
    ${S.block.start ? `<div class="stack card"><button class="btn ${end ? 'main' : ''}" data-act="newblock">Chiudi e inizia il blocco ${S.block.n + 1}</button></div>` : ''}`;
}

const medFrom = () => (S.med ? L.addDays(L.dayKey(), -S.med + 1) : S.sessions.length ? L.dayKey(Math.min(...S.sessions.map((s) => s.startedAt))) : L.dayKey());
const viewMedical = () => `${back()}<h1>Riepilogo per il medico</h1><p class="lead">Solo ciò che hai registrato, senza valutazioni.</p>
  ${seg('medrange', S.med, [[30, '1 mese'], [90, '3 mesi'], [180, '6 mesi'], [0, 'Tutto']])}
  <div class="stack gap"><button class="btn main" data-act="copymed">Copia il testo</button></div><pre class="card" id="medtext">${esc(L.medicalReport(S.sessions, S.exercises, medFrom(), L.dayKey()))}</pre>`;

/* ---------- Backup ---------- */

async function exportBackup() {
  const lastBackup = Date.now(), name = `allenamenti-backup-${L.dayKey()}.json`;
  const text = JSON.stringify(L.makeBackup({ ...S, settings: { ...S.settings, lastBackup } }), null, 1);
  const file = new File([text], name, { type: 'application/json' });
  const done = () => { S.settings.lastBackup = lastBackup; saveKv('settings'); toast('Backup esportato'); render(); };
  if (native) { window.onNativeSave = (ok) => { if (ok) done(); else toast('Backup non salvato.', true); }; native.save(name, text); return; }
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); done(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  done();
}
async function importBackup(file) {
  let d;
  try { d = L.parseBackup(await file.text()); } catch (e) { toast(e.message, true); return; }
  const count = (x) => `${plural(x.sessions.length, 'seduta', 'sedute')} e ${plural(x.body.length, 'giorno', 'giorni')} di misure${x.diary.length ? ` e ${plural(x.diary.length, 'alimento segnato', 'alimenti segnati')} nei pasti` : ''}`;
  const how = await ask('Importa backup', `Il file contiene ${count(d)}. «Aggiungi» inserisce solo ciò che manca e non tocca le schede. «Sostituisci» cancella tutto ciò che c'è ora (${count(S)}) e usa il file.`,
    [['Aggiungi ciò che manca', 'merge', 'main'], ['Sostituisci tutto', 'replace', 'danger']]);
  if (!how) return;
  if (how === 'merge') {
    const miss = (a, b, k) => { const has = new Set(b.map((x) => x[k])); return a.filter((x) => !has.has(x[k])); };
    d.sessions = miss(d.sessions, S.sessions, 'id');
    d.body = miss(d.body, S.body, 'date');
    d.foods = miss(d.foods, S.foods, 'id');
    d.diary = miss(d.diary, S.diary, 'id');
    d.exercises = [...S.exercises, ...miss(d.exercises, S.exercises, 'id')];
  }
  // Una sola seduta può essere in corso
  let open = how === 'merge' && !!live();
  for (const s of d.sessions) if (s.endedAt === null) { if (open) s.endedAt = L.lastTime(s); open = true; }
  if (await save(db.importAll(d, how === 'replace'))) {
    await loadState();
    S.page = null;
    render(true);
    toast('Backup importato');
  }
}

/* ---------- Azioni ---------- */

const pos = (d) => ({ b: +d.b, i: +d.i, s: +d.s, side: d.side || null });
const bool = (v) => (v === 'true' ? true : v === 'false' ? false : v);
const goTo = (page) => { S.page = page; render(true); };

const actions = {
  tab: (d) => { S.tab = d.tab; S.page = null; S.bodyDate = S.foodDate = null; render(true); },
  page: (d) => { if (S.tab === 'home') S.tab = 'altro'; goTo({ k: d.k, id: d.id }); },
  back: () => goTo(null),
  close: () => closeSheet(),
  open: (d) => openSession(d.id),
  tomorrow(d) {
    const q = askNow(), v = bool(d.v);
    S.ask = { ...q, [d.k]: q[d.k] === v ? null : v };
    saveKv('ask');
    render();
  },
  async start(d) {
    const w = S.plan.find((x) => x.id === d.id), a = live();
    if (!w.blocks.length) { toast('Questa scheda è vuota: aggiungi un esercizio in Altro.'); return; }
    if (a) {
      const r = await ask(`${a.name} è ancora aperta`, 'Puoi riprenderla, oppure terminarla e iniziare la nuova.', [['Riprendi', 'go', 'main'], [`Termina e inizia ${w.name}`, 'new']]);
      if (r === 'go') openSession(a.id);
      if (r !== 'new') return;
      if (L.countDone(a)) { a.endedAt = L.lastTime(a); await saveSession(a); } else await removeSession(a);
      setTimer(null);
    } else {
      const today = L.dayKey(), near = [today, L.addDays(today, -1)];
      const clash = S.sessions.find((s) => s.type === w.type && w.type !== 'altro' && L.countDone(s) && near.includes(L.dayKey(s.startedAt)));
      if (clash && !await ask(`Hai fatto ${clash.name} ${ago(clash.startedAt)}`, `${w.name} sarebbe un'altra seduta dello stesso tipo in giorni consecutivi. Decidi tu.`, [[`Inizia ${w.name}`, true, 'main']])) return;
    }
    if (!S.block.start) { S.block.start = L.dayKey(); await saveKv('block'); }
    const s = L.makeSession(w, S.exercises, week());
    S.sessions.push(s);
    await saveSession(s);
    openSession(s.id);
  },
  closesession: () => { S.sid = null; select(null); render(true); },
  warm: () => { const s = current(); s.warmed = !s.warmed; saveSession(s); render(); },
  set(d) {
    const p = pos(d), s = current(), it = itemAt(s, p), was = S.sel;
    if (it.uni) p.side = !L.getEntry(it, p.s, 'L') || L.getEntry(it, p.s, 'R') ? 'L' : 'R';
    if (was && was.b === p.b && was.i === p.i && was.s === p.s) { if (s.endedAt !== null) select(null); else S.closed = false; } else select(p);
    render();
    showSelected();
  },
  side: (d) => { select({ ...S.sel, side: d.side }); renderDock(); },
  type: (d) => { if (S.closed) { S.closed = false; renderDock(); } else $(d.f).focus(); }, // un tocco sulla colonna apre la tastiera
  morekg: () => { S.draft.more = true; drawColumns(); $('kg').focus(); },
  peek: () => { S.peek = true; render(true); showSelected(); },
  focusex(d) {
    const s = current(), p = pos(d), it = itemAt(s, p), k = it.log.findIndex((l) => !L.isFull(it, l));
    p.s = Math.max(0, k);
    if (it.uni) p.side = L.getEntry(it, p.s, 'L') && k >= 0 ? 'R' : 'L';
    select(p);
    render();
    showSelected();
  },
  step(d) {
    const it = itemAt(current(), S.sel), step = d.f === 'kg' ? it.step : 1, v = num(S.draft[d.f]) ?? 0, list = d.f === 'kg' ? kgsOf(it.exId) : null;
    document.activeElement?.blur?.();
    S.draft[d.f] = fmt(list ? (+d.n > 0 ? list.find((k) => k > v) : list.filter((k) => k < v).at(-1)) ?? v : Math.max(0, L.round(v + step * d.n)));
    refreshRamp();
    drawColumns();
  },
  setkg(d) { S.draft.kg = fmt(+d.kg); refreshRamp(); drawColumns(); },
  short() { const s = current(); L.shorten(s); actions.resized(s); toast('Seduta accorciata, solo per oggi'); },
  unshort() { const s = current(); L.lengthen(s); actions.resized(s); },
  resized(s) {
    saveSession(s);
    const p = S.sel; // resta dov'eri, se quella serie c'è ancora
    if (!p || p.s >= itemAt(s, p).log.length || L.getEntry(itemAt(s, p), p.s, p.side)) select(L.nextSet(s));
    render();
  },
  ramp(d) {
    const s = current(), it = itemAt(s, pos(d)), r = L.doRamp(s, it, +d.n, pauseIn(s, it));
    saveSession(s);
    unlockAudio();
    if (r) {
      S.peek = false;
      setTimer(r.wait ? { end: Date.now() + r.wait * 1000, total: r.wait, ...(r.side && { side: true }) } : null);
    }
    render();
  },
  rir: (d) => { S.draft.rir = S.draft.rir === +d.n ? null : +d.n; renderDock(); },
  async saveset() {
    const s = current(), at = S.sel, it = itemAt(s, at), D = S.draft, old = L.getEntry(it, at.s, at.side);
    const kg = num(D.kg), reps = num(D.reps);
    if (D.kg.trim() && (kg === null || kg > 1000)) { toast('Controlla i kg.'); $('kg').focus(); return; }
    if (kg === null && UNITS[it.unit].load) { toast('Inserisci i kg (0 se senza carico).'); $('kg').focus(); return; }
    if (reps === null || !Number.isInteger(reps) || reps > 1000) { toast('Controlla le ripetizioni.'); $('reps').focus(); return; }
    unlockAudio();
    S.peek = false;
    const isLive = s.endedAt === null;
    L.setEntry(it, at.s, at.side, { kg, reps, rir: D.rir, at: old ? old.at : isLive ? Date.now() : null });
    const saved = saveSession(s);
    if (isLive) {
      const next = L.nextSet(s, at), rest = L.restAfter(s, at, next);
      select(next);
      // Con i lati separati il recupero parte quando la serie è finita da entrambe le parti
      // A metà parte la pausa tra i lati
      const full = L.isFull(it, it.log[at.s]), swap = !full && next && next.b === at.b && next.i === at.i && next.s === at.s;
      const wait = full ? next && rest : swap && pauseIn(s, it);
      if (!old) setTimer(wait ? { end: Date.now() + wait * 1000, total: wait, ...(swap && { side: true }) } : null);
    } else select(null);
    render();
    showSelected();
    if (isLive && !old && L.isComplete(it) && it.pain === null && rules().monitored.has(it.exId)) painSheet(at.b, at.i, true);
    if (await saved && old) toast('Serie aggiornata');
  },
  delset() {
    const s = current(), p = S.sel, it = itemAt(s, p), done = L.getEntry(it, p.s, p.side);
    if (!done && p.s < it.sets) { select(null); render(); return; }
    if (done) L.setEntry(it, p.s, p.side, null);
    if (p.s >= it.sets && !it.log[p.s]) it.log.splice(p.s, 1);
    saveSession(s);
    select(s.endedAt === null ? L.nextSet(s) : null);
    render();
  },
  addset(d) {
    const s = current(), it = itemAt(s, pos(d));
    if (it.log.length >= 20) return;
    it.log.push(null);
    it.stopped = false;
    saveSession(s);
    select({ b: +d.b, i: +d.i, s: it.log.length - 1, side: it.uni ? 'L' : null });
    render();
    showSelected();
  },
  apply(d) {
    const s = current(), it = itemAt(s, pos(d));
    it.applied = +d.kg;
    saveSession(s);
    if (S.sel && itemAt(s, S.sel) === it && !L.getEntry(it, S.sel.s, S.sel.side)) select(S.sel);
    render();
  },
  lower(d) {
    const s = current(), it = itemAt(s, pos(d)), range = { min: L.LOWER.min, max: L.LOWER.max };
    Object.assign(it, range);
    Object.assign(slotOf(s, it), range);
    saveSession(s);
    saveKv('plan');
    if (S.sel && itemAt(s, S.sel) === it && !L.getEntry(it, S.sel.s, S.sel.side)) select(S.sel);
    render();
    toast(`Scheda aggiornata: ${range.min}–${range.max}`);
  },
  pain: (d) => painSheet(+d.b, +d.i),
  setpain(d) {
    const s = current();
    itemAt(s, pos(d)).pain = d.n === undefined ? null : +d.n;
    saveSession(s);
    closeSheet(); // un solo tocco
  },
  flag(d) {
    const s = current(), it = itemAt(s, pos(d));
    it[d.f] = !it[d.f];
    saveSession(s);
    painSheet(+d.b, +d.i);
  },
  shownote: (d) => { painSheet(+d.b, +d.i, false, true); $('note').focus(); },
  stop(d) {
    const s = current();
    itemAt(s, pos(d)).stopped = true;
    saveSession(s);
    select(L.nextSet(s, S.sel));
    if (sheetEl.open) closeSheet(); else render();
    toast('Esercizio interrotto per oggi');
  },
  resume(d) {
    const s = current();
    itemAt(s, pos(d)).stopped = false;
    saveSession(s);
    select(L.nextSet(s));
    render();
  },
  after: (d) => afterSheet(d.id),
  setafter(d) {
    const s = S.sessions.find((x) => x.id === S.afterSid), v = bool(d.v);
    s.after[d.k] = s.after[d.k] === v ? null : v;
    saveSession(s);
    afterSheet(s.id);
  },
  swap: (d) => swapSheet(+d.b, +d.i),
  async swapto(d) {
    const s = current(), b = +d.b, i = +d.i, old = itemAt(s, { b, i }), ex = exOf(d.ex);
    const w = S.plan.find((x) => x.id === s.workoutId), slot = w?.blocks.flatMap((x) => x.items).find((x) => x.slotId === old.slotId);
    const how = await ask(ex.name, `Al posto di ${nameOf(old)}. Ogni esercizio mantiene il proprio storico.`,
      [['Solo per oggi', 'today', 'main'], ...(slot ? [['Anche nella scheda', 'plan']] : [])]);
    if (!how) return;
    own(ex.id);
    saveKv('exercises');
    const did = L.setsDone(old), items = s.blocks[b].items;
    const item = L.makeItem(ex, {
      slotId: old.slotId, sets: Math.max(1, old.sets - did), min: old.min, max: old.max, rir: old.rir,
      occ: L.itemsOf(s).filter((x) => x.exId === ex.id).length + 1,
    });
    if (did) { // le serie già fatte restano al vecchio esercizio
      old.log = old.log.filter(Boolean);
      old.stopped = true;
      items.splice(i + 1, 0, item);
    } else items[i] = item;
    saveSession(s);
    if (how === 'plan') {
      Object.assign(slot, { exId: ex.id, kg: null, early: slot.early?.exId ? null : slot.early });
      saveKv('plan');
    }
    select(L.nextSet(s));
    render();
    toast(how === 'plan' ? 'Scheda aggiornata' : 'Sostituito solo per oggi');
  },
  tadd(d) {
    const end = Math.max(Date.now(), S.timer.end + d.n * 1000);
    setTimer({ end, total: Math.max(S.timer.total, (end - Date.now()) / 1000) });
  },
  tstop: () => setTimer(null),
  async finish() {
    const s = current(), n = L.countDone(s), all = L.countAll(s);
    if (!n) {
      if (await ask('Nessuna serie registrata', 'Vuoi eliminare questa seduta vuota?', [['Elimina seduta', true, 'danger']])) { await removeSession(s); setTimer(null); actions.closesession(); }
      return;
    }
    if (L.nextSet(s) && !await ask('Terminare la seduta?', `Hai fatto ${n} serie su ${all}. Potrai aggiungere le altre dallo storico.`, [['Termina seduta', true, 'main']])) return;
    // Se la chiudi molto dopo, vale l'ora dell'ultima serie
    const last = L.lastTime(s);
    s.endedAt = Date.now() - last > 2 * 36e5 ? last : Date.now();
    await saveSession(s);
    setTimer(null);
    const ups = L.itemsOf(s).filter((i) => L.setsDone(i)).map((i) => [i, L.outcome(i, s, rules())]).filter(([, o]) => o);
    const cmp = L.itemsOf(s).filter((i) => L.setsDone(i)).map((i) => { const p = L.previous(S.sessions, i, s)[0]; return [i, p && L.compare(i, p.item)]; }).filter(([, c]) => c);
    const sign = (v) => (v > 0 ? '+' : '−') + Math.abs(v);
    const diff = (c) => (c.to !== c.from ? [c.to > c.from, `${fmt(c.from)} → ${fmt(c.to)} kg`]
      : c.reps ? [c.reps > 0, `${sign(c.reps)} ${Math.abs(c.reps) === 1 ? 'ripetizione' : 'ripetizioni'}`]
        : c.kg ? [c.kg > 0, c.kg > 0 ? 'più kg nelle serie' : 'meno kg nelle serie'] : c.effort > 0 ? [true, 'più margine'] : [false, 'uguale']);
    const rows = cmp.map(([i, c]) => [i, ...diff(c)]), better = rows.filter((r) => r[1]).length;
    const text = (o) => ({
      stop: 'nessun aumento<br>controllo medico consigliato', pain: `nessun aumento<br>fastidio ${o.pain}/10`, worse: 'nessun aumento', nopain: 'nessun aumento<br>fastidio non registrato',
      up: o.kg === null ? 'più difficoltà' : kgText(o.kg), level: `tutte a ${kgText(o.kg)}`, reps: `${kgText(o.kg)}<br>fino a ${o.goal} ripetizioni`,
    }[o.type] + (o.wait ? '<br>se il giorno dopo non è peggio' : ''));
    actions.closesession();
    sheet(`<h2>${esc(s.name)} salvata</h2><p>${n} serie in ${plural(Math.round((s.endedAt - s.startedAt) / 60000), 'minuto', 'minuti')}.</p>
      ${rows.length ? `<h3>Rispetto all'ultima volta: ${better ? `${better} su ${rows.length} ${better === 1 ? 'migliorato' : 'migliorati'}` : 'nessun miglioramento'}</h3><div class="list">${rows.map(([i, up, t]) => `<div class="row"><b>${esc(nameOf(i))}</b><span class="end">${up ? `<b class="up">${t}</b>` : t}</span></div>`).join('')}</div>` : ''}
      ${ups.length ? `<h3>La prossima volta</h3><div class="list">${ups.map(([i, o]) => `<div class="row"><b>${esc(nameOf(i))}</b><span class="end wrap">${text(o)}</span></div>`).join('')}</div>` : ''}
      <div class="stack"><button class="btn main" data-act="close">Fatto</button></div>`);
  },
  async delsession() {
    const s = current();
    if (!await ask('Eliminare la seduta?', `${s.name} del ${dateIt(s.startedAt, { day: 'numeric', month: 'long' })}, ${L.countDone(s)} serie. Non si può annullare.`, [['Elimina seduta', true, 'danger']])) return;
    if (s.endedAt === null) setTimer(null);
    await removeSession(s);
    actions.closesession();
  },
  async savebody() {
    const date = $('bdate').value;
    if (!L.isDay(date) || date > L.dayKey()) { toast('Scegli un giorno valido, non futuro.'); return; }
    const v = readFields('body');
    if (!v) return;
    if (hasMeals(date)) { const was = S.body.find((b) => b.date === date); FROM_MEALS.forEach((f) => { v[f] = was?.[f] ?? null; }); }
    const r = { date, ...v }, old = S.body.some((b) => b.date === date), empty = Object.values(v).every((x) => x === null);
    if (empty && !old) { toast('Scrivi almeno un valore.'); return; }
    if (empty && !await ask('Eliminare questo giorno?', 'Hai svuotato tutti i campi: le misure di quel giorno verranno cancellate.', [['Elimina giorno', true, 'danger']])) return;
    S.body = S.body.filter((b) => b.date !== date);
    if (!empty) S.body.push(r);
    const ok = await save(empty ? db.del('body', date) : db.put('body', r));
    S.bodyDate = date === L.dayKey() ? null : date;
    render();
    if (ok) toast(empty ? 'Giorno eliminato' : 'Giorno salvato');
  },
  foodday(d) {
    const x = L.addDays(foodDay(), +d.n), today = L.dayKey();
    S.foodDate = x >= today ? null : x;
    render(true);
  },
  addfood: (d) => foodSheet(+d.m),
  scan: (d) => scanSheet(d.m === undefined ? F.mealAt(new Date().getHours() + new Date().getMinutes() / 60) : +d.m),
  torch() { const b = $('torch'), on = b.getAttribute('aria-pressed') !== 'true'; S.torch?.(on); b.setAttribute('aria-pressed', on); },
  sendcode() {
    const c = F.cleanCode($('code').value);
    if (!validEan(c)) { toast('Codice non valido: controlla le cifre.'); return; }
    lookup(c);
  },
  async online() {
    const q = S.foodq.trim(), me = { q, wait: true };
    if (q.length < 2) return;
    S.online = me;
    document.activeElement?.blur?.();
    $('flist').innerHTML = foodList();
    const ask = async (text) => ((await fromNet(`https://search.openfoodfacts.org/search?${new URLSearchParams({ q: text, langs: 'it', page_size: 30, fields: F.OFF_FIELDS })}`))?.hits || []);
    const words = q.replace(/[^\p{L}\p{N}\s%]/gu, ' ').trim();
    try {
      let hits = await ask(`${words} countries:"en:italy"`);
      if (!hits.length) hits = await ask(words);
      const seen = new Set();
      me.list = hits.map(F.fromOff).filter((f) => f.code && f.name && !seen.has(f.id) && seen.add(f.id)).sort((a, b) => (a.n.kcal === null) - (b.n.kcal === null));
    } catch (e) { console.warn('Ricerca', e?.name); me.error = netError(); }
    me.wait = false;
    if (S.online === me && $('flist')) $('flist').innerHTML = foodList();
  },
  foodpick(d) {
    const f = findFood(d.id);
    if (f.n.kcal === null) foodForm({ food: f, note: 'Nel database mancano le calorie. Copia i valori dall\'etichetta.' }); else openFood(f);
  },
  newfood: () => foodForm({ food: { name: S.foodq.trim() } }),
  fixfood() {
    const e = S.eat;
    e.qty = $('eq').value;
    e.meal = +$('emeal').value;
    foodForm({ food: { ...(S.foods.find((f) => f.id === e.food.id) || {}), ...e.food }, back: e });
  },
  async savefood() {
    const { food, from } = S.form, name = $('n-name').value.trim(), per = $('n-per').value, code = F.cleanCode($('n-code').value), n = {};
    if (!name) { toast('Scrivi il nome.'); $('n-name').focus(); return; }
    if (code && !validEan(code)) { toast('Codice a barre non valido: controlla le cifre o lascialo vuoto.'); return; }
    for (const [k, label, u] of F.NUTRIENTS) {
      const el = document.querySelector(`[data-nut="${k}"]`), v = num(el.value), top = F.limit(k, per);
      if ((el.value.trim() && (v === null || v > top)) || (k === 'kcal' && v === null)) { toast(`${label}: scrivi un numero tra 0 e ${top} ${u}.`); el.focus(); return; }
      n[k] = v;
    }
    const portion = num($('n-portion').value);
    if ($('n-portion').value.trim() && !(portion > 0 && portion <= 5000)) { toast('Controlla la porzione.'); return; }
    const twin = code && S.foods.find((f) => f.id !== food.id && F.sameCode(f.code, code));
    if (twin && !F.byWeight(code)) { toast(`Questo codice è già di ${twin.name}.`); return; }
    const old = S.foods.find((f) => f.id === food.id);
    const f = { id: food.id || L.uid(), name, brand: $('n-brand').value.trim(), code, per, portion, n, src: 'mine', used: Date.now(), count: old?.count || 0, last: old?.per === per ? old.last : null };
    S.foods = [...S.foods.filter((x) => x.id !== f.id), f];
    if (!await save(db.put('foods', f))) return;
    if (from) eatSheet({ ...from, food: f, qty: from.food.per === per ? from.qty : fmt(per === 'pz' ? 1 : 100) }); else openFood(f);
  },
  async delfood() {
    const { food } = S.form;
    if (!await ask(`Eliminare ${food.name}?`, 'Lo tolgo dai tuoi alimenti. I pasti già segnati restano.', [['Elimina alimento', true, 'danger']])) return;
    S.foods = S.foods.filter((f) => f.id !== food.id);
    if (await save(db.del('foods', food.id))) toast('Alimento eliminato');
    render();
  },
  eatqty(d) { S.eat.qty = $('eq').value = fmt(+d.q); drawEat(); },
  eatstep(d) {
    const s = S.eat.food.per === 'pz' ? 0.5 : 10, v = num(S.eat.qty) || 0;
    S.eat.qty = $('eq').value = fmt(Math.max(0, +d.n > 0 ? (Math.floor(v / s + 1e-9) + 1) * s : (Math.ceil(v / s - 1e-9) - 1) * s));
    drawEat();
  },
  async eat() {
    const { food, entry } = S.eat, qty = num($('eq').value), meal = +$('emeal').value, date = entry?.date || foodDay(), now = Date.now();
    if (!(qty > 0 && qty <= 10000)) { toast('Controlla la quantità.'); $('eq').focus(); return; }
    const x = { id: entry?.id || L.uid(), date, meal, foodId: food.id, name: food.name, brand: food.brand || '', per: food.per, qty, n: { ...food.n }, at: entry?.at || now };
    // L'alimento resta fra i tuoi, così la prossima volta c'è anche senza rete
    const old = S.foods.find((f) => f.id === food.id), put = { diary: [x] };
    if (old || !entry) {
      const f = { id: food.id, name: food.name, brand: food.brand || '', code: food.code || '', per: food.per, portion: food.portion ?? null, n: { ...food.n }, src: food.src || 'mine', ...old, used: now, count: (old?.count || 0) + (entry ? 0 : 1), last: qty };
      S.foods = [...S.foods.filter((y) => y.id !== f.id), f];
      put.foods = [f];
    }
    S.diary = [...S.diary.filter((y) => y.id !== x.id), x];
    const ok = await save(db.putAll(put));
    closeSheet();
    render();
    if (ok) toast(entry ? 'Pasto aggiornato' : `Aggiunto a ${F.MEALS[meal]}`);
  },
  eatedit(d) {
    const x = S.diary.find((y) => y.id === d.id), f = S.foods.find((y) => y.id === x.foodId);
    eatSheet({ food: { id: x.foodId, name: x.name, brand: x.brand, per: x.per, n: x.n, code: f?.code || '', portion: f?.portion ?? null, src: f?.src || 'mine', count: 1 }, qty: fmt(x.qty), meal: x.meal, entry: x });
  },
  async eatdel() {
    const { entry } = S.eat;
    S.diary = S.diary.filter((x) => x.id !== entry.id);
    const ok = await save(db.del('diary', entry.id));
    closeSheet();
    render();
    if (ok) toast('Tolto dal pasto');
  },
  async again(d) {
    const date = foodDay(), now = Date.now(), l = entriesOf(L.addDays(date, -1), +d.m).map((x, i) => ({ ...structuredClone(x), id: L.uid(), date, at: now + i }));
    S.diary.push(...l);
    render();
    if (await save(db.putAll({ diary: l }))) toast(`Aggiunto a ${F.MEALS[+d.m]}`);
  },
  async savegoals() {
    const v = readFields('goal');
    if (!v) return;
    S.settings.goals = v;
    if (await saveKv('settings')) toast('Obiettivi salvati');
    goTo(null);
  },
  bodyday: (d) => { S.bodyDate = d.date; render(true); },
  pmetric: (d) => { S.prog.metric = d.v; render(); },
  prange: (d) => { S.prog.range = +d.v; render(); },
  medrange: (d) => { S.med = +d.v; render(); },
  async copymed() {
    const text = $('medtext').textContent;
    if (native) { native.copy(text); toast('Testo copiato'); return; }
    try { await navigator.clipboard.writeText(text); toast('Testo copiato'); } catch {
      getSelection().selectAllChildren($('medtext')); // copia a mano dal testo selezionato
      toast('Testo selezionato: tocca Copia');
    }
  },
  theme: (d) => { S.settings.theme = d.v; saveKv('settings'); render(); themeColor(); },
  testsound: () => {
    if (!S.settings.sound) { toast('Attiva prima il suono.'); return; }
    unlockAudio(); beep(); toast('Hai sentito tre toni?');
  },
  export: exportBackup,
  import: () => $('file').click(),
  async wipe() {
    if (!await ask('Cancellare tutti i dati?', `Verranno eliminati ${plural(S.sessions.length, 'seduta', 'sedute')}, misure, pasti, alimenti, schede modificate e impostazioni. Non si può annullare: esporta prima un backup.`, [['Cancella tutto', true, 'danger']])) return;
    if (await save(db.clearAll())) { await loadState(); render(true); toast('Dati cancellati'); }
  },
  update: () => { S.reloading = true; S.update.postMessage('attiva'); },

  exercise: (d) => exerciseSheet(d.id),
  async saveexercise(d) {
    const name = $('f-name').value.trim(), step = num($('f-step').value), { pick, slot } = S;
    if (!name) { toast('Scrivi il nome.'); return; }
    if (S.exercises.some((e) => e.id !== d.id && same(e.name, name))) { toast('Esiste già un esercizio con questo nome.'); return; }
    if (!(step >= 0.1 && step <= 100)) { toast('Controlla lo scatto minimo.'); return; }
    const video = $('f-video').value.trim();
    const typed = $('f-pause').value.trim(), pause = num(typed);
    if (typed && (!Number.isInteger(pause) || pause > 600)) { toast('Controlla la pausa tra i lati.'); return; }
    if (video && !isVideoUrl(video)) { toast('Il link del video deve iniziare con https://'); return; }
    const e = {
      id: d.id || L.uid(), name, step, muscle: $('f-muscle').value, unit: $('f-unit').value, uni: $('f-uni').checked, monitored: $('f-mon').checked, note: $('f-note').value.trim(),
      alts: [...document.querySelectorAll('[data-alt]:checked')].map((x) => x.dataset.alt), archived: byId(d.id)?.archived || false,
    };
    if (video !== defaultVideo(e.id)) e.video = video;
    if (typed) e.pause = pause;
    if (e.unit === 'kg' && $('f-bar').value !== defaultBar(e.id)) e.bar = $('f-bar').value;
    if (d.id) S.exercises[S.exercises.findIndex((x) => x.id === d.id)] = e; else S.exercises.push(e);
    closeSheet();
    if (await saveKv('exercises')) toast('Esercizio salvato');
    render();
    if (pick?.mode === 'slot') { S.pick = pick; S.slot = slot; actions.pick({ ex: e.id }); } // creato mentre lo cercavi
  },
  find: (d) => pickSheet({ mode: d.m, b: +d.b, i: +d.i, m: d.muscle || '' }),
  async pick(d) {
    const P = S.pick;
    if (P.mode === 'swap') { actions.swapto({ b: P.b, i: P.i, ex: d.ex }); return; }
    if (P.mode === 'slot') {
      const s = S.slot;
      if (s.exId && s.exId !== d.ex) { s.kg = ''; s.early = null; } // valevano per l'altro esercizio
      s.exId = d.ex;
      S.pick = null;
      slotSheet();
      return;
    }
    own(d.ex);
    closeSheet();
    if (await saveKv('exercises')) toast('Aggiunto ai tuoi esercizi');
    render();
  },
  async delexercise(d) {
    const e = byId(d.id), plans = usedIn(e.id), done = S.sessions.filter((s) => L.itemsOf(s).some((i) => i.exId === e.id && L.setsDone(i))).length;
    const text = [
      plans.length ? `Verrà tolto anche da: ${plans.map((w) => w.name).join(', ')}.` : '',
      done ? `Le ${done === 1 ? 'serie della seduta' : `serie delle ${done} sedute`} già registrate restano nello storico.` : '',
      done && e.monitored ? 'Nel riepilogo per il medico resteranno solo le volte in cui hai segnato qualcosa.' : '',
      POOL.some((p) => p.id === e.id) ? 'Potrai riprenderlo dal catalogo.' : 'È un esercizio tuo: non si può annullare.',
    ].filter(Boolean).join(' ');
    if (!await ask(`Eliminare ${e.name}?`, text, [['Elimina esercizio', true, 'danger']])) return;
    S.exercises = S.exercises.filter((x) => x.id !== e.id);
    S.exercises.forEach((x) => { x.alts = x.alts.filter((a) => a !== e.id); });
    S.plan.forEach((w) => {
      w.blocks.forEach((b) => {
        b.items = b.items.filter((i) => i.exId !== e.id);
        b.items.forEach((i) => { if (i.early?.exId === e.id) i.early = null; });
      });
      w.blocks = w.blocks.filter((b) => b.items.length);
    });
    if (await saveKv('plan', 'exercises')) toast('Esercizio eliminato');
    render();
  },
  archexercise(d) {
    const e = byId(d.id), used = activePlan().find((w) => w.blocks.some((b) => b.items.some((i) => i.exId === e.id || i.early?.exId === e.id)));
    if (!e.archived && used) { toast(`È nella scheda ${used.name}: toglilo prima da lì.`); return; }
    e.archived = !e.archived;
    saveKv('exercises');
    closeSheet();
    render();
  },

  addplan: () => {
    const w = { id: L.uid(), name: 'Nuova scheda', type: 'upper', warmup: '', archived: false, blocks: [] };
    S.plan.push(w);
    saveKv('plan');
    goTo({ k: 'plan', id: w.id });
  },
  archplan: () => { const w = planNow(); w.archived = !w.archived; saveKv('plan'); toast(w.archived ? 'Scheda archiviata' : 'Scheda ripristinata'); goTo(null); },
  async delplan() {
    const w = planNow(), done = S.sessions.filter((s) => s.workoutId === w.id).length;
    if (!await ask(`Eliminare ${w.name}?`, `${done ? `${done === 1 ? 'La seduta già fatta resta' : `Le ${done} sedute già fatte restano`} nello storico. ` : ''}La scheda non si può recuperare. Gli esercizi restano nel tuo archivio.`, [['Elimina scheda', true, 'danger']])) return;
    S.plan = S.plan.filter((x) => x !== w);
    if (await saveKv('plan')) toast('Scheda eliminata');
    goTo(null);
  },
  mv: (d) => { const b = planNow().blocks, i = +d.b; b.splice(i + +d.n, 0, b.splice(i, 1)[0]); saveKv('plan'); render(); },
  join: (d) => { const b = planNow().blocks, i = +d.b; b[i - 1].items.push(...b[i].items); b[i - 1].rest = 60; b.splice(i, 1); saveKv('plan'); render(); },
  split: (d) => { const b = planNow().blocks, i = +d.b; b.splice(i, 1, ...b[i].items.map((it) => ({ rest: 90, items: [it] }))); saveKv('plan'); render(); },
  slot(d) {
    if (d.b === undefined) { S.slot = { b: null, i: null, exId: '', sets: 3, min: 8, max: 12, kg: '', rest: 90, early: null }; pickSheet({ mode: 'slot' }); return; }
    const b = planNow().blocks[d.b], s = b.items[d.i];
    S.slot = { ...s, b: +d.b, i: +d.i, kg: fmt(s.kg), rest: b.rest };
    slotSheet();
  },
  changeex() {
    for (const k of ['sets', 'min', 'max', 'rest', 'kg']) S.slot[k] = $(`f-${k}`).value.trim(); // tiene ciò che hai scritto
    if ($('f-early') && !$('f-early').checked) S.slot.early = null;
    pickSheet({ mode: 'slot' });
  },
  async addabs() {
    for (const x of absProposal(S.plan, S.exercises)) {
      own(x.exId);
      S.plan.find((w) => w.id === x.id).blocks.push({ rest: x.rest, items: [{ slotId: L.uid(), exId: x.exId, sets: x.sets, min: x.min, max: x.max, kg: null, early: null }] });
    }
    if (await saveKv('plan', 'exercises')) toast('Addominali aggiunti alle schede');
    render();
  },
  async cutrests() {
    for (const x of restProposal(S.plan, S.exercises)) S.plan.find((w) => w.id === x.id).blocks[x.b].rest = 60;
    S.settings.rests = false;
    if (await saveKv('plan', 'settings')) toast('Recuperi accorciati nelle schede');
    render();
  },
  norests() { S.settings.rests = false; saveKv('settings'); render(); },
  async addmore() {
    addSets(S.plan);
    S.settings.more = false;
    if (await saveKv('plan', 'settings')) toast('Serie aggiunte, dalla prossima seduta');
    render();
  },
  nomore() { S.settings.more = false; saveKv('settings'); render(); },
  noabs() { S.settings.abs = false; saveKv('settings'); render(); },
  delslot(d) {
    const b = planNow().blocks;
    b[d.b].items.splice(+d.i, 1);
    if (!b[d.b].items.length) b.splice(+d.b, 1);
    saveKv('plan');
    closeSheet();
    render();
  },
  async saveslot() {
    const g = (k) => $(`f-${k}`).value.trim(), int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
    const sets = num(g('sets')), min = num(g('min')), max = num(g('max')), rest = num(g('rest')), kg = num(g('kg')), pause = $('f-pause') ? num(g('pause')) : null;
    const bad = !int(sets, 1, 20) ? 'Serie: da 1 a 20.' : !int(min, 1, 200) || !int(max, 1, 200) || min > max ? 'Controlla le ripetizioni.'
      : !int(rest, 0, 3600) ? 'Recupero: da 0 a 3600 secondi.' : $('f-pause') && g('pause') && !int(pause, 0, 600) ? 'Pausa tra i lati: da 0 a 600 secondi.' : g('kg') && (kg === null || kg > 1000) ? 'Controlla i kg iniziali.' : '';
    if (bad) { toast(bad); return; }
    const { b, i, exId, early } = S.slot, blocks = planNow().blocks, old = b === null ? null : blocks[b].items[i];
    const slot = { slotId: old?.slotId || L.uid(), exId, sets, min, max, kg, early: $('f-early')?.checked ? early : null };
    if (old) { blocks[b].items[i] = slot; blocks[b].rest = rest; } else blocks.push({ rest, items: [slot] });
    own(exId);
    if ($('f-pause')) { const e = byId(exId); if (pause === null) delete e.pause; else e.pause = pause; }
    closeSheet();
    if (await saveKv('plan', 'exercises')) toast('Scheda salvata');
    render();
  },
  async newblock() {
    const picks = [...document.querySelectorAll('[data-prop]:checked')].map((x) => [x.dataset.prop, x.dataset.to]);
    if (!await ask(`Iniziare il blocco ${S.block.n + 1}?`, `${picks.length ? `Applico ${plural(picks.length, 'sostituzione', 'sostituzioni')} alla scheda.` : 'La scheda resta uguale.'} Le prime 2 settimane avranno di nuovo margine 3. Lo storico resta.`, [['Inizia il nuovo blocco', true, 'main']])) return;
    const map = new Map(picks);
    activePlan().forEach((w) => w.blocks.forEach((b) => b.items.forEach((i) => {
      i.early = null; // le varianti iniziali servono solo al primo blocco
      if (map.has(i.exId)) { i.exId = map.get(i.exId); i.kg = null; }
    })));
    S.block = { n: S.block.n + 1, start: null, weeks: S.block.weeks };
    await saveKv('plan', 'block');
    S.tab = 'home';
    goTo(null);
  },
};

function readFields(kind) {
  const r = {};
  for (const [f, n, u, lo, hi] of L.BODY_FIELDS) {
    const el = document.querySelector(`[data-${kind}="${f}"]`), v = num(el.value);
    if (el.value.trim() && (v === null || v < lo || v > hi)) { toast(`${n}: scrivi un numero tra ${lo} e ${hi} ${u}.`); el.focus(); return null; }
    r[f] = v;
  }
  return r;
}
async function removeSession(s) {
  S.sessions = S.sessions.filter((x) => x !== s);
  await save(db.del('sessions', s.id));
}

document.addEventListener('input', (e) => { if (e.target.id === 'kg' || e.target.id === 'reps') queueMicrotask(() => { refreshRamp(); drawColumns(); }); });
document.addEventListener('click', (e) => {
  if (e.target.closest('a[data-video]') && !native && !navigator.onLine) { e.preventDefault(); toast('Per il video serve la rete.'); return; }
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act](el.dataset);
});

// Toccando fuori, il pannello di inserimento si chiude; una serie o i quadranti lo riaprono.
// Il gestore sta su #view e non su document: su iPhone il tocco su un testo non arriva fino a document.
let typing = false;
document.addEventListener('pointerdown', () => { typing = document.activeElement?.closest?.('#gauges input') != null; }, true);
$('view').addEventListener('click', (e) => {
  const s = current();
  if (S.dragged) { S.dragged = false; e.stopPropagation(); return; }
  if (!s || !S.sel || e.target.closest('button, a, input, select, textarea, label, summary, .col')) return;
  if (typing) { document.activeElement?.blur?.(); return; } // il primo tocco chiude solo la tastiera
  if (s.endedAt !== null) { select(null); render(); return; }
  if (S.closed && !e.target.closest('#gauges')) return;
  S.closed = !S.closed;
  renderDock();
});

// Scorrere un esercizio di lato, da una parte o dall'altra, chiede se eliminarlo
let sw = null;
$('view').addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.swipe > button');
  if (row && e.isPrimary && !e.button) sw = { row, x: e.clientX, y: e.clientY, dx: 0, on: false };
});
$('view').addEventListener('pointermove', (e) => {
  if (!sw || !e.isPrimary) return;
  const dx = e.clientX - sw.x;
  if (!sw.on) {
    if (Math.abs(e.clientY - sw.y) > 10) { sw = null; return; } // sta scorrendo la pagina
    if (Math.abs(dx) < 10) return;
    sw.on = true;
    sw.row.classList.add('slide');
    sw.row.setPointerCapture(e.pointerId);
  }
  sw.dx = dx;
  sw.row.style.transform = `translateX(${dx}px)`;
  sw.row.parentElement.classList.toggle('go', Math.abs(dx) > sw.row.offsetWidth * 0.35);
});
const endSwipe = (e) => {
  if (!sw) return;
  const { row, dx, on } = sw;
  sw = null;
  if (!on) return;
  S.dragged = true; // il clic che segue non deve aprire l'esercizio
  setTimeout(() => { S.dragged = false; }, 60);
  row.classList.remove('slide');
  row.style.transform = '';
  row.parentElement.classList.remove('go');
  if (e.type === 'pointerup' && Math.abs(dx) > row.offsetWidth * 0.35) setTimeout(() => actions.delexercise({ id: row.dataset.id }), 80);
};
$('view').addEventListener('pointerup', endSwipe);
$('view').addEventListener('pointercancel', endSwipe);

let noteT;
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'kg' || t.id === 'reps') S.draft[t.id] = t.value;
  if (t.dataset.goal) $('goalsum').textContent = goalSum(Object.fromEntries(F.MACROS.map(([f]) => [f, num(document.querySelector(`[data-goal="${f}"]`).value)])));
  if (t.id === 'fq') { S.foodq = t.value; $('flist').innerHTML = foodList(); }
  if (t.id === 'eq') { S.eat.qty = t.value; drawEat(); }
  if (t.id === 'pq') { S.pick.q = t.value; $('plist').innerHTML = pickList(); }
  if (t.id === 'note') {
    const s = current();
    itemAt(s, pos(t.dataset)).note = t.value;
    clearTimeout(noteT);
    noteT = setTimeout(() => saveSession(s), 300);
  }
});
document.addEventListener('focusin', (e) => { if (['kg', 'reps', 'eq'].includes(e.target.id)) e.target.select(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('input')) return;
  e.target.blur();
  if (e.target.id === 'fq') actions.online(); else if (e.target.id === 'code') actions.sendcode();
});

document.addEventListener('change', (e) => {
  // Scatto di partenza secondo l'attrezzo, se non l'hai già cambiato
  if (e.target.id === 'f-unit' && [1.5, 5].includes(num($('f-step').value))) $('f-step').value = ['mano', 'uno'].includes(e.target.value) ? '1,5' : '5';
  const t = e.target;
  if (t.dataset.set) {
    S.settings[t.dataset.set] = t.checked;
    saveKv('settings');
    if (t.checked && t.dataset.set !== 'wake') unlockAudio();
    if (t.dataset.set === 'loud' && navigator.audioSession) navigator.audioSession.type = t.checked ? 'playback' : 'transient';
    syncWake();
  } else if (t.dataset.bar) {
    const v = num(t.value);
    if (v === null || v > 100) toast('Controlla il peso del bilanciere.'); else { S.settings.gear[t.dataset.bar] = v; saveKv('settings'); }
    render();
  } else if (t.dataset.plate) {
    const p = S.settings.gear.plates;
    if (+t.value) p[t.dataset.plate] = +t.value; else delete p[t.dataset.plate];
    saveKv('settings');
    render();
  } else if (t.id === 'exm') { S.exm = t.value; render();
  } else if ('order' in t.dataset) {
    S.settings.order = t.value;
    saveKv('settings');
    if (S.pick) { $('pm').innerHTML = muscleOptions(); $('plist').innerHTML = pickList(); }
    if (S.page) render();
  } else if (t.id === 'pm') { S.pick.m = t.value; $('plist').innerHTML = pickList();
  } else if (t.id === 'psel') { S.prog.sel = t.value; render();
  } else if (t.id === 'limit') { S.settings.painLimit = +t.value; saveKv('settings');
  } else if (t.id === 'bweeks') { S.block.weeks = +t.value; saveKv('block'); render();
  } else if (t.id === 'bdate') {
    if (L.isDay(t.value)) { S.bodyDate = t.value; render(); }
  } else if (t.id === 'pname' || t.id === 'pwarm' || t.id === 'ptype') {
    const k = { pname: 'name', pwarm: 'warmup', ptype: 'type' }[t.id], v = t.value.trim();
    if (v || k === 'warmup') { planNow()[k] = v; saveKv('plan'); }
    render();
  } else if (t.id === 'sdate') {
    const s = current();
    if (!L.isDay(t.value) || t.value > L.dayKey()) { toast('Scegli un giorno valido, non futuro.'); render(); return; }
    const o = new Date(s.startedAt), [y, m, d] = t.value.split('-').map(Number);
    const start = new Date(y, m - 1, d, o.getHours(), o.getMinutes(), o.getSeconds()).getTime(), delta = start - s.startedAt;
    s.startedAt = start;
    s.endedAt += delta;
    L.itemsOf(s).forEach((i) => L.entries(i).forEach((l) => { if (l.at) l.at += delta; }));
    saveSession(s).then((ok) => ok && toast('Data aggiornata'));
    render();
  } else if (t.id === 'shot' && t.files[0]) {
    const f = t.files[0];
    t.value = '';
    stopCamera();
    scanPhoto(f).catch(() => null).then((c) => { if (c) lookup(c); else { scanSheet(S.meal); toast('Codice non letto. Avvicinati, con più luce, o scrivilo.'); } });
  } else if (t.id === 'file' && t.files[0]) { importBackup(t.files[0]); t.value = ''; }
});

let resizeT;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if ($('chart')) drawChart(); }, 150); });

/* ---------- Service worker e avvio ---------- */

function themeColor() {
  const c = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m, i) => { m.content = S.settings.theme === 'auto' ? ['#e8f0ee', '#07191c'][i] : c; });
  native?.bars(c);
}
// Tasto Indietro di Android: true se ha chiuso qualcosa
window.onNativeBack = () => {
  if (sheetEl.open) closeSheet();
  else if (current()) actions.closesession();
  else if (S.page) goTo(null);
  else if (S.tab !== 'home') { S.tab = 'home'; render(true); } else return false;
  return true;
};
const quiet = () => !current() && !S.page && !sheetEl.open; // si può ridisegnare senza disturbare

function checkOffline() {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return;
  const ch = new MessageChannel();
  ch.port1.onmessage = (e) => { S.offline = e.data; if (S.tab === 'altro' && quiet()) render(); };
  sw.postMessage('stato', [ch.port2]);
}
async function startWorker() {
  if (native) { S.offline = { ready: true, version: native.version() }; return; } // i file sono già dentro l'app
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (S.reloading) location.reload(); else checkOffline(); });
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    S.reg = reg;
    const ready = (w) => { S.update = w; if (quiet() && ['home', 'altro'].includes(S.tab)) render(); };
    if (reg.waiting && navigator.serviceWorker.controller) ready(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); });
    });
    checkOffline();
  } catch (e) { console.warn('Service worker non registrato', e); }
}

async function loadState() {
  const d = await db.load();
  Object.assign(S, {
    settings: { ...structuredClone(L.DEFAULT_SETTINGS), ...d.settings }, sessions: d.sessions, body: d.body, foods: d.foods, diary: d.diary, timer: d.timer || null, ask: d.ask || null,
    block: d.block || { ...L.DEFAULT_BLOCK }, sid: null, sel: null,
  });
  // La grafica nasce scura: una volta sola, poi vale quello che scegli in Aspetto
  if (d.settings && !d.settings.look) { S.settings.theme = 'dark'; await db.setKv({ settings: S.settings }); }
  if (d.plan && (d.settings?.look || 0) < 2) { // scatti nuovi, una volta sola
    d.exercises = d.exercises.map((e) => ({ ...e, step: newStep(e.id, e.step) }));
    for (const s of S.sessions.filter((x) => x.endedAt === null)) {
      L.itemsOf(s).forEach((i) => { i.step = newStep(i.exId, i.step); });
      await db.put('sessions', s);
    }
    S.settings.look = 2;
    await db.setKv({ exercises: d.exercises, settings: S.settings });
  }
  if (d.plan) { S.plan = d.plan; S.exercises = d.exercises; } else { // primo avvio
    S.plan = defaultPlan();
    S.exercises = defaultExercises();
    await db.setKv({ plan: S.plan, exercises: S.exercises, settings: S.settings, block: S.block });
  }
  runTimer();
}

try {
  await loadState();
  const a = live();
  if (a) openSession(a.id); else render(true);
  themeColor();
  maybeAskAfter();
} catch (e) {
  console.error(e);
  $('view').innerHTML = '<h1>Archivio non disponibile</h1><p class="lead">Chiudi e riapri l\'app. Se usi la navigazione privata, aprila in una finestra normale. I dati non sono stati toccati.</p>';
}
startWorker();
