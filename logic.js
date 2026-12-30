// Logica pura: nessun accesso a pagina o archivio, così si può provare da sola.
import { MUSCLES, ORDERS, UNITS, BARS, SIZES, defaultExercises, defaultPlan, isVideoUrl } from './plan.js';
import { FIELDS, MEALS, limit } from './food.js';

export const SCHEMA = 3;
export const APP_ID = 'allenamenti-pwa';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Numeri e date ---------- */

// Accetta "82,4" e "82.4". Vuoto o non valido -> null
export function num(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}
export const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const fmt = (n, d = 2) =>
  n === null || n === undefined ? '' : String(round(n, d)).replace('.', ',');
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

const p2 = (n) => String(n).padStart(2, '0');
export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const dayToMs = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime(); // mezzogiorno: immune all'ora legale
};
export const isDay = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayKey(dayToMs(s)) === s;
export const addDays = (key, n) => {
  const d = new Date(dayToMs(key));
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
};
export const daysBetween = (a, b) => Math.round((dayToMs(b) - dayToMs(a)) / 864e5);
export const weekStart = (key) => addDays(key, -((new Date(dayToMs(key)).getDay() + 6) % 7)); // lunedì
const dIt = (key) => key.split('-').reverse().join('/');

export const DEFAULT_SETTINGS = {
  theme: 'dark', look: 2, sound: true, loud: false, wake: true, lastBackup: null, painLimit: 2, abs: true, rests: true, order: 'size', // abs, rests: può proporre addominali e recuperi più corti; order: gruppi muscolari
  gear: { big: 15, ez: 6.5, plates: { 20: 2, 15: 2, 10: 2, 5: 2 } }, // peso dei bilancieri e quanti dischi per misura
  goals: { kgBody: null, waist: null, kcal: null, protein: null, carbs: null, fat: null },
};
export const DEFAULT_BLOCK = { n: 1, start: null, weeks: 10 };
export const EARLY_WEEKS = 2;

/* ---------- Serie ----------
   Esercizio normale: log[s] = { kg, reps, rir, at } | null
   Un braccio o gamba: log[s] = { L: serie | null, R: serie | null } | null */

export const itemsOf = (session) => session.blocks.flatMap((b) => b.items);
export const getEntry = (item, s, side) => {
  const l = item.log[s];
  return !l ? null : item.uni ? l[side || 'L'] : l;
};
export function setEntry(item, s, side, v) {
  if (!item.uni) { item.log[s] = v; return; }
  const l = { ...(item.log[s] || { L: null, R: null }), [side]: v };
  item.log[s] = l.L || l.R ? l : null;
}
const parts = (item, l) => (!l ? [] : item.uni ? [l.L, l.R].filter(Boolean) : [l]);
export const isFull = (item, l) => parts(item, l).length === (item.uni ? 2 : 1);
export const entries = (item) => item.log.flatMap((l) => parts(item, l));
// Una serie per lato conta una volta sola
export const setsDone = (item) => item.log.filter((l) => parts(item, l).length).length;
export const isComplete = (item) => item.log.length > 0 && item.log.every((l) => isFull(item, l));
export const countDone = (s) => itemsOf(s).reduce((n, i) => n + setsDone(i), 0);
export const countAll = (s) => itemsOf(s).reduce((n, i) => n + i.log.length, 0);
export const lastTime = (s) => Math.max(s.startedAt, ...itemsOf(s).flatMap((i) => entries(i).map((e) => e.at || 0)));

/* ---------- Blocchi e settimane ---------- */

export const blockWeek = (block, day = dayKey()) =>
  (block.start ? Math.max(1, Math.floor(daysBetween(block.start, day) / 7) + 1) : 1);
export const targetRir = (week) => (week <= EARLY_WEEKS ? [3, 3] : [1, 2]);
export const rirLabel = ([a, b]) => (a === b ? `${a}` : `${a}–${b}`);

export const resolveSlot = (slot, week) => {
  const e = slot.early && week <= slot.early.until ? slot.early : null;
  return { exId: e?.exId || slot.exId, sets: e?.sets || slot.sets };
};

export function makeItem(ex, o) {
  return {
    slotId: o.slotId, exId: ex.id, name: ex.name, muscle: ex.muscle, unit: ex.unit, step: ex.step, uni: ex.uni,
    sets: o.sets, min: o.min, max: o.max, kg: o.kg ?? null, rir: o.rir, occ: o.occ || 1,
    applied: null, pain: null, gave: false, weak: false, stopped: false, note: '', log: Array(o.sets).fill(null),
  };
}
export function makeSession(workout, exercises, week, now = Date.now()) {
  const seen = {}, byId = new Map(exercises.map((e) => [e.id, e]));
  return {
    id: uid(), workoutId: workout.id, name: workout.name, type: workout.type, startedAt: now, endedAt: null,
    warmup: workout.warmup, warmed: false, after: { feel: null, night: null, asked: false },
    blocks: workout.blocks.map((b) => ({
      rest: b.rest,
      items: b.items.map((slot) => {
        const r = resolveSlot(slot, week), ex = byId.get(r.exId);
        seen[ex.id] = (seen[ex.id] || 0) + 1;
        // I kg iniziali appartengono all'esercizio della scheda, non alla variante delle prime settimane
        return makeItem(ex, { ...slot, sets: r.sets, kg: r.exId === slot.exId ? slot.kg : null, rir: targetRir(week), occ: seen[ex.id] });
      }),
    })),
  };
}

/* ---------- Ordine e valori proposti ---------- */

export const samePos = (a, b) => !!a && !!b && a.b === b.b && a.i === b.i && a.s === b.s && (a.side || null) === (b.side || null);

