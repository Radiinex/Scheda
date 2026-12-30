// Archivio esercizi e scheda iniziale. Servono solo al primo avvio:
// dopo, valgono le modifiche fatte nell'app.
import { CATALOG } from './catalog.js';

export const MUSCLES = [
  'Petto', 'Schiena', 'Quadricipiti', 'Femorali', 'Glutei', 'Adduttori', 'Polpacci',
  'Deltoidi anteriori', 'Deltoidi laterali', 'Deltoidi posteriori', 'Trapezi', 'Bicipiti', 'Tricipiti', 'Avambracci', 'Addominali', 'Altro',
];

// Ordine dei gruppi. count: quanti esercizi hai per gruppo; a parità resta l'ordine di MUSCLES.
export const ORDERS = [['size', 'Grandi prima'], ['az', 'Alfabetico'], ['more', 'Più esercizi'], ['less', 'Meno esercizi']];
export function sortMuscles(order, count) {
  const n = (m) => count[m] || 0;
  return [...MUSCLES].sort({ az: (a, b) => a.localeCompare(b, 'it'), more: (a, b) => n(b) - n(a), less: (a, b) => n(a) - n(b) }[order] || (() => 0));
}

// Tipo di carico. `load`: i kg sono obbligatori.
export const UNITS = {
  kg: { label: 'kg', name: 'Kg totali', load: true },
  mano: { label: 'kg per mano', name: 'Kg per mano', load: true },
  uno: { label: 'kg, un manubrio', name: 'Un solo manubrio', load: true },
  corpo: { label: 'corpo libero', name: 'Corpo libero', load: false },
  elastico: { label: 'elastico', name: 'Elastico', load: false },
};

