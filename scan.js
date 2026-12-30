// Lettore di codici a barre EAN-13, EAN-8 e UPC-A. Safari non ne ha uno suo, quindi si legge l'immagine riga per riga.

/* ---------- Dai pixel alle barre ---------- */

// Larghezza dei quattro tratti di ogni cifra, in moduli. Le cifre "G" sono le stesse al contrario.
const DIGITS = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map((s) => [...s].map(Number));
const FLIPPED = DIGITS.map((d) => [...d].reverse());
// Quali cifre a sinistra sono "G" (1): da qui si ricava la prima cifra, che non ha barre
const FIRST = ['000000', '001011', '001101', '001110', '010011', '011001', '011100', '010101', '010110', '011010'];

export function validEan(code) {
  if (!/^(\d{8}|\d{12,13})$/.test(code)) return false;
  const d = [...code].map(Number), last = d.pop();
  return (10 - (d.reverse().reduce((t, n, i) => t + n * (i % 2 ? 1 : 3), 0) % 10)) % 10 === last;
}

// Confini tra chiaro e scuro: a metà fra un massimo e il minimo vicino, così regge sfocatura e ombre
function edges(row, soft) {
  const n = row.length, v = new Float32Array(n);
  let lo = 255, hi = 0;
  for (let i = 0; i < n; i++) {
    v[i] = soft ? (row[Math.max(0, i - 1)] + 2 * row[i] + row[Math.min(n - 1, i + 1)]) / 4 : row[i];
    if (v[i] < lo) lo = v[i];
    if (v[i] > hi) hi = v[i];
  }
  if (hi - lo < 24) return null;
  const min = Math.max(8, (hi - lo) * 0.12), peaks = [];
  let dir = 0, top = 0, low = 0;
  for (let i = 1; i < n; i++) {
    if (v[i] > v[top]) top = i;
    if (v[i] < v[low]) low = i;
    if (dir >= 0 && v[top] - v[i] > min) { peaks.push(top); dir = -1; low = i; } else if (dir <= 0 && v[i] - v[low] > min) { peaks.push(low); dir = 1; top = i; }
  }
  if (dir) peaks.push(dir > 0 ? top : low);
  const at = [];
  for (let k = 1; k < peaks.length; k++) {
    const a = peaks[k - 1], b = peaks[k], mid = (v[a] + v[b]) / 2, down = v[a] > v[b];
    let i = a;
    while (i < b && (down ? v[i + 1] > mid : v[i + 1] < mid)) i++;
    at.push(i + (v[i] - mid) / (v[i] - v[i + 1] || 1));
  }
  return peaks.length > 1 ? { at, dark: v[peaks[0]] > v[peaks[1]] } : null; // dark: il primo tratto è una barra
}

function digit(w, i, both) {
  const sum = w[i] + w[i + 1] + w[i + 2] + w[i + 3];
  let best = 9, second = 9, n = 0, g = 0;
  for (let k = 0; k < (both ? 20 : 10); k++) {
    const p = k < 10 ? DIGITS[k] : FLIPPED[k - 10];
    let e = 0;
    for (let j = 0; j < 4; j++) e += Math.abs((w[i + j] * 7) / sum - p[j]);
    if (e < best) { second = best; best = e; n = k % 10; g = k > 9 ? 1 : 0; } else if (e < second) second = e;
  }
  return best < 1.7 && second - best > 0.15 ? { n, g, sum } : null;
}

// i: prima barra del codice. half: cifre per metà, 6 oppure 4
function read(w, i, half) {
  const runs = 11 + half * 8, mods = 11 + half * 14;
  if (i + runs > w.length) return null;
  let total = 0;
  for (let k = 0; k < runs; k++) total += w[i + k];
  const m = total / mods, mid = i + 3 + half * 4, end = mid + 5 + half * 4, ok = (k) => w[k] > m * 0.35 && w[k] < m * 2;
  if ((i > 0 && w[i - 1] < m * 4) || (i + runs < w.length && w[i + runs] < m * 4)) return null; // serve il margine bianco
  for (const k of [i, i + 1, i + 2, mid, mid + 1, mid + 2, mid + 3, mid + 4, end, end + 1, end + 2]) if (!ok(k)) return null;
  let code = '', kind = '';
  for (let k = 0; k < half * 2; k++) {
    const d = digit(w, k < half ? i + 3 + k * 4 : mid + 5 + (k - half) * 4, half === 6 && k < half);
    if (!d || Math.abs(d.sum / m - 7) > 1.3) return null;
    code += d.n;
    if (k < half) kind += d.g;
  }
  if (half === 6) {
    const f = FIRST.indexOf(kind);
    if (f < 0) return null;
    code = f + code;
  }
  return validEan(code) ? code : null;
}