// Nelle coppie si alternano gli esercizi; a un lato: prima sinistra, poi destra
export function order(session) {
  const out = [];
  session.blocks.forEach((b, bi) => {
    const rounds = Math.max(0, ...b.items.map((i) => i.log.length));
    for (let s = 0; s < rounds; s++) {
      b.items.forEach((it, i) => {
        if (s >= it.log.length) return;
        if (it.uni) out.push({ b: bi, i, s, side: 'L' }, { b: bi, i, s, side: 'R' });
        else out.push({ b: bi, i, s, side: null });
      });
    }
  });
  return out;
}
// In coppia l'altro esercizio fa da recupero. Se resta solo lo stesso, servono almeno 90 secondi.
export function restAfter(session, at, next) {
  const b = session.blocks[at.b];
  return b.rest && b.items.length > 1 && next && next.b === at.b && next.i === at.i ? Math.max(b.rest, 90) : b.rest;
}
// Avvicinamento: due serie leggere sul primo esercizio con carico di petto, schiena e gambe. Fuori dal volume.
// rest: quota del recupero dell'esercizio. side: vuole anche la pausa per cambiare lato.
export const RAMP = [{ pct: 0.5, reps: '8', rest: 0.5, side: false }, { pct: 0.9, reps: '2–3', rest: 1, side: true }];
// Secondi dopo la serie di avvicinamento k e tra un lato e l'altro. In coppia non c'è l'altro esercizio a fare da recupero: valgono i 90 secondi.
export function rampRest(session, item, k, pause) {
  const b = session.blocks.find((x) => x.items.includes(item)), r = RAMP[k];
  const base = b.rest && b.items.length > 1 ? Math.max(b.rest, 90) : b.rest;
  return { rest: Math.round((base * r.rest) / 5) * 5, side: item.uni && r.side ? pause : 0 };
}
// Segna la serie k: con la pausa tra i lati prima la sinistra (rampL), poi la destra. Restituisce il recupero da far partire.
export function doRamp(session, item, k, pause) {
  const was = !!item.ramp?.[k], { rest, side } = rampRest(session, item, k, pause);
  if (!was && side && !item.rampL) { item.rampL = true; return { wait: side, side: true }; }
  if (RAMP[k].side) delete item.rampL;
  item.ramp = RAMP.map((_, j) => (j === k ? !was : !!item.ramp?.[j]));
  return was ? null : { wait: rest, side: false };
}
const BIG = { Petto: 'petto', Schiena: 'schiena', Quadricipiti: 'gambe', Femorali: 'gambe', Glutei: 'gambe' };
export function rampItems(session) {
  const seen = new Set();
  return itemsOf(session).filter((it) => {
    const g = BIG[it.muscle];
    if (!g || seen.has(g) || !UNITS[it.unit].load) return false;
    seen.add(g);
    return true;
  });
}
export function rampKg(kg, pct, step, loads = null) {
  if (!kg) return null;
  if (loads) return loads.filter((k) => k < kg).reduce((a, k) => (a === null || Math.abs(k - kg * pct) <= Math.abs(a - kg * pct) ? k : a), null);
  let n = Math.max(1, Math.round(round((kg * pct) / step, 6)));
  if (n > 1 && round(n * step) >= kg) n--; // con scatti grandi il 90% può arrivare al peso di lavoro
  return round(n * step);
}

export function nextSet(session, from = null) {
  const l = order(session), k = from ? l.findIndex((p) => samePos(p, from)) : -1;
  return [...l.slice(k + 1), ...l.slice(0, k + 1)].find((p) => {
    const it = session.blocks[p.b].items[p.i];
    return !it.stopped && !getEntry(it, p.s, p.side);
  }) || null;
}

// Volte precedenti dello stesso esercizio, dalla più recente: lo storico segue l'esercizio, non la scheda
export function previous(sessions, item, ref) {
  return sessions
    .filter((s) => s.id !== ref.id && s.startedAt < ref.startedAt)
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((session) => {
      const c = itemsOf(session).filter((i) => i.exId === item.exId && setsDone(i));
      const found = c.find((i) => i.slotId === item.slotId) || c.find((i) => i.occ === item.occ) || c[0];
      return found ? { session, item: found } : null;
    })
    .filter(Boolean);
}
export function lastEntry(prev, s, side) {
  for (const p of prev) {
    const e = getEntry(p.item, s, side);
    if (e) return e;
  }
  return null;
}

export function prefill(sessions, session, pos) {
  const item = session.blocks[pos.b].items[pos.i], prev = previous(sessions, item, session);
  const last = lastEntry(prev, pos.s, pos.side);
  let before = null, lastBefore = null;
  for (let s = pos.s - 1; s >= 0 && !before; s--) {
    before = getEntry(item, s, pos.side);
    if (before) lastBefore = lastEntry(prev, s, pos.side);
  }
  if (!before && pos.side === 'R') {
    before = getEntry(item, pos.s, 'L');
    if (before) lastBefore = lastEntry(prev, pos.s, 'L');
  }
  if (item.applied !== null) return before ? { kg: before.kg, reps: before.reps, rir: null } : { kg: item.applied, reps: item.min, rir: null };
  // Se oggi hai cambiato carico rispetto all'ultima volta, si continua con quello di oggi
  const changed = before && (!last || !lastBefore || before.kg !== lastBefore.kg);
  return {
    kg: changed ? before.kg : last ? last.kg : item.kg,
    reps: last ? last.reps : before ? before.reps : item.min,
    rir: null,
  };
}

/* ---------- Progressione e fastidio ---------- */

// `loads`: con il bilanciere, i soli pesi che si possono comporre con i dischi che hai.
// Almeno il 2%, arrotondato allo scatto possibile. Null se i dischi sono finiti.
export const increase = (kg, step, loads = null) => (loads ? loads.find((k) => k >= round(kg * 1.02)) ?? null
  : round(kg + Math.max(1, Math.ceil(round((kg * 0.02) / step, 6))) * step));
// Circa il 10% in meno; null se lo scatto è troppo grande
export function lighter(kg, step, loads = null) {
  if (!kg) return null;
  const down = loads ? loads.filter((k) => k < kg).reduce((a, k) => (Math.abs(k - kg * 0.9) <= Math.abs(a - kg * 0.9) ? k : a), 0) : round(Math.floor(round((kg * 0.9) / step, 6)) * step);
  return down && down >= kg * 0.8 ? down : null;
}

// Salto oltre il 10%: quante ripetizioni servono col peso di oggi per farne ancora `min` col prossimo.
// Stima con la formula di Epley, mai oltre 20. Se il salto è piccolo, null.
export function repsBefore(kg, next, min, max) {
  if (round(next / kg, 6) <= 1.1) return null;
  return Math.max(max + 1, Math.min(20, Math.ceil(round(30 * ((next / kg) * (1 + min / 30) - 1), 6))));
}

