// Quadranti del cruscotto, in SVG. I colori stanno in style.css.
const FROM = -130, SWEEP = 260;
const p1 = (n) => Math.round(n * 10) / 10;
const at = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180;
  return `${p1(cx + r * Math.sin(a))} ${p1(cy - r * Math.cos(a))}`;
};
export const angle = (v, max) => FROM + Math.min(1.03, Math.max(0, v / max)) * SWEEP;

// Fondo scala e tacche: [massimo, tacca grande, tacca piccola]
const KG = [[10, 2, 0.5], [20, 5, 1], [40, 10, 2], [60, 10, 2], [80, 20, 4], [120, 20, 4], [160, 40, 8], [200, 40, 8], [300, 50, 10], [400, 100, 20], [600, 100, 20], [1000, 200, 40]];
const REPS = [[12, 4, 1], [16, 4, 1], [20, 5, 1], [30, 10, 2], [40, 10, 2], [60, 20, 4], [100, 20, 4], [200, 50, 10], [1000, 200, 40]];
const pick = (list, v) => list.find(([max]) => v <= max) || list[list.length - 1];
export const kgScale = (v) => pick(KG, v * 1.15);
export const repsScale = (v) => pick(REPS, v);
export const setsScale = (n) => [n, n > 25 ? 10 : n > 8 ? 5 : 2, 1];
export const timeScale = (s) => (s <= 60 ? [s, 15, 5] : s <= 120 ? [s, 30, 10] : s <= 300 ? [s, 60, 10] : [s, 120, 30]);

function arc(cx, cy, r, a, b, cls, w) {
  return `<path class="${cls}" stroke-width="${w}" d="M${at(cx, cy, r, a)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(cx, cy, r, b)}"/>`;
}
/* o: { id, cx, cy, r, scale, label, text, band:[da,a], red, ref } */
export function dial(o) {
  const { cx, cy, r } = o, [max, major, minor] = o.scale, k = r / 100, a = (v) => angle(v, max);
  let h = `<circle class="d-face" cx="${cx}" cy="${cy}" r="${r}"/>`;
  if (o.band) h += arc(cx, cy, r - 7 * k, a(o.band[0]), a(Math.min(max, o.band[1])), 'd-ok', p1(7 * k));
  if (o.red) h += arc(cx, cy, r - 7 * k, a(0), a(o.red), 'd-red', p1(7 * k));
  for (let i = 0; i * minor <= max + 1e-6; i++) {
    const v = p1(i * minor), big = Math.abs(v / major - Math.round(v / major)) < 1e-6;
    h += `<path class="d-tick" stroke-width="${big ? p1(3.2 * Math.sqrt(k)) : 1.3}" d="M${at(cx, cy, r - 7 * k, a(v))}L${at(cx, cy, r - (big ? 21 : 14) * k, a(v))}"/>`;
    if (big && !o.plain) h += `<text class="d-num" font-size="${o.num || 14}" x="${at(cx, cy, r * 0.66, a(v)).split(' ')[0]}" y="${p1(+at(cx, cy, r * 0.66, a(v)).split(' ')[1] + 5)}">${o.label ? o.label(v) : v}</text>`;
  }
  // Freccina esterna: dov'eri l'ultima volta
  if (o.ref !== null && o.ref !== undefined) h += `<path class="d-ref" transform="rotate(${p1(a(o.ref))} ${cx} ${cy})" d="M${cx} ${p1(cy - r + 13 * k)}l${p1(-6 * Math.sqrt(k))} ${p1(-14 * Math.sqrt(k))}h${p1(12 * Math.sqrt(k))}z"/>`;
  return `<g${o.drag ? ` class="d-drag" data-dial="${o.drag}" data-cx="${cx}" data-cy="${cy}" data-max="${max}"` : ''}>${h}<path class="d-needle" id="${o.id}-n" stroke-width="${p1(5 * Math.sqrt(k))}" d="M${cx} ${p1(cy + 17 * k)}V${p1(cy - (o.plain ? 0.76 : 0.5) * r)}"/>
    <circle class="d-hub" cx="${cx}" cy="${cy}" r="${p1(11 * Math.sqrt(k))}"/>
    <text class="d-val" id="${o.id}-t" font-size="${o.size}" x="${cx}" y="${p1(cy + r * 0.72)}"></text>${o.unit ? `<text class="d-unit" x="${cx}" y="${p1(cy + r * 0.72 + 15)}">${o.unit}</text>` : ''}</g>`;
}

/* Trascinamento: conta quanto giri il dito attorno al centro, quindi un tocco solo non cambia nulla.
   get(campo) dà { v, step }, set(campo, valore) lo aggiorna, end() chiude. */
export function dragDials(box, { get, set, end }) {
  let g = null;
  const where = (ev) => {
    const m = box.firstElementChild.getScreenCTM();
    return [(ev.clientX - m.e) / m.a - g.cx, (ev.clientY - m.f) / m.d - g.cy];
  };
  box.addEventListener('pointerdown', (ev) => {
    const el = ev.target.closest('[data-dial]');
    if (!el || !ev.isPrimary || ev.button || g) return;
    const { v, step } = get(el.dataset.dial);
    g = { f: el.dataset.dial, cx: +el.dataset.cx, cy: +el.dataset.cy, max: +el.dataset.max, from: v, raw: v, v, step, a: null, x: ev.clientX, y: ev.clientY, moved: false };
    const [x, y] = where(ev);
    if (Math.hypot(x, y) > 14) g.a = Math.atan2(x, -y);
    box.setPointerCapture(ev.pointerId);
  });
  box.addEventListener('pointermove', (ev) => {
    if (!g) return;
    if (!g.moved && Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 6) return;
    if (!g.moved) { g.moved = true; box.classList.add('hold'); }
    const [x, y] = where(ev);
    if (Math.hypot(x, y) < 14) { g.a = null; return; } // vicino al perno l'angolo salta
    const a = Math.atan2(x, -y);
    if (g.a !== null) {
      let da = a - g.a;
      if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
      g.raw = Math.min(g.max, Math.max(0, g.raw + ((da * 180) / Math.PI / SWEEP) * g.max));
      const v = Math.max(0, Math.round((g.from + Math.round((g.raw - g.from) / g.step) * g.step) * 100) / 100);
      if (v !== g.v && v <= g.max) { g.v = v; set(g.f, v); }
    }
    g.a = a;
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
  // Su iPhone è questo a tenere ferma la pagina mentre giri il quadrante
  box.addEventListener('touchmove', (ev) => { if (g && ev.cancelable) ev.preventDefault(); }, { passive: false });
}

const last = {}; // ultimo angolo di ogni lancetta, per farla partire da lì anche dopo un ridisegno
export function setDial(id, v, max, text, cx, cy) {
  const n = document.getElementById(`${id}-n`), t = document.getElementById(`${id}-t`);
  if (!n) return;
  const to = angle(v, max);
  if (t.textContent !== text) t.textContent = text;
  if (!n.style.transformOrigin) {
    n.style.transformOrigin = `${cx}px ${cy}px`;
    n.style.transform = `rotate(${last[id] ?? FROM}deg)`;
    n.getBoundingClientRect(); // fissa la partenza prima di muoversi
    n.classList.add('go');
  }
  n.style.transform = `rotate(${to}deg)`;
  last[id] = to;
}
