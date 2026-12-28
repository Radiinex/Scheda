// Grafico a linee in SVG, senza librerie. Trascinando il dito si leggono i valori.
import { fmt } from './logic.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text !== undefined) n.textContent = text;
  return n;
};
const dShort = (t) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const dLong = (t) => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function ticks(lo, hi, n = 4) {
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const a = Math.floor(lo / step) * step;
  const out = [];
  for (let v = a; v < hi + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

// series: [{ name, slot: 1..3, dots: bool, line: bool, points: [{x, y}] }]
export function lineChart(host, { series, unit, label }) {
  host.replaceChildren();
  const all = series.flatMap((s) => s.points);
  const W = Math.max(280, host.clientWidth), H = 230;
  const m = { t: 14, r: 46, b: 26, l: 42 };

  let lo = Math.min(...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y));
  if (lo === hi) { const d = Math.max(1, Math.abs(lo) * 0.05); lo = Math.max(0, lo - d); hi += d; }
  const ys = ticks(lo, hi);
  lo = ys[0]; hi = ys[ys.length - 1];
  let x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x));
  const single = x0 === x1;
  if (single) { x0 -= 864e5; x1 += 864e5; }
  const X = (t) => m.l + ((t - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - lo) / (hi - lo)) * (H - m.t - m.b);

  const read = document.createElement('p');
  read.className = 'chart-read';
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': label });

  for (const v of ys) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'grid' }));
    svg.append(el('text', { x: m.l - 7, y: Y(v) + 4, class: 'tick', 'text-anchor': 'end' }, fmt(v)));
  }
  const xt = single ? [all[0].x] : W > 520 ? [0, 1 / 3, 2 / 3, 1] .map((k) => x0 + k * (x1 - x0)) : [x0, (x0 + x1) / 2, x1];
  const labels = xt.map(dShort);
  xt.forEach((t, i) => {
    if (i && labels[i] === labels[i - 1]) return;
    const anchor = single || (i && i < xt.length - 1) ? 'middle' : i ? 'end' : 'start';
    svg.append(el('text', { x: X(t), y: H - 7, class: 'tick', 'text-anchor': anchor }, labels[i]));
  });

  const ends = [];
  for (const s of series) {
    if (!s.points.length) continue;
    const g = el('g', { class: `serie s${s.slot}${s.faint ? ' faint' : ''}` });
    if (s.line !== false && s.points.length > 1) {
      g.append(el('path', { d: s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('') }));
    }
    if (s.dots !== false && s.points.length <= (s.faint ? 120 : 30)) {
      s.points.forEach((p) => g.append(el('circle', { cx: X(p.x), cy: Y(p.y), r: s.faint ? 3 : 4 })));
    }
    svg.append(g);
    const last = s.points[s.points.length - 1];
    if (!s.faint) ends.push({ y: Y(last.y), x: X(last.x), t: fmt(last.y, 1) });
  }
  // Etichetta dell'ultimo valore; se due si toccano, si distanziano
  ends.sort((a, b) => a.y - b.y).forEach((e, i) => {
    e.ly = i ? Math.max(e.y, ends[i - 1].ly + 14) : e.y;
    svg.append(el('text', { x: e.x + 9, y: e.ly + 4, class: 'end' }, e.t));
  });

  const cross = el('line', { y1: m.t, y2: H - m.b, class: 'cross', visibility: 'hidden' });
  svg.append(cross);

  const xs = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
  const show = (t, line) => {
    const parts = series
      .map((s) => ({ s, p: s.points.find((p) => p.x === t) }))
      .filter((o) => o.p)
      .map(({ s, p }) => `${series.length > 1 ? `${s.name} ` : ''}${fmt(p.y, 1)} ${unit}`);
    read.replaceChildren(Object.assign(document.createElement('strong'), { textContent: parts.join(' · ') }),
      document.createTextNode(` ${dLong(t)}`));
    cross.setAttribute('x1', X(t));
    cross.setAttribute('x2', X(t));
    cross.setAttribute('visibility', line ? 'visible' : 'hidden');
  };
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    show(xs.reduce((a, b) => (Math.abs(X(b) - px) < Math.abs(X(a) - px) ? b : a)), true);
  };
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointermove', move);
  show(xs[xs.length - 1], false);

  host.append(read);
  if (series.length > 1) {
    const lg = document.createElement('ul');
    lg.className = 'legend';
    for (const s of series) {
      const li = document.createElement('li');
      li.className = `s${s.slot}${s.faint ? ' faint' : ''}`;
      li.textContent = s.name;
      lg.append(li);
    }
    host.append(lg);
  }
  host.append(svg);
}