// Tutte le serie previste al massimo? -> cosa fare. Altrimenti null.
export function evaluate(item, target = item, loads = null) {
  const full = item.log.filter((l) => isFull(item, l)).length, all = entries(item);
  if (full < item.sets || !all.every((e) => e.reps >= target.max)) return null;
  const used = all.map((e) => e.kg);
  if (used.some((k) => k === null) || !Math.max(...used)) return { type: 'up', kg: null };
  const top = Math.max(...used);
  if (!used.every((k) => k === top)) return { type: 'level', kg: top };
  const next = increase(top, target.step, loads);
  if (next === null) return { type: 'up', kg: null };
  const goal = repsBefore(top, next, target.min, target.max);
  return goal && all.some((x) => x.reps < goal) ? { type: 'reps', kg: top, next, goal } : { type: 'up', kg: next };
}

const maxPain = (items) => items.reduce((m, i) => (i.pain === null ? m : Math.max(m ?? 0, i.pain)), null);
const alarm = (items, limit) => {
  if (items.some((i) => i.gave || i.weak)) return { type: 'stop', gave: items.some((i) => i.gave) };
  const pain = maxPain(items);
  return pain !== null && pain > limit ? { type: 'pain', pain } : null;
};

// Rientro: la pausa più lunga da quando hai fatto l'esercizio, se è di almeno due settimane. Altrimenti 0.
// Si guarda ogni seduta, non solo l'esercizio: con quattro schede lo stesso esercizio torna anche dopo 10-14 giorni.
export const LAYOFF = 14;
export function layoff(sessions, ref, since) {
  const t = sessions.filter((s) => s.id !== ref.id && s.startedAt >= since && s.startedAt < ref.startedAt && countDone(s)).map((s) => s.startedAt).sort((a, b) => a - b);
  const days = [...t, ref.startedAt].map((x) => dayKey(x)), max = Math.max(0, ...days.map((d, i) => (i ? daysBetween(days[i - 1], d) : 0)));
  return max >= LAYOFF ? max : 0;
}

// Consiglio a inizio esercizio. o = { limit, monitored: Set di exId, loads: exId -> pesi possibili o null }
export function advice(sessions, item, ref, o) {
  const pick = (s) => itemsOf(s).filter((i) => i.exId === item.exId);
  const now = alarm(pick(ref), o.limit);
  if (now) return { ...now, today: true };
  const p = previous(sessions, item, ref)[0];
  if (!p) return null;
  const before = alarm(pick(p.session), o.limit);
  if (before) return before;
  const mon = o.monitored.has(item.exId);
  if (mon && p.session.after.feel === 'peggio') return { type: 'worse' };
  const loads = o.loads?.(item.exId), days = layoff(sessions, ref, p.session.startedAt);
  if (days) {
    const at = Math.max(0, ...entries(p.item).map((e) => e.kg || 0)) || null;
    return { type: 'back', days, at, kg: lighter(at, item.step, loads) };
  }
  const up = evaluate(p.item, item, loads);
  if (!up || !mon) return up;
  // Una risposta mancante non vale come positiva
  if (maxPain(pick(p.session)) === null) return { type: 'nopain', sid: p.session.id };
  if (p.session.after.feel === null) return { type: 'noafter', sid: p.session.id };
  return up;
}

// Confronto tra due volte dello stesso esercizio, sulle serie fatte in entrambe
const sum = (a) => a.reduce((x, y) => x + y, 0);
export function compare(item, old) {
  const a = entries(item), b = entries(old), n = Math.min(a.length, b.length), top = (l) => Math.max(...l.map((x) => x.kg || 0));
  if (!n) return null;
  const x = a.slice(0, n), y = b.slice(0, n), total = (k) => round(sum(x.map((v) => v[k] || 0)) - sum(y.map((v) => v[k] || 0)));
  const known = [...x, ...y].every((v) => v.rir !== null);
  return { n, from: top(b), to: top(a), reps: total('reps'), kg: total('kg'), effort: known ? total('reps') + total('rir') : 0 };
}

// Fermo: le ultime 3 volte, allo stesso peso, nessuna è andata meglio di quella prima (nemmeno con più margine).
// Con pause oltre 3 settimane non vale. kg: il peso da cui ripartire, circa -10%; null se lo scatto è troppo grande.
export const STALL = 3;
export function stall(sessions, item, ref, loads = null) {
  const w = previous(sessions, item, ref).slice(0, STALL + 1);
  if (w.length <= STALL || item.applied !== null) return null;
  const days = [ref, ...w.map((p) => p.session)].map((s) => dayKey(s.startedAt));
  if (days.some((k, i) => i && daysBetween(k, days[i - 1]) > 21)) return null;
  const base = w[STALL].item, c = w.slice(0, STALL).map((p) => compare(p.item, base));
  if (c.some((r) => !r || r.n < 2 || r.to !== r.from || r.reps > 0 || r.kg > 0 || r.effort > 0)) return null;
  const kg = c[0].to;
  return { at: kg || null, kg: lighter(kg, item.step, loads) };
}

// Esercizio seguito a 10-15 e tutto bene nelle ultime 3 volte: si può proporre 8-12.
// Come per gli aumenti, una risposta mancante non vale come positiva.
export const LOWER = { min: 8, max: 12, times: 3 };
export function canLower(sessions, item, ref, o) {
  if (!o.monitored.has(item.exId) || item.min < 10 || item.max <= LOWER.max) return false;
  const pick = (s) => itemsOf(s).filter((i) => i.exId === item.exId);
  if (alarm(pick(ref), o.limit)) return false;
  const last = previous(sessions, item, ref).slice(0, LOWER.times);
  return last.length === LOWER.times && !layoff(sessions, ref, last[0].session.startedAt) && last.every(({ session: s }) => maxPain(pick(s)) !== null && !alarm(pick(s), o.limit)
    && s.after.feel !== null && s.after.feel !== 'peggio' && s.after.night === false);
}