export function defaultExercises() {
  const e = (id, name, muscle, unit, step, o = {}) => ({
    id, name, muscle, unit, step,
    uni: !!o.uni, monitored: !!o.mon, note: o.note || '', alts: o.alts || [], archived: false,
  });
  const uni = true, mon = true;
  return [
    e('spinta-cavo-braccio', 'Spinta a un braccio dal cavo basso', 'Petto', 'kg', 5, { uni, mon, alts: ['spinta-elastico'] }),
    e('piegamenti-manubri', 'Piegamenti con mani sui manubri', 'Petto', 'corpo', 1, { mon, alts: ['piegamenti-rialzati'] }),
    e('spinte-panca-15', 'Spinte manubri su panca 15°, presa neutra', 'Petto', 'mano', 1.5, { mon, alts: ['floor-press'] }),
    e('floor-press', 'Floor press presa neutra', 'Petto', 'mano', 1.5, { mon }),
    e('spinta-elastico', 'Spinta in piedi con elastico', 'Petto', 'elastico', 1, { mon }),
    e('piegamenti-rialzati', 'Piegamenti con mani rialzate', 'Petto', 'corpo', 1, { mon }),
    e('iliac-pulldown', 'Iliac pulldown a un braccio', 'Schiena', 'kg', 5, { uni, mon, alts: ['pulley-triangolo', 'lat-triangolo'],
      note: "Braccio in alto e avanti, gomito verso l'anca, stop al fianco." }),
    e('pulley-larga', 'Pulley con sbarra larga, gomiti aperti', 'Schiena', 'kg', 5, { alts: ['rematore-45', 'kelso-shrug'], note: 'Gomiti larghi: lavora la parte alta della schiena.' }),
    e('rematore-braccio', 'Rematore a un braccio con manubrio', 'Schiena', 'uno', 1.5, { uni }),
    e('pulley-triangolo', 'Pulley col triangolo', 'Schiena', 'kg', 5),
    e('lat-triangolo', 'Lat machine col triangolo', 'Schiena', 'kg', 5),
    e('rematore-45', 'Rematore su panca 45°', 'Schiena', 'mano', 1.5),
    e('kelso-shrug', 'Kelso shrug su panca 45°', 'Schiena', 'mano', 1.5),
    e('squat-talloni', 'Squat con talloni rialzati', 'Quadricipiti', 'kg', 5, { alts: ['squat', 'goblet-squat'] }),
    e('reverse-nordic', 'Reverse nordic', 'Quadricipiti', 'kg', 1.5, { alts: ['sissy-squat'] }),
    e('bulgarian-split-squat', 'Bulgarian split squat, un solo manubrio', 'Quadricipiti', 'uno', 1.5, { uni }),
    e('squat', 'Squat classico', 'Quadricipiti', 'kg', 5),
    e('goblet-squat', 'Goblet squat', 'Quadricipiti', 'uno', 1.5),
    e('sissy-squat', 'Sissy squat', 'Quadricipiti', 'corpo', 1),
    e('rdl-bilanciere', 'RDL con bilanciere', 'Femorali', 'kg', 5, { alts: ['sldl', 'hip-thrust'] }),
    e('leg-curl-sdraiato', 'Leg curl sdraiato al cavo basso, una gamba', 'Femorali', 'kg', 5, { uni, alts: ['leg-curl-cavo', 'nordic-curl'],
      note: 'Pancia sulla panca, piedi verso la macchina, ginocchia appena oltre il bordo. Cavo già teso a gamba distesa, bacino fermo, discesa in 2-3 secondi.' }),
    e('leg-curl-cavo', 'Leg curl da seduto al cavo, una gamba', 'Femorali', 'kg', 5, { uni, alts: ['leg-curl-sdraiato', 'nordic-curl'],
      note: 'Serve la carrucola davanti a te, sopra il ginocchio. Coscia ferma.' }),
    e('sldl', 'SLDL', 'Femorali', 'mano', 1.5),
    e('nordic-curl', 'Nordic curl assistito con elastico', 'Femorali', 'corpo', 1),
    e('hip-thrust', 'Hip thrust con bilanciere', 'Glutei', 'kg', 5),
    e('calf-una-gamba', 'Calf a una gamba', 'Polpacci', 'kg', 1.5, { uni }),
    e('alzate-seduto', 'Alzate laterali da seduto con manubri', 'Deltoidi laterali', 'mano', 1.5, { alts: ['alzate-laterali'], note: 'Busto dritto, senza slancio.' }),
    e('alzate-cavo', 'Alzate laterali a un braccio al cavo basso', 'Deltoidi laterali', 'kg', 5, { uni, alts: ['alzate-laterali'] }),
    e('alzate-laterali', 'Alzate supportate su panca 60°', 'Deltoidi laterali', 'mano', 1.5),
    e('curl-ez', 'Curl con bilanciere EZ', 'Bicipiti', 'kg', 5, { note: 'Contro il muro e con l\'arm blaster: glutei e parte alta della schiena appoggiati, gomiti fermi.' }),
    e('curl-scott', 'Curl a un braccio su panca Scott', 'Bicipiti', 'uno', 1.5, { uni, alts: ['curl-bayesian', 'curl-arm-blaster'] }),
    e('curl-bayesian', 'Curl bayesian al cavo', 'Bicipiti', 'kg', 5),
    e('curl-arm-blaster', 'Curl con arm blaster', 'Bicipiti', 'mano', 1.5),
    e('estensione-braccio', 'Estensione tricipiti al cavo, un braccio appoggiato', 'Tricipiti', 'kg', 5, { uni, alts: ['estensione-incrociata', 'pushdown-corda'],
      note: 'Braccio appoggiato alla base della lat, sempre nello stesso punto. Si muove solo l\'avambraccio.' }),
    e('estensione-incrociata', 'Estensione tricipiti incrociata al cavo, un braccio', 'Tricipiti', 'kg', 5, { uni }),
    e('estensioni-testa', 'Estensioni sopra la testa con corda', 'Tricipiti', 'kg', 5, { mon, note: 'Carico leggero.', alts: ['pushdown-corda'] }),
    e('pushdown-corda', 'Pushdown con corda', 'Tricipiti', 'kg', 5),
    e('leg-raise-terra', 'Leg raise a terra', 'Addominali', 'corpo', 1, { alts: ['crunch-cavo'], note: 'Schiena bassa sempre a terra. Se si stacca, piega le ginocchia.' }),
    e('crunch-cavo', 'Crunch al cavo', 'Addominali', 'kg', 5, { alts: ['leg-raise-terra'], note: 'Arrotola il busto verso il bacino. Anche ferme, le braccia tengono solo la corda.' }),
  ];
}