// Prima attenuando il rumore, poi com'è: con barre sottilissime attenuare le cancella
export const readRow = (row) => decode(edges(row, true)) || decode(edges(row, false));
function decode(e) {
  if (!e || e.at.length < 44) return null;
  const w = e.at.slice(1).map((x, k) => x - e.at[k]);
  for (const [list, dark] of [[w, e.dark ? 0 : 1], [[...w].reverse(), (e.dark ? 0 : 1) ^ ((w.length - 1) % 2)]]) {
    for (const half of [6, 4]) for (let i = dark; i + 11 + half * 8 <= list.length; i += 2) { const c = read(list, i, half); if (c) return c; }
  }
  return null;
}

// Legge molte righe, anche in verticale. Restituisce { codice: quante righe lo confermano }
export function readImage({ data, width: w, height: h }, lines = 26) {
  const grey = (i) => (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8, found = {};
  for (const turn of [false, true]) {
    const len = turn ? h : w, across = turn ? w : h, a = turn ? w * 4 : 4, b = turn ? 4 : w * 4;
    for (let k = 0; k < lines; k++) {
      const y = Math.min(across - 2, Math.max(1, Math.round(((k + 0.5) / lines) * across))), row = new Float32Array(len);
      for (let x = 0; x < len; x++) { const p = y * b + x * a; row[x] = (grey(p - b) + grey(p) + grey(p + b)) / 3; }
      const c = readRow(row);
      if (c) found[c] = (found[c] || 0) + 1;
    }
    if (Object.keys(found).length) break;
  }
  return found;
}
// Un codice corto si confonde più facilmente: servono più conferme
const sure = (votes) => {
  const [a, b] = Object.entries(votes).sort((x, y) => y[1] - x[1]);
  return a && a[1] >= (a[0].length === 8 ? 6 : 3) && (!b || a[1] > b[1] * 2) ? a[0] : null;
};

/* ---------- Foto e fotocamera ---------- */

const canvas = globalThis.document?.createElement('canvas');
function grab(src, sx, sy, sw, sh, max) {
  const k = Math.min(1, max / Math.max(sw, sh)), g = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = Math.round(sw * k);
  canvas.height = Math.round(sh * k);
  g.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return g.getImageData(0, 0, canvas.width, canvas.height);
}
export async function scanPhoto(file) {
  const img = await createImageBitmap(file), votes = {};
  for (const max of [1600, 1000, 2600]) {
    for (const [c, n] of Object.entries(readImage(grab(img, 0, 0, img.width, img.height, max), 60))) votes[c] = (votes[c] || 0) + n;
    if (sure(votes)) break;
  }
  return sure(votes);
}

let stream = null, turn = 0;
export function stopCamera() {
  turn++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}
// Accende la fotocamera nel riquadro e chiama found(codice) una volta sola. Restituisce il tasto della luce, se c'è.
export async function startCamera(video, found) {
  stopCamera();
  const me = turn;
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  if (me !== turn) { s.getTracks().forEach((t) => t.stop()); return null; } // chiuso mentre si accendeva
  stream = s;
  video.srcObject = s;
  await video.play();
  const track = s.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
  // Con un po' di zoom si sta più lontani e la fotocamera mette a fuoco
  if (caps.zoom?.max >= 2 && caps.zoom.min <= 2) track.applyConstraints({ advanced: [{ zoom: 2 }] }).catch(() => {});
  let votes = {}, since = Date.now();
  const look = () => {
    if (me !== turn) return;
    if (video.videoWidth) {
      if (Date.now() - since > 2500) { votes = {}; since = Date.now(); }
      const vw = video.videoWidth, vh = video.videoHeight, k = Math.max(video.clientWidth / vw, video.clientHeight / vh) || 1;
      const sw = Math.min(vw, video.clientWidth / k), sh = Math.min(vh, video.clientHeight / k); // solo ciò che si vede
      for (const [c, n] of Object.entries(readImage(grab(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 1280)))) votes[c] = (votes[c] || 0) + n;
      const code = sure(votes);
      if (code) { stopCamera(); found(code); return; }
    }
    setTimeout(look, 90);
  };
  look();
  return caps.torch ? (on) => track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}) : null;
}