// Esito a esercizio finito, per la volta dopo
export function outcome(item, session, o) {
  const a = alarm(itemsOf(session).filter((i) => i.exId === item.exId), o.limit);
  if (a) return { ...a, today: true };
  const mon = o.monitored.has(item.exId);
  if (mon && session.after.feel === 'peggio') return { type: 'worse' };
  const up = evaluate(item, item, o.loads?.(item.exId));
  if (!up) return null;
  if (mon && item.pain === null) return { type: 'nopain', sid: session.id };
  return { ...up, wait: mon && session.after.feel === null };
}

// Sedute per cui manca ancora la domanda del giorno dopo
export function pendingAfter(sessions, monitored, today = dayKey()) {
  return sessions.filter((s) => {
    const n = daysBetween(dayKey(s.startedAt), today);
    return s.endedAt !== null && !s.after.asked && n >= 1 && n <= 7
      && itemsOf(s).some((i) => setsDone(i) && (monitored.has(i.exId) || i.pain > 0 || i.gave || i.weak));
  }).sort((a, b) => b.startedAt - a.startedAt);
}

/* ---------- Dischi ---------- */

// Tutti i pesi possibili, dal più leggero: { kg, side: dischi per lato }. I dischi vanno a coppie; a parità di peso, il minor numero.
export function plateLoads(bar, plates) {
  let m = new Map([[0, []]]);
  for (const size of SIZES) {
    const next = new Map(m);
    for (const [sum, side] of m) {
      for (let k = 1; k <= Math.floor((plates[size] || 0) / 2); k++) {
        const t = round(sum + k * size), l = [...side, ...Array(k).fill(size)], old = next.get(t);
        if (!old || l.length < old.length || (l.length === old.length && l[0] > old[0])) next.set(t, l);
      }
    }
    m = next;
  }
  return [...m].map(([s, side]) => ({ kg: round(bar + 2 * s), side })).sort((a, b) => a.kg - b.kg);
}

/* ---------- Durata e seduta corta ---------- */

const SET_TIME = 40, RAMP_TIME = 30, WARM_TIME = 240; // secondi
// Minuti che mancano alla fine. pause: (exId, recupero del blocco) -> secondi tra i lati
export function minutes(session, pause, whole = false) {
  const l = order(session).filter((p) => { const it = session.blocks[p.b].items[p.i]; return whole || (!it.stopped && !getEntry(it, p.s, p.side)); });
  let t = session.warmup && (whole || !session.warmed) ? WARM_TIME : 0;
  for (const it of rampItems(session)) if (whole || (!it.stopped && !setsDone(it))) RAMP.forEach((r, k) => {
    if (!whole && it.ramp?.[k]) return;
    const w = rampRest(session, it, k, pause(it.exId, session.blocks.find((x) => x.items.includes(it)).rest)), half = !whole && r.side && it.rampL;
    t += RAMP_TIME * (it.uni && !half ? 2 : 1) + w.rest + (half ? 0 : w.side);
  });
  l.forEach((p, k) => {
    const n = l[k + 1];
    t += SET_TIME + (!n ? 0 : n.b === p.b && n.i === p.i && n.s === p.s ? pause(session.blocks[p.b].items[p.i].exId, session.blocks[p.b].rest) : restAfter(session, p, n));
  });
  return t / 60;
}
// Il tuo ritmo: quanto durano davvero le ultime sedute complete rispetto alla stima
export function pace(sessions, pause) {
  const r = sessions.filter((s) => s.endedAt !== null && countDone(s) && countDone(s) >= countAll(s) * 0.8).sort((a, b) => b.startedAt - a.startedAt).slice(0, 5)
    .map((s) => (s.endedAt - s.startedAt) / 6e4 / minutes(s, pause, true)).sort((a, b) => a - b);
  return r.length < 2 ? 1 : Math.min(1.8, Math.max(0.7, r[Math.floor(r.length / 2)]));
}
// Seduta corta: una serie in meno agli esercizi secondari. Al primo esercizio di ogni muscolo grande ne restano almeno 3.
export function spare(session) {
  const seen = new Set();
  return itemsOf(session).filter((it) => {
    const main = !!BIG[it.muscle] && !seen.has(it.muscle), n = it.log.length;
    seen.add(it.muscle);
    return !it.stopped && n > (main ? 3 : 1) && it.log[n - 1] === null;
  });
}
// `sets` non cambia: con una serie in meno non si propone un aumento
export function shorten(session) { spare(session).forEach((it) => it.log.pop()); session.short = true; }
export function lengthen(session) {
  itemsOf(session).forEach((it) => { while (!it.stopped && it.log.length < it.sets) it.log.push(null); });
  delete session.short;
}

/* ---------- Seduta consigliata ---------- */

const TYPE = { upper: 'Upper', lower: 'Lower' };

// answers: { tennis: true | false | null }
export function recommend(plan, sessions, today, answers = {}) {
  const done = sessions.filter((s) => countDone(s) && TYPE[s.type]);
  const on = (day) => new Set(done.filter((s) => dayKey(s.startedAt) === day).map((s) => s.type));
  const rest = (reason) => ({ workout: null, reason });
  const pick = (type, reason) => {
    const list = plan.filter((w) => w.type === type && !w.archived && w.blocks.length);
    if (!list.length) return rest(`${reason} Ma non c'è nessuna scheda ${TYPE[type]} attiva.`);
    const lastOf = (w) => Math.max(0, ...done.filter((s) => s.workoutId === w.id).map((s) => s.startedAt));
    return { workout: list.reduce((a, b) => (lastOf(b) < lastOf(a) ? b : a)), reason };
  };

  const now = on(today);
  if (now.size) return rest(`Oggi hai già fatto ${[...now].map((t) => TYPE[t]).join(' e ')}.`);
  if (!done.length) return pick('upper', 'Non c\'è ancora uno storico: si parte da Upper.');
  const yday = on(addDays(today, -1));
  if (yday.size === 2) return rest('Ieri hai fatto sia Upper sia Lower.');
  if (yday.has('lower')) return pick('upper', 'Ieri hai fatto Lower, quindi oggi Upper.');
  if (yday.has('upper')) {
    return answers.tennis
      ? rest('Ieri hai fatto Upper e domani giochi a tennis: meglio non fare Lower oggi.')
      : pick('lower', 'Ieri hai fatto Upper, quindi oggi Lower.');
  }
  const from = addDays(today, -6);
  const n = done.filter((s) => s.type === 'upper' && dayKey(s.startedAt) >= from && dayKey(s.startedAt) <= today).length;
  const times = n === 1 ? 'un Upper' : `${n} Upper`;
  if (n < 2) return pick('upper', `Vieni da almeno un giorno di pausa e negli ultimi 7 giorni hai fatto ${n ? times : 'zero Upper'}.`);
  if (answers.tennis) return pick('upper', 'Toccherebbe a Lower, ma domani giochi a tennis: oggi Upper.');
  return pick('lower', `Negli ultimi 7 giorni hai già fatto ${times}: oggi Lower.`);
}

