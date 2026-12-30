// Le colonne di kg e ripetizioni, da trascinare, e i gradini dello storico. I colori stanno in style.css.
import { fmt } from './logic.js';

// Fondo scala: il valore di partenza sta a circa due terzi, così c'è spazio per salire
const nice = (v) => { const u = v <= 30 ? 5 : v <= 100 ? 10 : 20; return Math.ceil(v / u) * u; };
export const kgMax = (v) => nice(Math.max(10, v * 1.45));
export const repsMax = (v) => Math.max(10, Math.ceil(v * 1.25));

export const column = (f, label) => `<div class="col" data-drag="${f}" data-act="type" data-f="${f}"><i></i><em hidden></em><s hidden></s>
  <button data-act="step" data-f="${f}" data-n="1" aria-label="${f === 'kg' ? 'Più kg' : 'Più ripetizioni'}">+</button>
  <label><input id="${f}" inputmode="${f === 'kg' ? 'decimal' : 'numeric'}" autocomplete="off" enterkeyhint="done" placeholder="–"><small>${label}</small></label>
  <button data-act="step" data-f="${f}" data-n="-1" aria-label="${f === 'kg' ? 'Meno kg' : 'Meno ripetizioni'}">−</button></div>`;

/* o: { v, max, last, band }. Riga = ultima volta, fascia = obiettivo. */
export function setColumn(el, { v, max, last, band }) {
  const pc = (x) => `${Math.min(100, Math.max(0, (x / max) * 100))}%`, [fill, zone, line] = el.children;
  el.dataset.max = max;
  fill.style.height = pc(v);
  zone.hidden = !band;
  if (band) { zone.style.bottom = pc(band[0]); zone.style.top = `${Math.max(0, 100 - (band[1] / max) * 100)}%`; }
  line.hidden = !last;
  if (last) line.style.bottom = pc(last);
}

/* Trascinamento verticale, relativo: un tocco solo non cambia nulla.
   get(campo) dà { v, step, list }: con list si passa solo per quei valori. set(campo, valore) lo aggiorna, end() chiude. */
export function dragColumns(box, { get, set, end }) {
  let g = null;
  box.addEventListener('pointerdown', (ev) => {
    const el = ev.target.closest('[data-drag]');
    if (!el || !ev.isPrimary || ev.button || g) return;
    const f = el.dataset.drag, { v, step, list } = get(f), max = +el.dataset.max;
    g = { f, v, now: v, step, list: list?.filter((k) => k <= Math.max(v, max)), unit: max / el.clientHeight, max: Math.max(v, max), px: Math.max(9, (el.clientHeight / max) * step), y: ev.clientY, moved: false };
  });
  box.addEventListener('pointermove', (ev) => {
    if (!g || !ev.isPrimary) return;
    const dy = g.y - ev.clientY;
    if (!g.moved) {
      if (Math.abs(dy) < 7) return;
      g.moved = true;
      box.classList.add('hold');
      box.setPointerCapture(ev.pointerId);
    }
    const to = g.v + dy * g.unit;
    const v = g.list?.length ? g.list.reduce((a, k) => (Math.abs(k - to) < Math.abs(a - to) ? k : a)) : Math.min(g.max, Math.max(0, Math.round((g.v + Math.round(dy / g.px) * g.step) * 100) / 100));
    if (v !== g.now) { g.now = v; set(g.f, v); }
  });
  const stop = () => {
    if (!g) return;
    const { moved } = g;
    g = null;
    box.classList.remove('hold');
    if (moved) end();
  };
  box.addEventListener('pointerup', stop);
  box.addEventListener('pointercancel', stop);
  box.addEventListener('pointerleave', () => { if (g && !g.moved) g = null; });
  // Su iPhone è questo a tenere ferma la pagina mentre trascini
  box.addEventListener('touchmove', (ev) => { if (g && ev.cancelable) ev.preventDefault(); }, { passive: false });
}

/* Gradini: una seduta ciascuno, l'ultimo è oggi. list: [{ kg, reps, v }] */
export function stairs(list) {
  const lo = Math.min(...list.map((x) => x.v)), hi = Math.max(...list.map((x) => x.v)), n = list.length, w = 304 / n;
  const say = (x) => (x.kg ? `${fmt(x.kg)} × ${x.reps}` : `${x.reps} rip.`);
  return `<svg class="stairs" viewBox="0 0 304 150" role="img" aria-label="${list.map((x, i) => (i === n - 1 ? `oggi ${say(x)}` : say(x))).join(', ')}">${list.map((x, i) => {
    const h = hi > lo ? 62 + ((x.v - lo) / (hi - lo)) * 86 : 100, cx = (i + 0.5) * w, now = i === n - 1, y = 150 - h;
    return `<g class="${now ? 'now' : ''}" opacity="${now ? 1 : (0.45 + 0.55 * (i / Math.max(1, n - 2))).toFixed(2)}"><rect x="${(i * w + 1).toFixed(1)}" y="${y.toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="5"/></g>
      <g class="${now ? 'now' : ''}"><text class="st-kg" x="${cx.toFixed(1)}" y="${(y + 22).toFixed(1)}">${x.kg ? fmt(x.kg) : x.reps}</text><text x="${cx.toFixed(1)}" y="${(y + 38).toFixed(1)}">${x.kg ? `× ${x.reps}` : 'rip.'}</text>${now ? `<text x="${cx.toFixed(1)}" y="${(y + 54).toFixed(1)}">oggi</text>` : ''}</g>`;
  }).join('')}</svg>`;
}
