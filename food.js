// Calcoli del diario dei pasti: nessun accesso a pagina o archivio.
// Alimento: { id, name, brand, code, per: 'g' | 'ml' | 'pz', portion, n: valori per 100 g/ml o per porzione, src, used, count, last }
// Voce del diario: { id, date, meal, foodId, name, brand, per, qty, n, at }. I valori sono copiati: correggere un alimento non cambia i giorni passati.

export const MEALS = ['Colazione', 'Spuntino 1', 'Pranzo', 'Spuntino 2', 'Cena'];
// Nell'ordine delle etichette italiane
export const NUTRIENTS = [
  ['kcal', 'Calorie', 'kcal'], ['fat', 'Grassi', 'g'], ['sat', 'di cui saturi', 'g'], ['carbs', 'Carboidrati', 'g'],
  ['sugars', 'di cui zuccheri', 'g'], ['fiber', 'Fibre', 'g'], ['protein', 'Proteine', 'g'], ['salt', 'Sale', 'g'],
];
export const FIELDS = NUTRIENTS.map(([f]) => f);
export const MACROS = [['protein', 'Proteine'], ['carbs', 'Carboidrati'], ['fat', 'Grassi']];
export const limit = (field, per) => (field === 'kcal' ? (per === 'pz' ? 5000 : 1000) : per === 'pz' ? 1000 : 100);

const r1 = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
export const mealAt = (h) => (h < 10.5 ? 0 : h < 12 ? 1 : h < 15.5 ? 2 : h < 18.5 ? 3 : 4);

export const scaled = (x, field, qty = x.qty) => (x.n[field] === null || x.n[field] === undefined ? null : (x.n[field] * qty) / (x.per === 'pz' ? 1 : 100));
export function totals(list) {
  const t = Object.fromEntries(FIELDS.map((f) => [f, 0]));
  let missing = 0; // voci senza tutti i macro
  for (const x of list) {
    FIELDS.forEach((f) => { t[f] += scaled(x, f) ?? 0; });
    if (MACROS.some(([f]) => scaled(x, f) === null)) missing++;
  }
  return { ...t, missing };
}

// Calorie calcolate dai macro. Se quelle scritte sono molto diverse, probabilmente c'è un errore.
export const energy = (n) => 4 * (n.protein || 0) + 4 * (n.carbs || 0) + 9 * (n.fat || 0) + 2 * (n.fiber || 0);
export const odd = (n) => MACROS.every(([f]) => n[f] !== null) && Math.abs(n.kcal - energy(n)) > Math.max(40, n.kcal * 0.3);

/* ---------- Codici a barre ---------- */

export const cleanCode = (s) => { const c = String(s ?? '').replace(/\D/g, ''); return c.length === 12 ? `0${c}` : c; };
// Etichette del banco (iniziano con 2): le ultime cifre sono peso o prezzo e cambiano ogni volta
export const byWeight = (code) => code.length === 13 && code[0] === '2';
export const sameCode = (a, b) => !!a && !!b && (byWeight(a) && byWeight(b) ? a.slice(0, 7) === b.slice(0, 7) : a === b);

/* ---------- Ricerca ---------- */

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function find(foods, q, max = 40) {
  const words = plain(q).split(/[^a-z0-9%]+/).filter(Boolean);
  if (!words.length) return [];
  return foods.map((f) => {
    const name = plain(f.name), all = `${name} ${plain(f.brand || '')}`;
    return words.every((w) => all.includes(w)) ? [(name.startsWith(words[0]) ? 0 : 2) - Math.min(1, (f.count || 0) / 10) + name.length / 200, f] : null;
  }).filter(Boolean).sort((a, b) => a[0] - b[0]).slice(0, max).map((x) => x[1]);
}

/* ---------- Open Food Facts ---------- */

export const OFF_FIELDS = 'code,product_name,product_name_it,brands,quantity,product_quantity_unit,serving_quantity,nutriments';
const text = (v) => (typeof v === 'string' ? v.trim() : '');
export function fromOff(p) {
  const u = p.nutriments || {}, code = cleanCode(p.code);
  const get = (k, f) => { const v = Number(u[`${k}_100g`]); return u[`${k}_100g`] === undefined || u[`${k}_100g`] === null || u[`${k}_100g`] === '' || !(v >= 0 && v <= limit(f, 'g')) ? null : r1(v, f === 'salt' ? 2 : 1); };
  const n = {
    kcal: get('energy-kcal', 'kcal'), fat: get('fat', 'fat'), sat: get('saturated-fat', 'sat'), carbs: get('carbohydrates', 'carbs'),
    sugars: get('sugars', 'sugars'), fiber: get('fiber', 'fiber'), protein: get('proteins', 'protein'), salt: get('salt', 'salt'),
  };
  const kj = Number(u['energy-kj_100g'] ?? u.energy_100g);
  if (n.kcal === null && kj >= 0 && kj <= 4184) n.kcal = Math.round(kj / 4.184);
  const brand = (Array.isArray(p.brands) ? p.brands[0] : text(p.brands).split(',')[0]) || '';
  const serving = Number(p.serving_quantity), liquid = text(p.product_quantity_unit).toLowerCase() === 'ml' || /\d\s*(ml|cl|l|lt|litri)\b/i.test(text(p.quantity));
  return {
    id: `o${code}`, name: (text(p.product_name_it) || text(p.product_name)).slice(0, 150), brand: brand.replace(/^\w\w:/, '').replace(/-/g, ' ').trim().slice(0, 80), code,
    per: liquid ? 'ml' : 'g', portion: serving > 0 && serving <= 2000 ? r1(serving) : null, n, src: 'off',
  };
}

/* ---------- Giorni ---------- */

// Nei giorni con dei pasti segnati, calorie e macro vengono dal diario e non da quello scritto a mano in Corpo
export function withMeals(body, diary) {
  const days = new Map(body.map((b) => [b.date, b])), by = new Map();
  for (const x of diary) by.set(x.date, [...(by.get(x.date) || []), x]);
  for (const [date, list] of by) {
    const t = totals(list);
    days.set(date, { kgBody: null, waist: null, ...days.get(date), date, meals: true, kcal: Math.round(t.kcal), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat) });
  }
  return [...days.values()];
}