// La domanda sul tennis si fa solo nei giorni in cui la risposta cambia il consiglio
export function tennisMatters(plan, sessions, today) {
  const [yes, no] = [true, false].map((tennis) => recommend(plan, sessions, today, { tennis }).workout?.id);
  return yes !== no;
}

/* ---------- Volume ---------- */

export function volume(sessions, from, to) {
  const out = {};
  for (const s of sessions) {
    const d = dayKey(s.startedAt);
    if (d < from || d > to) continue;
    for (const i of itemsOf(s)) { const n = setsDone(i); if (n) out[i.muscle] = (out[i.muscle] || 0) + n; }
  }
  return out;
}
export function planVolume(plan, exercises, week) {
  const m = new Map(exercises.map((e) => [e.id, e.muscle])), out = {};
  for (const w of plan) {
    if (w.archived) continue;
    for (const slot of w.blocks.flatMap((b) => b.items)) {
      const r = resolveSlot(slot, week), k = m.get(r.exId);
      out[k] = (out[k] || 0) + r.sets;
    }
  }
  return out;
}
export function weeklySets(sessions, muscle) {
  const m = new Map();
  for (const s of sessions) {
    const k = weekStart(dayKey(s.startedAt));
    const n = itemsOf(s).filter((i) => i.muscle === muscle).reduce((t, i) => t + setsDone(i), 0);
    if (n) m.set(k, (m.get(k) || 0) + n);
  }
  return [...m].sort().map(([k, y]) => ({ x: dayToMs(k), y }));
}

/* ---------- Progressi e fine blocco ---------- */

export function exerciseHistory(sessions, exId) {
  return [...sessions].sort((a, b) => a.startedAt - b.startedAt).map((s) => {
    const items = itemsOf(s).filter((i) => i.exId === exId && setsDone(i));
    return items.length ? { x: s.startedAt, sets: items.flatMap(entries), pain: maxPain(items) } : null;
  }).filter(Boolean);
}
// Gradini dello storico: la serie migliore delle ultime sedute. v serve solo per l'altezza.
export const stepOf = (e) => ({ kg: e.kg || 0, reps: e.reps, v: e.kg ? e.kg * (1 + e.reps / 30) : e.reps });
export const steps = (sessions, exId, skip = null, n = 5) => exerciseHistory(sessions.filter((s) => s.id !== skip), exId).slice(-n).map((h) => stepOf(best(h)));
export function metric(hist, kind) {
  return hist.map((h) => {
    if (kind === 'pain') return h.pain === null ? null : { x: h.x, y: h.pain };
    if (kind === 'reps') return { x: h.x, y: round(mean(h.sets.map((e) => e.reps)), 1) };
    const loads = h.sets.map((e) => e.kg).filter(Boolean);
    return loads.length ? { x: h.x, y: Math.max(...loads) } : null;
  }).filter(Boolean);
}
const best = (h) => h.sets.reduce((a, e) => ((e.kg || 0) > (a.kg || 0) || ((e.kg || 0) === (a.kg || 0) && e.reps > a.reps) ? e : a));

export function blockSummary(sessions, exercises, block) {
  const mine = sessions.filter((s) => block.start && dayKey(s.startedAt) >= block.start);
  const rows = exercises.map((ex) => {
    const h = exerciseHistory(mine, ex.id);
    if (!h.length) return null;
    const a = best(h[0]), b = best(h[h.length - 1]);
    return { ex, n: h.length, first: a, last: b, better: (b.kg || 0) > (a.kg || 0) || ((b.kg || 0) === (a.kg || 0) && b.reps > a.reps) };
  }).filter(Boolean);
  return { sessions: mine.length, rows };
}

// Da 2 a 4 sostituzioni: prima chi ha dato problemi, poi chi è fermo. Solo stesso muscolo e non già in scheda.
export function proposals(plan, exercises, sessions, block, limit) {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const used = new Set(plan.filter((w) => !w.archived).flatMap((w) => w.blocks.flatMap((b) => b.items.map((i) => i.exId))));
  const { rows } = blockSummary(sessions, exercises, block);
  const mine = sessions.filter((s) => block.start && dayKey(s.startedAt) >= block.start);
  const scored = [...used].map((exId) => {
    const ex = byId.get(exId), row = rows.find((r) => r.ex.id === exId);
    const bad = mine.filter((s) => itemsOf(s).some((i) => i.exId === exId && setsDone(i)
      && (i.gave || i.weak || i.pain > limit || (ex.monitored && s.after.feel === 'peggio')))).length;
    return { ex, bad, stuck: !!row && row.n > 1 && !row.better };
  }).sort((a, b) => b.bad - a.bad || b.stuck - a.stuck);
  const out = [], taken = new Set(used);
  for (const { ex, bad, stuck } of scored) {
    const alt = ex.alts.map((i) => byId.get(i)).find((a) => a && !a.archived && a.muscle === ex.muscle && !taken.has(a.id));
    if (!alt) continue;
    taken.add(alt.id);
    out.push({ from: ex, to: alt, why: bad ? `fastidio in ${bad === 1 ? 'una seduta' : `${bad} sedute`}` : stuck ? 'nessun aumento nel blocco' : 'per variare' });
    if (out.length === 4) break;
  }
  return out;
}

/* ---------- Riepilogo per il medico ---------- */