// Tutti gli esercizi tra cui scegliere: quelli iniziali più il catalogo. Entrano nell'archivio solo quando li usi.
export const POOL = [
  ...defaultExercises(),
  ...CATALOG.map(([id, name, muscle, unit, step, uni, , , , note]) => ({ id, name, muscle, unit, step, uni: !!uni, monitored: false, note, alts: [], archived: false })),
];
const ENGLISH = new Map(CATALOG.map((r) => [r[0], r[8]]));
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Ogni parola cercata deve comparire nel nome, nel muscolo o nel nome inglese
export function matches(e, query) {
  const text = plain(`${e.name} ${e.muscle} ${ENGLISH.get(e.id) || ''} ${e.muscle === 'Addominali' ? 'abs addome core' : ''}`);
  return plain(query).split(/\s+/).every((w) => text.includes(w));
}

// Fino alla 3.2 gli scatti erano 1 e 2,5 kg. Chi li aveva lasciati così passa ai nuovi; quelli cambiati a mano restano.
const WAS_1 = ['alzate-cavo', 'curl-bayesian', 'estensione-braccio', 'estensione-incrociata', 'estensioni-testa'];
const STEPS = Object.fromEntries(defaultExercises().filter((e) => e.unit !== 'corpo' && e.unit !== 'elastico').map((e) => [e.id, e.step]));
export function newStep(id, step) {
  if (!Object.hasOwn(STEPS, id)) return step;
  return step === (STEPS[id] === 1.5 || WAS_1.includes(id) ? 1 : 2.5) ? STEPS[id] : step;
}

