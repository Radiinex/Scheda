// Archivio IndexedDB. Per cambiare struttura: alza SCHEMA in logic.js e aggiungi
// un passo in STEPS. La migrazione gira in una sola transazione: se fallisce,
// i dati restano com'erano. Non cancellare mai gli archivi esistenti.
import { SCHEMA, migrate } from './logic.js';

const NAME = 'allenamenti-dati';
const KV = ['plan', 'exercises', 'settings', 'block', 'timer', 'ask'];
const ALL = ['kv', 'sessions', 'body', 'foods', 'diary'];
let opening = null;

const readAll = (tx) => {
  const kv = tx.objectStore('kv');
  return {
    ...Object.fromEntries(KV.map((k) => [k, kv.get(k)])),
    sessions: tx.objectStore('sessions').getAll(),
    foods: tx.objectStore('foods').getAll(),
    diary: tx.objectStore('diary').getAll(),
    body: tx.objectStore('body').getAll(),
  };
};
const results = (r) => Object.fromEntries(Object.entries(r).map(([k, q]) => [k, q.result]));

function upgrade(db, tx, from) {
  if (from < 3) { // alimenti e diario dei pasti
    db.createObjectStore('foods', { keyPath: 'id' });
    db.createObjectStore('diary', { keyPath: 'id' });
  }
  if (from < 1) {
    db.createObjectStore('kv');
    db.createObjectStore('sessions', { keyPath: 'id' });
    db.createObjectStore('body', { keyPath: 'date' });
    return;
  }
  const r = readAll(tx);
  r.body.onsuccess = () => { // ultima lettura: le altre sono già pronte
    try {
      const old = results(r);
      if (!old.plan) return; // archivio mai usato
      const d = migrate(old, from), kv = tx.objectStore('kv');
      kv.put(old, `copia-prima-di-v${SCHEMA}`); // copia di sicurezza dei dati originali
      for (const k of ['plan', 'exercises', 'settings', 'block']) kv.put(d[k], k);
      d.sessions.forEach((s) => tx.objectStore('sessions').put(s));
    } catch (e) { console.error('Migrazione annullata', e); tx.abort(); }
  };
}

function open() {
  opening ??= new Promise((ok, ko) => {
    const r = indexedDB.open(NAME, SCHEMA);
    r.onupgradeneeded = (e) => upgrade(r.result, r.transaction, e.oldVersion);
    r.onsuccess = () => {
      r.result.onclose = () => { opening = null; };
      r.result.onversionchange = () => { r.result.close(); opening = null; };
      ok(r.result);
    };
    r.onerror = () => { opening = null; ko(r.error); };
  });
  return opening;
}

// iOS può chiudere la connessione mentre l'app è in secondo piano: si riapre e si riprova una volta.
async function run(stores, mode, work) {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise((ok, ko) => {
        const tx = db.transaction(stores, mode, { durability: 'strict' });
        const result = work(tx);
        tx.oncomplete = () => ok(result);
        tx.onerror = () => ko(tx.error);
        tx.onabort = () => ko(tx.error || new Error('Scrittura annullata'));
      });
    } catch (e) {
      opening = null;
      if (attempt || e?.name === 'QuotaExceededError') throw e;
    }
  }
}

export const load = async () => results(await run(ALL, 'readonly', readAll));

// Copia subito: ciò che si salva è lo stato di adesso, anche se si deve riprovare.
export const setKv = (values) => {
  const copy = structuredClone(values);
  return run(['kv'], 'readwrite', (tx) => { for (const k in copy) tx.objectStore('kv').put(copy[k], k); });
};
export const put = (store, value) => {
  const copy = structuredClone(value);
  return run([store], 'readwrite', (tx) => { tx.objectStore(store).put(copy); });
};
// Più archivi insieme: { foods: [...], diary: [...] }
export const putAll = (values) => {
  const copy = structuredClone(values);
  return run(Object.keys(copy), 'readwrite', (tx) => { for (const k in copy) copy[k].forEach((x) => tx.objectStore(k).put(x)); });
};
export const del = (store, key) => run([store], 'readwrite', (tx) => { tx.objectStore(store).delete(key); });
export const clearAll = () => run(ALL, 'readwrite', (tx) => ALL.forEach((s) => tx.objectStore(s).clear()));

// Tutto in una sola transazione: se qualcosa fallisce, i dati restano com'erano.
export const importAll = (d, replace) =>
  run(ALL, 'readwrite', (tx) => {
    const kv = tx.objectStore('kv'), se = tx.objectStore('sessions'), bo = tx.objectStore('body'), fo = tx.objectStore('foods'), di = tx.objectStore('diary');
    if (replace) {
      se.clear(); bo.clear(); fo.clear(); di.clear(); kv.delete('timer'); kv.delete('ask');
      for (const k of ['plan', 'settings', 'block']) kv.put(d[k], k);
    }
    kv.put(d.exercises, 'exercises');
    d.sessions.forEach((s) => se.put(s));
    d.body.forEach((b) => bo.put(b));
    d.foods.forEach((x) => fo.put(x));
    d.diary.forEach((x) => di.put(x));
  });