export function medicalReport(sessions, exercises, from, to) {
  const mon = new Map(exercises.map((e) => [e.id, e]));
  const list = sessions.filter((s) => dayKey(s.startedAt) >= from && dayKey(s.startedAt) <= to).sort((a, b) => a.startedAt - b.startedAt);
  const ex = new Map(), gave = [], weak = [], notes = [], after = { meglio: 0, uguale: 0, peggio: 0, none: 0 }, nights = [];
  let nightNone = 0, relevant = 0;
  for (const s of list) {
    const d = dIt(dayKey(s.startedAt));
    let hit = false;
    for (const i of itemsOf(s)) {
      if (!setsDone(i) && !i.gave && !i.weak && i.pain === null) continue;
      const e = mon.get(i.exId), name = e?.name || i.name;
      if (!(e?.monitored || i.pain !== null || i.gave || i.weak)) continue;
      hit = true;
      const r = ex.get(name) || { n: 0, pains: [] };
      r.n++;
      if (i.pain !== null) r.pains.push(i.pain);
      ex.set(name, r);
      if (i.gave) gave.push(`${d} ${name}`);
      if (i.weak) weak.push(`${d} ${name}`);
      if (i.note) notes.push(`${d} ${name}: ${i.note}`);
    }
    if (!hit) continue;
    relevant++;
    after[s.after.feel || 'none']++;
    if (s.after.night) nights.push(d); else if (s.after.night === null) nightNone++;
  }
  const lines = (a) => (a.length ? a.map((x) => `- ${x}`) : ['- nessuno registrato']);
  return [
    'RIEPILOGO FASTIDIO DURANTE GLI ALLENAMENTI',
    `Periodo: dal ${dIt(from)} al ${dIt(to)}`,
    `Sedute con esercizi seguiti: ${relevant}`,
    '', 'ESERCIZI (fastidio da 0 a 10)',
    ...(ex.size ? [...ex].map(([n, r]) => `- ${n}: ${r.n === 1 ? '1 volta' : `${r.n} volte`}, ${r.pains.length
      ? `medio ${fmt(mean(r.pains), 1)}, massimo ${Math.max(...r.pains)}${r.pains.length < r.n ? ` (non registrato ${r.n - r.pains.length})` : ''}` : 'fastidio non registrato'}`) : ['- nessuno registrato']),
    '', 'EPISODI "HA CEDUTO / SI STACCA"', ...lines(gave),
    '', 'EPISODI "MENO FORZA"', ...lines(weak),
    '', 'IL GIORNO DOPO, RISPETTO A PRIMA', `- meglio ${after.meglio}, uguale ${after.uguale}, peggio ${after.peggio}, non registrato ${after.none}`,
    '', 'NOTTI CON FASTIDIO', ...(nights.length ? [`- ${nights.length}, dopo le sedute del: ${nights.join(', ')}`] : ['- nessuna registrata']), `- non registrato: ${nightNone}`,
    '', 'NOTE', ...(notes.length ? notes.map((x) => `- ${x}`) : ['- nessuna']),
    '', 'Dati inseriti a mano nell\'app. Non sono una diagnosi.',
  ].join('\n');
}

/* ---------- Corpo ---------- */

export const BODY_FIELDS = [
  ['kgBody', 'Peso', 'kg', 20, 400],
  ['waist', 'Girovita', 'cm', 30, 250],
  ['kcal', 'Calorie', 'kcal', 0, 20000],
  ['protein', 'Proteine', 'g', 0, 2000],
  ['carbs', 'Carboidrati', 'g', 0, 3000],
  ['fat', 'Grassi', 'g', 0, 2000],
];
export function weeks(body) {
  const m = new Map();
  for (const d of body) {
    const k = weekStart(d.date);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(d);
  }
  return [...m].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([start, days]) => {
    const pick = (f) => days.map((d) => d[f]).filter((v) => v !== null && v !== undefined);
    return { start, weight: mean(pick('kgBody')), n: pick('kgBody').length, kcal: mean(pick('kcal')) };
  });
}

/* ---------- Migrazioni ----------
   Ogni passo porta i dati da una versione alla successiva. Mai togliere un passo
   vecchio: serve a chi apre l'app, o importa un backup, dopo molto tempo. */

const STEPS = {
  1(d) {
    const exercises = defaultExercises(), ids = new Set(exercises.map((e) => e.id));
    const OLD = { pulley: 'Schiena', rdl: 'Femorali' }; // esercizi della v1 senza equivalente
    const NAMES = { rdl: 'RDL con manubri' };
    const known = (i) => {
      if (ids.has(i.exId)) return;
      ids.add(i.exId);
      exercises.push({
        id: i.exId, name: NAMES[i.exId] || i.name, muscle: OLD[i.exId] || 'Altro', unit: UNITS[i.unit] ? i.unit : 'kg',
        step: i.step || 1, uni: !!i.perSide, monitored: false, note: '', alts: [], archived: false,
      });
    };
    const typeOf = (name) => (/upper/i.test(name) ? 'upper' : /lower/i.test(name) ? 'lower' : 'altro');
    const plan = d.plan || [];
    plan.forEach((w) => w.blocks.forEach((b) => b.items.forEach(known)));
    d.sessions.forEach((s) => itemsOf(s).forEach(known));
    const muscle = new Map(exercises.map((e) => [e.id, e.muscle]));
    return {
      ...d,
      exercises,
      settings: { ...DEFAULT_SETTINGS, ...d.settings },
      block: { ...DEFAULT_BLOCK },
      // La scheda nuova prende il posto della vecchia, che resta archiviata
      plan: [...defaultPlan(), ...plan.map((w) => ({
        id: `v1-${w.id}`, name: `${w.name} (vecchia)`, type: typeOf(w.name), warmup: '', archived: true,
        blocks: w.blocks.map((b) => ({ rest: b.rest, items: b.items.map((i) => ({ slotId: `v1-${i.slotId}`, exId: i.exId, sets: i.sets, min: i.min, max: i.max, kg: i.kg, early: null })) })),
      }))],
      sessions: d.sessions.map((s) => ({
        id: s.id, workoutId: s.workoutId, name: s.name, type: typeOf(s.name), startedAt: s.startedAt, endedAt: s.endedAt,
        warmup: '', warmed: false, after: { feel: null, night: null, asked: true },
        blocks: s.blocks.map((b) => ({
          rest: b.rest,
          items: b.items.map((i) => ({
            slotId: i.slotId, exId: i.exId, name: i.name, muscle: muscle.get(i.exId), unit: i.unit, step: i.step,
            uni: false, // nella v1 i lati non erano separati: i valori restano com'erano
            sets: i.sets, min: i.min, max: i.max, kg: i.kg, rir: [1, 2], occ: i.occ, applied: i.applied ?? null,
            pain: i.pain, gave: false, weak: false, stopped: false, note: i.note, log: i.log,
          })),
        })),
      })),
    };
  },
  2: (d) => ({ ...d, foods: d.foods || [], diary: d.diary || [] }), // diario dei pasti
};
export function migrate(data, from) {
  let d = structuredClone(data);
  for (let v = from; v < SCHEMA; v++) d = STEPS[v](d);
  return d;
}