// Video di tecnica su YouTube: [codice, cosa cambia rispetto alla scheda].
// Si aprono solo con la rete; il link si può cambiare nell'app.
const VIDEOS = {
  'spinta-cavo-braccio': ['w6Ar00OUUkg', 'nel video il cavo è a metà altezza, tu parti dal basso'],
  'piegamenti-manubri': ['dycia0F9rp8'],
  'spinte-panca-15': ['SMO17ItT5Wc', 'tu tieni la panca a 15°'],
  'floor-press': ['oqnNivBhveM'],
  'spinta-elastico': ['WHSlwHqCO6Q'],
  'piegamenti-rialzati': ['t9TocAxv-Qk'],
  'iliac-pulldown': ['zXxb4gi7ZQA'],
  'pulley-larga': ['zkj0nekX1TQ'],
  'rematore-braccio': ['bMGrPEl9ox0'],
  'pulley-triangolo': ['XaHV_8Nbyug'],
  'lat-triangolo': ['8hzVLzu-RJk'],
  'rematore-45': ['9N-cDFWykcc'],
  'kelso-shrug': ['zX0c-WIIilk'],
  'squat-talloni': ['wTzuxyeNq3s'],
  'reverse-nordic': ['KYwFHE5Ra_k'],
  'bulgarian-split-squat': ['vEmyZZJhrdk'],
  squat: ['_vNjV8teHW0'],
  'goblet-squat': ['Xjo_fY9Hl9w'],
  'sissy-squat': ['_xyFnxfTQVI'],
  'rdl-bilanciere': ['Roe2hOnzXf4'],
  'leg-curl-sdraiato': ['Atl5qhOfJpQ', 'guarda la posizione della panca, tu lavora con una gamba alla volta'],
  'leg-curl-cavo': ['mBJXWg8ZOy0', 'tu lavora con una gamba alla volta'],
  sldl: ['uMlKNyFFOLI'],
  'nordic-curl': ['RS9yc3i69M8'],
  'hip-thrust': ['YXVzbJQ3W-A'],
  'calf-una-gamba': ['1D7s-VyLq0Y'],
  'alzate-seduto': ['yKAxVcU3nfw'],
  'alzate-cavo': ['TamcQzxCe7o'],
  'alzate-laterali': ['1EyWNNUkCdA'],
  'curl-ez': ['BvD1D0VI8Ls', 'tu stai contro il muro e con l\'arm blaster'],
  'curl-scott': ['2o7eZf_aF3A'],
  'curl-bayesian': ['VPmJ-OpCoyY'],
  'curl-arm-blaster': ['CKGwyDPCZys'],
  'estensione-braccio': ['V6uVYGlpz8E', 'tu tieni il braccio appoggiato'],
  'estensione-incrociata': ['o4upZfBovtk'],
  'estensioni-testa': ['jioCqlKKrJc'],
  'pushdown-corda': ['vPeQu_L-1n0'],
  'leg-raise-terra': ['SuIxXbKnwx4'],
  'crunch-cavo': ['kc0PRn372lo'],
};
for (const r of CATALOG) if (r[6]) VIDEOS[r[0]] = r[7] ? [r[6], r[7]] : [r[6]];
export const defaultVideo = (id) => (Object.hasOwn(VIDEOS, id) ? `https://www.youtube.com/watch?v=${VIDEOS[id][0]}` : '');
// `video` manca: vale quello predefinito. Vuoto: nessun video.
export const videoOf = (e) => (e ? e.video ?? defaultVideo(e.id) : '');
export const videoTip = (e) => (e && e.video === undefined && Object.hasOwn(VIDEOS, e.id) && VIDEOS[e.id][1]) || '';
export const isVideoUrl = (v) => /^https:\/\/[^\s"'<>]+$/.test(v);

// Pausa tra un lato e l'altro, in secondi: uguale al recupero a serie finita, se nell'esercizio non ne scegli una.
// PAUSE serve solo dove il recupero è 0.
export const PAUSE = 60;
export const pauseOf = (e, rest) => (e?.uni ? e.pause ?? (rest || PAUSE) : 0);

// Bilanciere usato da un esercizio. `bar` sull'esercizio vale più di questo elenco; vuoto: nessuno.
export const BARS = { big: 'Bilanciere grande', ez: 'Bilanciere EZ' };
export const SIZES = [25, 20, 15, 10, 5, 2.5, 1.25];
const BIG_BAR = ['squat-talloni', 'squat', 'rdl-bilanciere', 'hip-thrust', 'panca-piana', 'panca-inclinata', 'panca-declinata',
  'rematore-bilanciere', 'glute-bridge', 'military-press', 'scrollate-bilanciere', 'curl-bilanciere'];
const EZ_BAR = ['curl-ez', 'french-press', 'curl-inverso'];
export const defaultBar = (id) => (BIG_BAR.includes(id) ? 'big' : EZ_BAR.includes(id) ? 'ez' : '');
export const barOf = (e) => (e?.unit === 'kg' ? e.bar ?? defaultBar(e.id) : '');

export function defaultPlan() {
  let n = 0;
  // early: cosa cambia nelle prime settimane del blocco (serie o esercizio)
  const x = (exId, sets, min, max, kg = null, early = null) => ({ slotId: `d${++n}`, exId, sets, min, max, kg, early });
  const b = (rest, ...items) => ({ rest, items });
  const w = (id, name, type, warmup, ...blocks) => ({ id, name, type, warmup, archived: false, blocks });
  const warm = 'Extrarotazioni con elastico 2 × 12–15';
  return [
    w('upper-a', 'Upper A', 'upper', warm,
      b(60, x('spinta-cavo-braccio', 3, 10, 15)),
      b(60, x('iliac-pulldown', 4, 8, 12, 20)),
      b(60, x('piegamenti-manubri', 3, 8, 15), x('curl-ez', 3, 8, 12)),
      b(60, x('estensione-braccio', 2, 8, 12))),
    w('lower-a', 'Lower A', 'lower', '',
      b(180, x('squat-talloni', 3, 5, 8, 80)),
      b(180, x('rdl-bilanciere', 3, 6, 10, 65)),
      b(60, x('reverse-nordic', 2, 8, 12), x('calf-una-gamba', 3, 8, 12, 30)),
      b(90, x('alzate-seduto', 3, 8, 12, 6)),
      b(60, x('leg-raise-terra', 3, 10, 15))),
    w('upper-b', 'Upper B', 'upper', warm,
      b(60, x('spinte-panca-15', 3, 8, 12, 18), x('pulley-larga', 3, 8, 12)),
      b(60, x('rematore-braccio', 4, 6, 10)),
      b(60, x('alzate-cavo', 3, 8, 12)),
      b(60, x('curl-scott', 2, 8, 12), x('estensioni-testa', 2, 10, 15, null, { until: 2, exId: 'pushdown-corda', sets: null }))),
    w('lower-b', 'Lower B', 'lower', '',
      b(120, x('bulgarian-split-squat', 3, 8, 12, 12)),
      b(60, x('leg-curl-sdraiato', 3, 8, 12)),
      b(180, x('hip-thrust', 2, 6, 10, 70)),
      b(60, x('calf-una-gamba', 3, 8, 12, 30, { until: 2, exId: null, sets: 2 })),
      b(60, x('crunch-cavo', 3, 10, 15))),
  ];
}
// Per chi ha già le sue schede: gli addominali si propongono a fine Lower, uno per seduta.
// Vuoto se ci sono già o se non ci sono sedute Lower.
export const ABS = ['leg-raise-terra', 'crunch-cavo'];
export function absProposal(plan, exercises) {
  const abs = new Set([...exercises, ...POOL].filter((e) => e.muscle === 'Addominali').map((e) => e.id));
  const on = plan.filter((w) => !w.archived);
  if (on.some((w) => w.blocks.some((b) => b.items.some((i) => abs.has(i.exId))))) return [];
  return on.filter((w) => w.type === 'lower' && w.blocks.length).slice(0, 2).map((w, k) => ({ id: w.id, name: w.name, exId: ABS[k], sets: 3, min: 10, max: 15, rest: 60 }));
}

// Con la pausa tra i lati, ogni braccio o gamba riposa già a lungo: a serie finita bastano 60 secondi.
// Restano fuori le coppie, i recuperi oltre 90 secondi e gli esercizi per quadricipiti e glutei, più pesanti.
export function restProposal(plan, exercises) {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  return plan.filter((w) => !w.archived).flatMap((w) => w.blocks.flatMap((b, i) => {
    const e = b.items.length === 1 && byId.get(b.items[0].exId);
    return e && pauseOf(e, b.rest) >= 30 && b.rest > 60 && b.rest <= 90 && !['Quadricipiti', 'Glutei'].includes(e.muscle)
      ? [{ id: w.id, b: i, exId: e.id, save: (b.rest - 60) * b.items[0].sets * (e.pause === undefined ? 2 : 1) }] : [];
  }));
}

// Una serie in più ai muscoli che, con 4 sedute in CYCLE giorni, ne farebbero poche. Dall'ultimo esercizio della scheda.
export const CYCLE = 9;
const WANT = { Femorali: 7, Polpacci: 7, 'Deltoidi laterali': 8 };
export function setsProposal(plan, exercises) {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const slots = plan.filter((w) => !w.archived).flatMap((w) => w.blocks.flatMap((b) => b.items)).reverse();
  return Object.entries(WANT).flatMap(([m, want]) => {
    const l = slots.filter((s) => byId.get(s.exId)?.muscle === m), n = want - l.reduce((t, s) => t + s.sets, 0);
    return l.length && n > 0 ? l.filter((s) => s.sets < 4).slice(0, n).map((s) => ({ slotId: s.slotId, exId: s.exId })) : [];
  });
}