/* ---------- Backup ---------- */

export const makeBackup = ({ plan, exercises, settings, block, sessions, body, foods = [], diary = [] }) => ({
  app: APP_ID, schema: SCHEMA, exportedAt: new Date().toISOString(), plan, exercises, settings, block, sessions, body, foods, diary,
});

class BadBackup extends Error {}
const need = (ok, what) => { if (!ok) throw new BadBackup(`Backup non valido: ${what}.`); };
const str = (v, what, max = 200) => { need(typeof v === 'string' && v.length <= max, what); return v; };
const id = (v, what) => { str(v, what, 120); need(v.length > 0, what); return v; };
const val = (v, what, lo, hi, nullable = false) => {
  if (nullable && (v === null || v === undefined)) return null;
  need(typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi, what);
  return v;
};
const int = (v, what, lo, hi, nullable) => {
  const r = val(v, what, lo, hi, nullable);
  need(r === null || Number.isInteger(r), what);
  return r;
};
const one = (v, set, what) => { need(set.includes(v), what); return v; };
const list = (v, what, max = 100000) => { need(Array.isArray(v) && v.length <= max, what); return v; };
const obj = (v, what) => { need(v && typeof v === 'object' && !Array.isArray(v), what); return v; };
const unique = (a, k, what) => { need(new Set(a.map((x) => x[k])).size === a.length, what); return a; };
const TIME_MAX = 4102444800000;
const unitIds = Object.keys(UNITS), types = ['upper', 'lower', 'altro'];

const videoUrl = (v) => { str(v, 'video', 500); need(v === '' || isVideoUrl(v), 'video'); return v; };
const normExercise = (e) => {
  obj(e, 'esercizio');
  return {
    id: id(e.id, 'esercizio'), name: id(e.name, 'nome esercizio'), muscle: one(e.muscle, MUSCLES, 'muscolo'), unit: one(e.unit, unitIds, 'tipo di carico'),
    step: val(e.step, 'scatto', 0.1, 100), uni: !!e.uni, monitored: !!e.monitored, note: str(e.note ?? '', 'nota', 2000),
    alts: list(e.alts, 'alternative', 100).map((a) => id(a, 'alternative')), archived: !!e.archived,
    ...(typeof e.video === 'string' && { video: videoUrl(e.video) }),
    ...(e.pause !== undefined && { pause: int(e.pause, 'pausa tra i lati', 0, 600) }),
    ...(e.bar !== undefined && { bar: one(e.bar, ['', ...Object.keys(BARS)], 'bilanciere') }),
  };
};
const normBlocks = (blocks, fn) => list(blocks, 'blocchi', 60).map((b) => {
  obj(b, 'blocco');
  const items = list(b.items, 'esercizi', 20).map(fn);
  need(items.length > 0, 'blocco vuoto');
  return { rest: int(b.rest, 'recupero', 0, 3600), items };
});
const range = (i) => {
  const r = {
    sets: int(i.sets, 'numero di serie', 1, 20), min: int(i.min, 'ripetizioni', 1, 200), max: int(i.max, 'ripetizioni', 1, 200),
    kg: val(i.kg, 'kg', 0, 1000, true),
  };
  need(r.min <= r.max, 'intervallo di ripetizioni');
  return r;
};
const normPlan = (plan, ids) => {
  const ex = (v) => { need(ids.has(v), 'esercizio della scheda mancante'); return v; };
  return unique(list(plan, 'schede', 200).map((w) => {
    obj(w, 'scheda');
    return {
      id: id(w.id, 'scheda'), name: id(w.name, 'nome scheda'), type: one(w.type, types, 'tipo di scheda'), warmup: str(w.warmup ?? '', 'riscaldamento', 500), archived: !!w.archived,
      blocks: normBlocks(w.blocks, (s) => ({
        slotId: id(obj(s, 'esercizio').slotId, 'esercizio'), exId: ex(s.exId), ...range(s),
        early: s.early ? { until: int(s.early.until, 'prime settimane', 1, 12), exId: s.early.exId ? ex(s.early.exId) : null, sets: int(s.early.sets, 'serie', 1, 20, true) } : null,
      })),
    };
  }), 'id', 'schede duplicate');
};
const normEntry = (l) => (l === null || l === undefined ? null : {
  kg: val(obj(l, 'serie').kg, 'kg', 0, 1000, true), reps: int(l.reps, 'ripetizioni', 0, 1000),
  rir: int(l.rir, 'margine', 0, 5, true), at: val(l.at, 'orario serie', 0, TIME_MAX, true),
});
const normSession = (s) => {
  obj(s, 'seduta');
  const a = obj(s.after, 'giorno dopo');
  return {
    id: id(s.id, 'seduta'), workoutId: id(s.workoutId, 'seduta'), name: id(s.name, 'nome seduta'), type: one(s.type, types, 'tipo di seduta'),
    startedAt: val(s.startedAt, 'data seduta', 0, TIME_MAX), endedAt: val(s.endedAt, 'data seduta', 0, TIME_MAX, true),
    warmup: str(s.warmup ?? '', 'riscaldamento', 500), warmed: !!s.warmed, ...(s.short && { short: true }),
    after: { feel: one(a.feel ?? null, ['meglio', 'uguale', 'peggio', null], 'giorno dopo'), night: one(a.night ?? null, [true, false, null], 'notte'), asked: !!a.asked },
    blocks: normBlocks(s.blocks, (i) => {
      obj(i, 'esercizio');
      const uni = !!i.uni;
      return {
        slotId: id(i.slotId, 'esercizio'), exId: id(i.exId, 'esercizio'), name: id(i.name, 'nome esercizio'), muscle: one(i.muscle, MUSCLES, 'muscolo'),
        unit: one(i.unit, unitIds, 'tipo di carico'), step: val(i.step, 'scatto', 0.1, 100), uni, ...range(i),
        rir: list(i.rir, 'margine', 2).map((n) => int(n, 'margine', 0, 10)), occ: int(i.occ, 'esercizio', 1, 50), applied: val(i.applied, 'kg', 0, 1000, true),
        pain: int(i.pain, 'fastidio', 0, 10, true), gave: !!i.gave, weak: !!i.weak, stopped: !!i.stopped, note: str(i.note ?? '', 'nota', 5000),
        ...(i.ramp !== undefined && { ramp: list(i.ramp, 'avvicinamento', 2).map(Boolean) }), ...(i.rampL && { rampL: true }),
        log: list(i.log, 'serie', 50).map((l) => {
          if (!uni || !l) return normEntry(l);
          const r = { L: normEntry(l.L), R: normEntry(l.R) };
          return r.L || r.R ? r : null;
        }),
      };
    }),
  };
};
const normFields = (d) => Object.fromEntries(BODY_FIELDS.map(([f, label, , lo, hi]) => [f, val(d?.[f], label, lo, hi, true)]));

const normFood = (f, what) => {
  const per = one(obj(f, what).per, ['g', 'ml', 'pz'], what);
  return {
    name: id(str(f.name, what, 150), what), brand: str(f.brand ?? '', what, 80), per,
    n: Object.fromEntries(FIELDS.map((k) => [k, val(obj(f.n, what)[k], what, 0, limit(k, per), k !== 'kcal')])),
  };
};
const normFoods = (l) => unique(list(l, 'alimenti').map((f) => ({
  id: id(obj(f, 'alimento').id, 'alimento'), ...normFood(f, 'alimento'), code: str(f.code ?? '', 'codice a barre', 20), portion: val(f.portion, 'porzione', 0, 5000, true),
  src: one(f.src, ['mine', 'off', 'base'], 'alimento'), used: val(f.used, 'alimento', 0, TIME_MAX), count: int(f.count, 'alimento', 0, 1e6), last: val(f.last, 'quantità', 0, 10000, true),
})), 'id', 'alimenti duplicati');
const normDiary = (l) => unique(list(l, 'pasti', 1e6).map((x) => {
  need(isDay(obj(x, 'pasto').date), 'data del pasto');
  return {
    id: id(x.id, 'pasto'), date: x.date, meal: int(x.meal, 'pasto', 0, MEALS.length - 1), foodId: id(x.foodId, 'pasto'), ...normFood(x, 'pasto'),
    qty: val(x.qty, 'quantità', 0, 10000), at: val(x.at, 'pasto', 0, TIME_MAX),
  };
}), 'id', 'pasti duplicati');
const normGear = (g) => {
  if (g === undefined) return structuredClone(DEFAULT_SETTINGS.gear);
  const p = obj(obj(g, 'bilancieri').plates, 'dischi');
  return {
    big: val(g.big, 'bilanciere', 0, 100), ez: val(g.ez, 'bilanciere', 0, 100),
    plates: Object.fromEntries(SIZES.filter((s) => p[s]).map((s) => [s, int(p[s], 'dischi', 0, 20)])),
  };
};

export function parseBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new BadBackup('Il file non è un JSON leggibile.'); }
  obj(d, 'contenuto');
  need(d.app === APP_ID, 'non è stato creato da questa app');
  need(Number.isInteger(d.schema) && d.schema >= 1, 'versione');
  if (d.schema > SCHEMA) throw new BadBackup("Il backup viene da una versione più recente: aggiorna prima l'app.");
  try { d = migrate(d, d.schema); } catch { throw new BadBackup('Backup non valido: contenuto incompleto.'); }
  const g = obj(d.settings, 'impostazioni'), b = obj(d.block, 'blocco');
  const exercises = unique(list(d.exercises, 'esercizi', 2000).map(normExercise), 'id', 'esercizi duplicati');
  need(b.start === null || isDay(b.start), 'inizio blocco');
  return {
    exercises,
    plan: normPlan(d.plan, new Set(exercises.map((e) => e.id))),
    block: { n: int(b.n, 'blocco', 1, 1000), start: b.start, weeks: int(b.weeks, 'durata blocco', 1, 52) },
    settings: {
      theme: one(g.theme, ['auto', 'light', 'dark'], 'tema'), look: g.look === 2 ? 2 : 1, sound: !!g.sound, loud: !!g.loud, wake: !!g.wake,
      lastBackup: val(g.lastBackup, 'data backup', 0, TIME_MAX, true), painLimit: int(g.painLimit, 'soglia', 0, 9), abs: g.abs !== false, rests: g.rests !== false, gear: normGear(g.gear), order: ORDERS.some(([k]) => k === g.order) ? g.order : 'size', goals: normFields(g.goals),
    },
    sessions: unique(list(d.sessions, 'sedute').map(normSession), 'id', 'sedute duplicate'),
    body: unique(list(d.body, 'misure').map((x) => { need(isDay(obj(x, 'misure').date), 'data misure'); return { date: x.date, ...normFields(x) }; }), 'date', 'misure duplicate'),
    foods: normFoods(d.foods), diary: normDiary(d.diary),
  };
}

/* ---------- Timer ---------- */

// Secondi mancanti calcolati sull'orario reale; negativi = tempo passato oltre la fine
export const remaining = (timer, now = Date.now()) => Math.ceil((timer.end - now) / 1000);
export const clock = (sec) => {
  const s = Math.abs(sec);
  return `${Math.floor(s / 60)}:${p2(s % 60)}`;
};
