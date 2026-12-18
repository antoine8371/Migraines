'use strict';
// Suivi des migraines avec aura. Toutes les données restent dans le téléphone (localStorage).

const KEY = 'migraines-v1';
const MEDS = {
  apr: { name: 'Apranax', role: "Contre l'aura", color: '#8AB4F8' },
  alm: { name: 'Almotriptan', role: 'Contre le mal de tête', color: '#F0A45A' }
};
const SYMPTOMS = ['Fourmillements bras', 'Fourmillements jambes', 'Nausée'];
const TRIGGERS = ['Stress', 'Manque de sommeil', 'Sport', 'Repas sauté', 'Écrans', 'Alcool', 'Lumière forte', 'Météo', 'Autre'];
const WEEK_LIMIT = 2; // consigne du neurologue, par médicament
const WEEK_MAX = 3;   // 1 dose supplémentaire tolérée si nécessaire
const LOW_STOCK = 4;  // 2 semaines au maximum autorisé
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

// ---------- Données ----------
function emptyDb() { return { crises: [], stock: { apr: 0, alm: 0 }, box: { apr: 15, alm: 12 }, log: [] }; }
function validDb(d) {
  return d && Array.isArray(d.crises) && d.stock && Number.isFinite(d.stock.apr) && Number.isFinite(d.stock.alm) && Array.isArray(d.log);
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (validDb(d)) return { ...emptyDb(), ...d };
  } catch (e) { /* données illisibles : on repart de zéro sans écraser */ }
  return emptyDb();
}
let db = load();
function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// ---------- Outils dates ----------
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function weekStart(s) { const d = parse(s); return addDays(s, -((d.getDay() + 6) % 7)); }
function fmtDay(s) { const d = parse(s); return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
function fmtLong(s) { const d = parse(s); return fmtDay(s) + ' ' + d.getFullYear(); }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sorted = () => [...db.crises].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
const between = (from, to) => db.crises.filter((c) => c.date >= from && c.date <= to);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function weekCount(med, date, excludeId) {
  const ws = weekStart(date), we = addDays(ws, 6);
  return db.crises.filter((c) => c.id !== excludeId && c[med].taken && c.date >= ws && c.date <= we).length;
}
function medsText(c) {
  const t = Object.keys(MEDS).filter((k) => c[k].taken).map((k) => MEDS[k].name + (c[k].time ? ' à ' + c[k].time : ''));
  return t.length ? t.join(' · ') : 'Aucun';
}
function stats(list) {
  const n = list.length;
  const tally = (arr) => { const t = {}; arr.forEach((x) => { t[x] = (t[x] || 0) + 1; }); return Object.entries(t).sort((a, b) => b[1] - a[1]); };
  return {
    n,
    apr: list.filter((c) => c.apr.taken).length,
    alm: list.filter((c) => c.alm.taken).length,
    avg: n ? (list.reduce((a, c) => a + c.intensity, 0) / n).toFixed(1).replace('.', ',') : '–',
    triggers: tally(list.flatMap((c) => c.triggers)),
    symptoms: tally(list.flatMap((c) => c.symptoms))
  };
}

// ---------- État de l'interface ----------
let tab = 'crise';
let draft = newDraft();
let cal = { view: 'month', ref: today(), sel: null };
let res = { year: new Date().getFullYear(), month: new Date().getMonth(), open: null };
let exp = { period: 'month', from: '', to: today(), format: 'pdf', summary: true, list: true, chart: true };

function newDraft() {
  return { id: null, date: today(), time: nowTime(), intensity: 5, apr: { taken: false, time: '' }, alm: { taken: false, time: '' }, symptoms: [], triggers: [], note: '' };
}

const ICONS = {
  crise: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  res: '<path d="M5 20V12M12 20V5M19 20v-9"/>',
  stock: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M7 8V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v3M12 11v6M9 14h6"/>',
  export: '<path d="M12 15V3M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>'
};
const svg = (p, s = 24) => '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const CHEV_L = svg('<path d="M15 6l-6 6 6 6"/>', 20), CHEV_R = svg('<path d="M9 6l6 6-6 6"/>', 20);

function renderNav() {
  const tabs = [['crise', 'Nouvelle crise'], ['cal', 'Calendrier'], ['res', 'Résumé'], ['stock', 'Stock'], ['export', 'Export']];
  document.getElementById('nav').innerHTML = tabs.map(([id, l]) =>
    '<button type="button" data-act="tab" data-v="' + id + '"' + (tab === id ? ' aria-current="page"' : '') + '>' + svg(ICONS[id]) + l + '</button>').join('');
}

// ---------- Écran : nouvelle crise ----------
function counterHtml(k) {
  const n = weekCount(k, draft.date, draft.id) + (draft[k].taken ? 1 : 0);
  const m = MEDS[k];
  let cls = '', status = 'Dans la limite', color = 'var(--muted)', numColor = m.color;
  if (n === WEEK_LIMIT) { cls = 'warn'; status = 'Limite atteinte · 1 dose supplémentaire possible si nécessaire'; color = 'var(--text)'; }
  if (n === WEEK_MAX) { cls = 'over'; status = 'Dose supplémentaire utilisée · plus aucune cette semaine'; color = numColor = 'var(--red)'; }
  if (n > WEEK_MAX) { cls = 'over'; status = 'Maximum de ' + WEEK_MAX + ' doses dépassé · à signaler au neurologue'; color = numColor = 'var(--red)'; }
  const pips = [1, 2, 3].map((i) => '<i style="' + (i <= n ? 'background:' + m.color + ';border-color:' + m.color : '') + '"></i>').join('');
  return '<div class="counter ' + cls + '"><div class="row"><span class="row" style="width:116px;gap:8px;font-weight:600"><span class="dot" style="background:' + m.color + '"></span>' + m.name + '</span>' +
    '<span class="gauge" aria-hidden="true">' + pips + '</span><span style="margin-left:auto;font-size:17px;font-weight:700;color:' + numColor + '">' + n + ' / ' + WEEK_LIMIT + '</span></div>' +
    '<span style="font-size:12px;color:' + color + '">' + status + '</span></div>';
}

function renderCrise() {
  const d = draft, ws = weekStart(d.date);
  const prev = d.id ? db.crises.find((c) => c.id === d.id) : null;
  const medCard = (k) => {
    const m = MEDS[k], on = d[k].taken;
    const already = prev && prev[k].taken;
    const after = db.stock[k] - (on && !already ? 1 : 0) + (!on && already ? 1 : 0);
    return '<div class="card"><div class="row"><span class="dot" style="background:' + m.color + '"></span>' +
      '<span style="flex:1;display:flex;flex-direction:column;gap:2px"><b style="font-weight:600">' + m.name + '</b><span class="sub">' + m.role + '</span></span>' +
      '<button type="button" class="switch" data-act="med" data-v="' + k + '" aria-label="' + m.name + ' pris" aria-pressed="' + on + '" style="' + (on ? 'background:' + m.color : '') + '"><span></span></button></div>' +
      (on ? '<label class="between" style="border-top:1px solid var(--line);padding-top:12px;font-size:14px;color:var(--muted);align-items:center">Heure de prise<input type="time" data-field="' + k + '.time" value="' + esc(d[k].time) + '" style="width:130px;height:40px;background:var(--bg)"></label>' +
        '<span class="sub">Stock : ' + db.stock[k] + ' → <b style="color:var(--text)">' + Math.max(0, after) + ' comprimé' + (after > 1 ? 's' : '') + '</b> après enregistrement</span>' : '') +
      '</div>';
  };
  const chips = (list, key) => list.map((x) => '<button type="button" class="chip" data-act="chip" data-k="' + key + '" data-v="' + esc(x) + '" aria-pressed="' + d[key].includes(x) + '">' + esc(x) + '</button>').join('');
  return '<div><p class="sub">' + cap(fmtLong(today())) + '</p><h1>' + (d.id ? 'Modifier la crise' : 'Nouvelle crise') + '</h1></div>' +
    '<section class="card" aria-label="Doses de la semaine"><div class="between"><h2>Doses cette semaine</h2><span class="sub" style="font-size:12px">' + fmtDay(ws) + ' – ' + fmtDay(addDays(ws, 6)) + '</span></div>' +
    counterHtml('apr') + counterHtml('alm') + '</section>' +
    '<div class="grid2"><label class="field">Date<input type="date" data-field="date" value="' + esc(d.date) + '" max="' + today() + '"></label>' +
    '<label class="field">Début de l\'aura<input type="time" data-field="time" value="' + esc(d.time) + '"></label></div>' +
    '<div class="section"><div class="between"><h2>Intensité de la douleur</h2><b style="font-size:22px;color:var(--alm)">' + d.intensity + '<span class="sub" style="font-size:14px">/10</span></b></div>' +
    '<div class="levels">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => '<button type="button" data-act="level" data-v="' + n + '" aria-label="Intensité ' + n + '" class="' + (n <= d.intensity ? 'on' : '') + '">' + n + '</button>').join('') + '</div>' +
    '<div class="between sub" style="font-size:12px"><span>Légère</span><span>Insupportable</span></div></div>' +
    '<div class="section"><h2>Médicaments pris</h2>' + medCard('apr') + medCard('alm') + '</div>' +
    '<div class="section"><h2>Symptômes</h2><div class="chips">' + chips(SYMPTOMS, 'symptoms') + '</div></div>' +
    '<div class="section"><h2>Déclencheur supposé</h2><div class="chips">' + chips(TRIGGERS, 'triggers') + '</div></div>' +
    '<label class="section"><h2>Note</h2><textarea data-field="note" placeholder="Contexte, durée de l\'aura, autre remarque…">' + esc(d.note) + '</textarea></label>' +
    '<button type="button" class="btn" data-act="save">' + (d.id ? 'Enregistrer les modifications' : 'Enregistrer la crise') + '</button>' +
    (d.id ? '<button type="button" class="btn ghost" data-act="cancelEdit">Annuler</button>' : '');
}

function moveStock(k, delta, label) {
  db.stock[k] = Math.max(0, db.stock[k] + delta);
  db.log.unshift({ id: uid(), at: new Date().toISOString(), med: k, delta, label });
  db.log = db.log.slice(0, 300);
}

function saveDraft() {
  const d = draft;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return toast('Indiquez une date.');
  const prev = d.id ? db.crises.find((c) => c.id === d.id) : null;
  const rec = JSON.parse(JSON.stringify({ ...d, id: d.id || uid() }));
  Object.keys(MEDS).forEach((k) => {
    if (!rec[k].taken) rec[k].time = '';
    const was = prev && prev[k].taken;
    if (rec[k].taken && !was) moveStock(k, -1, 'Crise du ' + fmtDay(rec.date));
    if (!rec[k].taken && was) moveStock(k, 1, 'Correction crise du ' + fmtDay(rec.date));
  });
  db.crises = db.crises.filter((c) => c.id !== rec.id).concat(rec);
  save();
  draft = newDraft();
  toast(prev ? 'Crise modifiée.' : 'Crise enregistrée.');
  tab = prev ? 'cal' : 'crise';
  render();
}

function deleteCrise(id) {
  const c = db.crises.find((x) => x.id === id);
  if (!c || !confirm('Supprimer la crise du ' + fmtLong(c.date) + ' ? Les comprimés pris seront remis dans le stock.')) return;
  Object.keys(MEDS).forEach((k) => { if (c[k].taken) moveStock(k, 1, 'Suppression crise du ' + fmtDay(c.date)); });
  db.crises = db.crises.filter((x) => x.id !== id);
  save(); cal.sel = null; res.open = null; toast('Crise supprimée.'); render();
}

function editCrise(id) {
  const c = db.crises.find((x) => x.id === id);
  if (!c) return;
  draft = JSON.parse(JSON.stringify(c)); tab = 'crise'; render(); window.scrollTo(0, 0);
}

// ---------- Détail d'une crise (calendrier et résumé) ----------
function crisisItem(c, open, act) {
  const short = (Object.keys(MEDS).filter((k) => c[k].taken).map((k) => MEDS[k].name).join(' + ') || 'Sans médicament') + (c.triggers.length ? ' · ' + c.triggers.join(', ') : '');
  return '<div class="item' + (open ? ' open' : '') + '"><button type="button" data-act="' + act + '" data-v="' + c.id + '" aria-expanded="' + open + '">' +
    '<span style="flex:1;display:flex;flex-direction:column;gap:3px"><b style="font-size:15px;font-weight:600">' + cap(fmtLong(c.date)) + ' · ' + esc(c.time) + '</b><span class="sub">' + esc(short) + '</span></span>' +
    '<b style="color:var(--alm)">' + c.intensity + '/10</b>' + svg(open ? '<path d="M6 15l6-6 6 6"/>' : '<path d="M6 9l6 6 6-6"/>', 18) + '</button>' +
    (open ? '<dl><dt>Médicaments</dt><dd>' + esc(medsText(c)) + '</dd><dt>Symptômes</dt><dd>' + esc(c.symptoms.join(', ') || 'Aucun') + '</dd>' +
      '<dt>Déclencheur</dt><dd>' + esc(c.triggers.join(', ') || 'Non renseigné') + '</dd><dt>Note</dt><dd>' + (esc(c.note) || '<span class="muted">Aucune</span>') + '</dd></dl>' +
      '<div class="grid2" style="padding:0 14px 14px"><button type="button" class="btn ghost" data-act="edit" data-v="' + c.id + '">Modifier</button><button type="button" class="btn danger" data-act="del" data-v="' + c.id + '">Supprimer</button></div>' : '') +
    '</div>';
}

// ---------- Écran : calendrier ----------
function renderCal() {
  const ref = parse(cal.ref);
  let grid = '', list, label, from, to;
  const byDay = {};
  db.crises.forEach((c) => { (byDay[c.date] = byDay[c.date] || []).push(c); });
  const cell = (s, muted) => {
    const cs = byDay[s] || [], d = parse(s);
    const pips = (cs.some((c) => c.apr.taken) ? '<i style="background:var(--apr)"></i>' : '') + (cs.some((c) => c.alm.taken) ? '<i style="background:var(--alm)"></i>' : '');
    return '<button type="button" data-act="day" data-v="' + s + '" aria-label="' + fmtLong(s) + (cs.length ? ', ' + cs.length + ' crise' : '') + '" class="' + (cs.length ? 'x ' : '') + (cal.sel === s ? 'sel ' : '') + (s === today() ? 'today' : '') + '" style="' + (muted ? 'opacity:.35' : '') + '">' + d.getDate() + '<span class="pips">' + pips + '</span></button>';
  };
  if (cal.view === 'month') {
    from = iso(new Date(ref.getFullYear(), ref.getMonth(), 1)); to = iso(new Date(ref.getFullYear(), ref.getMonth() + 1, 0));
    label = cap(MONTHS[ref.getMonth()]) + ' ' + ref.getFullYear();
    let s = weekStart(from);
    grid = '<div class="cal">' + ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((w) => '<span class="wd">' + w + '</span>').join('');
    while (s <= to || parse(s).getDay() !== 1) { grid += cell(s, s < from || s > to); s = addDays(s, 1); }
    grid += '</div><div class="row sub" style="font-size:12px;gap:16px"><span class="row" style="gap:6px"><span style="width:14px;height:14px;border-radius:4px;background:#3B2A18;border:1px solid var(--alm)"></span>Crise</span><span class="row" style="gap:6px"><span class="dot" style="width:6px;height:6px;background:var(--apr)"></span>Apranax</span><span class="row" style="gap:6px"><span class="dot" style="width:6px;height:6px;background:var(--alm)"></span>Almotriptan</span></div>';
  } else {
    from = weekStart(cal.ref); to = addDays(from, 6);
    label = fmtDay(from) + ' – ' + fmtDay(to);
    grid = '<div class="section" style="gap:6px">' + [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const s = addDays(from, i), cs = byDay[s] || [];
      return '<button type="button" data-act="day" data-v="' + s + '" class="row" style="min-height:52px;padding:0 14px;border-radius:12px;background:' + (cs.length ? '#3B2A18' : 'var(--card)') + ';border:1px solid ' + (cal.sel === s ? 'var(--text)' : cs.length ? 'var(--alm)' : 'var(--card)') + ';text-align:left">' +
        '<b style="width:110px;font-size:15px;font-weight:600">' + cap(fmtDay(s)) + '</b><span style="flex:1;font-size:14px;color:' + (cs.length ? 'var(--text)' : '#6F7580') + '">' +
        (cs.length ? cs.map((c) => esc(c.time) + ' · ' + c.intensity + '/10').join(' ; ') : 'Aucune crise') + '</span></button>';
    }).join('') + '</div>';
  }
  const inPeriod = between(from, to);
  list = (cal.sel ? (byDay[cal.sel] || []) : sorted().filter((c) => c.date >= from && c.date <= to));
  const listTitle = cal.sel ? cap(fmtLong(cal.sel)) : (cal.view === 'month' ? 'Crises du mois' : 'Crises de la semaine');
  return '<h1>Calendrier</h1>' +
    '<div class="seg" role="group" aria-label="Vue"><button type="button" data-act="calView" data-v="week" aria-pressed="' + (cal.view === 'week') + '">Semaine</button><button type="button" data-act="calView" data-v="month" aria-pressed="' + (cal.view === 'month') + '">Mois</button></div>' +
    '<div class="between" style="align-items:center"><button type="button" class="round" data-act="calMove" data-v="-1" aria-label="Période précédente">' + CHEV_L + '</button>' +
    '<div style="text-align:center"><b style="font-size:18px">' + label + '</b><p class="sub">' + inPeriod.length + ' crise' + (inPeriod.length > 1 ? 's' : '') + '</p></div>' +
    '<button type="button" class="round" data-act="calMove" data-v="1" aria-label="Période suivante">' + CHEV_R + '</button></div>' + grid +
    '<div class="section"><div class="between"><h2>' + listTitle + '</h2>' + (cal.sel ? '<button type="button" class="chip" style="height:36px" data-act="day" data-v="' + cal.sel + '">Tout voir</button>' : '') + '</div>' +
    (list.length ? list.map((c) => crisisItem(c, true, 'noop')).join('') : '<p class="sub">Aucune crise sur cette période.</p>') + '</div>';
}

// ---------- Écran : résumé ----------
function renderRes() {
  const t = today(), now = parse(t);
  const ws = weekStart(t);
  const prevWs = addDays(ws, -7);
  const mFrom = iso(new Date(now.getFullYear(), now.getMonth(), 1));
  const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const pmTo = iso(new Date(now.getFullYear(), now.getMonth(), 0));
  const yFrom = now.getFullYear() + '-01-01';
  const yearN = between(yFrom, t).length;
  const tile = (l, v, s) => '<div class="tile"><span style="font-size:13px">' + l + '</span><b>' + v + '</b><span>' + s + '</span></div>';
  const counts = MONTHS.map((_, i) => between(iso(new Date(res.year, i, 1)), iso(new Date(res.year, i + 1, 0))).length);
  const max = Math.max(1, ...counts);
  const mList = sorted().filter((c) => c.date >= iso(new Date(res.year, res.month, 1)) && c.date <= iso(new Date(res.year, res.month + 1, 0)));
  const st = stats(mList);
  const almDays = new Set(mList.filter((c) => c.alm.taken).map((c) => c.date)).size;
  const kpi = (l, v, c) => '<div style="background:var(--bg);border-radius:12px;padding:10px 12px"><span class="row sub" style="font-size:12px;gap:6px"><span class="dot" style="width:8px;height:8px;background:' + c + '"></span>' + l + '</span><b style="font-size:22px">' + v + '</b></div>';
  return '<div><p class="sub">Au ' + fmtLong(t) + '</p><h1>Résumé</h1></div>' +
    '<div class="grid3">' + tile('Semaine', between(ws, t).length, between(prevWs, addDays(ws, -1)).length + ' la semaine précédente') +
    tile('Mois', between(mFrom, t).length, between(iso(pm), pmTo).length + ' en ' + MONTHS[pm.getMonth()]) +
    tile('Année', yearN, (yearN / (now.getMonth() + 1)).toFixed(1).replace('.', ',') + ' par mois en moyenne') + '</div>' +
    '<div class="card"><div class="between" style="align-items:center"><button type="button" class="round" style="width:36px;height:36px;background:var(--bg)" data-act="resYear" data-v="-1" aria-label="Année précédente">' + CHEV_L + '</button><h2>Crises par mois · ' + res.year + '</h2><button type="button" class="round" style="width:36px;height:36px;background:var(--bg)" data-act="resYear" data-v="1" aria-label="Année suivante">' + CHEV_R + '</button></div>' +
    '<div class="bars">' + counts.map((n, i) => '<button type="button" data-act="resMonth" data-v="' + i + '" aria-pressed="' + (i === res.month) + '" aria-label="' + MONTHS[i] + ' : ' + n + ' crises"><span style="color:#C5C9D0">' + n + '</span><i style="height:' + Math.round(n / max * 100) + 'px"></i>' + MONTHS[i][0].toUpperCase() + '</button>').join('') + '</div><p class="sub" style="font-size:12px">Touchez un mois pour voir son détail.</p></div>' +
    '<div class="card" style="padding:12px 12px 16px"><div class="between" style="align-items:center"><button type="button" class="round" style="background:var(--bg)" data-act="resMove" data-v="-1" aria-label="Mois précédent">' + CHEV_L + '</button><h2 style="font-size:18px;font-weight:700">' + cap(MONTHS[res.month]) + ' ' + res.year + '</h2><button type="button" class="round" style="background:var(--bg)" data-act="resMove" data-v="1" aria-label="Mois suivant">' + CHEV_R + '</button></div>' +
    '<div class="grid2" style="gap:8px">' + kpi('Crises', st.n, 'var(--teal)') + kpi('Intensité moyenne', st.avg + '/10', 'var(--teal)') + kpi('Prises Apranax', st.apr, 'var(--apr)') + kpi('Prises Almotriptan', st.alm, 'var(--alm)') + '</div>' +
    '<p class="sub">Jours avec Almotriptan : <b style="color:var(--text)">' + almDays + '</b> · repère : au-delà de 10 par mois, risque de céphalée par abus médicamenteux.</p>' +
    '<p class="sub">Déclencheur le plus fréquent : <b style="color:var(--text)">' + esc(st.triggers[0] ? st.triggers[0][0] + ' (' + st.triggers[0][1] + ')' : '–') + '</b></p></div>' +
    '<div class="section"><h2>Crises de ' + MONTHS[res.month] + '</h2>' + (mList.length ? mList.map((c) => crisisItem(c, res.open === c.id, 'resOpen')).join('') : '<p class="sub">Aucune crise ce mois-ci.</p>') + '</div>';
}

// ---------- Écran : stock ----------
function renderStock() {
  const now = parse(today());
  const last30 = between(addDays(today(), -30), today());
  const card = (k) => {
    const m = MEDS[k], n = db.stock[k], low = n <= LOW_STOCK;
    const perMonth = last30.filter((c) => c[k].taken).length;
    const weeks = perMonth ? Math.floor(n / (perMonth / 4.3)) : null;
    return '<section class="card" aria-label="Stock ' + m.name + '" style="border-color:' + (low ? 'var(--red)' : 'var(--line)') + '">' +
      '<div class="row"><span class="dot" style="background:' + m.color + '"></span><span style="display:flex;flex-direction:column;gap:2px"><b style="font-size:17px;font-weight:600">' + m.name + '</b><span class="sub">' + m.role + '</span></span></div>' +
      '<div class="row" style="align-items:baseline;gap:8px"><b style="font-size:48px;line-height:1;color:' + m.color + '">' + n + '</b><span class="muted">comprimé' + (n > 1 ? 's' : '') + ' en stock</span></div>' +
      (low ? '<p class="alert">Stock bas : moins de 2 semaines au maximum autorisé. Pensez à l\'ordonnance.</p>' : '') +
      '<div class="row" style="gap:8px"><button type="button" class="btn ghost" style="width:56px" data-act="stock" data-k="' + k + '" data-v="-1" aria-label="Retirer 1 ' + m.name + '">−1</button>' +
      '<button type="button" class="btn ghost" style="width:56px" data-act="stock" data-k="' + k + '" data-v="1" aria-label="Ajouter 1 ' + m.name + '">+1</button>' +
      '<button type="button" class="btn ghost" style="flex:1;background:#23413C;border:0" data-act="stock" data-k="' + k + '" data-v="box">+ 1 boîte (' + db.box[k] + ')</button></div>' +
      '<label class="between sub" style="align-items:center;border-top:1px solid var(--line);padding-top:12px">Comprimés par boîte<input type="number" inputmode="numeric" min="1" max="200" data-field="box.' + k + '" value="' + db.box[k] + '" style="width:80px;height:40px;text-align:right;background:var(--bg)"></label>' +
      '<div class="between sub"><span>Autonomie au rythme des 30 derniers jours</span><b style="color:var(--text)">' + (weeks === null ? '–' : 'environ ' + weeks + ' semaine' + (weeks > 1 ? 's' : '')) + '</b></div></section>';
  };
  const log = db.log.slice(0, 20).map((l) => {
    const d = new Date(l.at);
    return '<div class="row" style="padding:10px 14px;background:var(--card);border-radius:12px"><span class="dot" style="width:8px;height:8px;background:' + MEDS[l.med].color + '"></span>' +
      '<span style="flex:1;display:flex;flex-direction:column;gap:2px"><b style="font-size:14px;font-weight:600">' + MEDS[l.med].name + ' · ' + esc(l.label) + '</b><span class="sub" style="font-size:12px">' + cap(fmtDay(iso(d))) + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '</span></span>' +
      '<b style="color:' + (l.delta > 0 ? 'var(--teal)' : 'var(--muted)') + '">' + (l.delta > 0 ? '+' : '−') + Math.abs(l.delta) + '</b></div>';
  }).join('');
  void now;
  return '<div><h1>Stock</h1><p class="sub" style="font-size:14px;margin-top:4px">Chaque prise saisie dans une crise retire 1 comprimé.</p></div>' + card('apr') + card('alm') +
    '<div class="section" style="gap:8px"><h2>Mouvements récents</h2>' + (log || '<p class="sub">Aucun mouvement pour l\'instant.</p>') + '</div>';
}

function stockMove(k, v) {
  if (v === 'box') moveStock(k, db.box[k], 'Nouvelle boîte');
  else moveStock(k, Number(v), Number(v) > 0 ? 'Ajout manuel' : 'Retrait manuel');
  save(); render();
}

// ---------- Écran : export ----------
function exportRange() {
  const t = today(), now = parse(t);
  if (exp.period === 'month') return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), t];
  if (exp.period === '3m') return [iso(new Date(now.getFullYear(), now.getMonth() - 2, 1)), t];
  if (exp.period === 'year') return [now.getFullYear() + '-01-01', t];
  return [exp.from || t, exp.to || t];
}
function renderExport() {
  const [from, to] = exportRange();
  const n = between(from, to).length;
  const per = [['month', 'Ce mois'], ['3m', '3 derniers mois'], ['year', 'Cette année'], ['custom', 'Personnalisée']];
  const fmt = [['pdf', 'PDF', 'Mise en page lisible, à imprimer ou à montrer'], ['xlsx', 'Excel', 'Une ligne par crise, pour trier et calculer']];
  const box = (k, l) => '<label class="row" style="font-size:15px"><input type="checkbox" data-field="exp.' + k + '"' + (exp[k] ? ' checked' : '') + '>' + l + '</label>';
  return '<div><h1>Export</h1><p class="sub" style="font-size:14px;margin-top:4px">Pour votre neurologue ou votre médecin, ou comme sauvegarde.</p></div>' +
    '<div class="section"><h2>Période</h2><div class="chips">' + per.map(([id, l]) => '<button type="button" class="chip" data-act="expPeriod" data-v="' + id + '" aria-pressed="' + (exp.period === id) + '">' + l + '</button>').join('') + '</div>' +
    '<div class="grid2"><label class="field">Du<input type="date" data-field="exp.from" value="' + from + '"' + (exp.period === 'custom' ? '' : ' disabled') + '></label><label class="field">Au<input type="date" data-field="exp.to" value="' + to + '"' + (exp.period === 'custom' ? '' : ' disabled') + '></label></div></div>' +
    '<div class="section"><h2>Format</h2><div class="grid2">' + fmt.map(([id, l, s]) => '<button type="button" class="card" data-act="expFormat" data-v="' + id + '" aria-pressed="' + (exp.format === id) + '" style="text-align:left;gap:4px;' + (exp.format === id ? 'background:#23413C;border-color:var(--teal)' : '') + '"><b style="font-size:17px">' + l + '</b><span class="sub" style="font-size:12px">' + s + '</span></button>').join('') + '</div></div>' +
    '<div class="card"><h2>Contenu du fichier</h2>' + box('summary', 'Résumé chiffré de la période') + box('list', 'Liste détaillée des crises') + (exp.format === 'pdf' ? box('chart', 'Graphique par mois') : '') +
    '<p style="border-top:1px solid var(--line);padding-top:10px;font-size:14px;color:#C5C9D0">' + n + ' crise' + (n > 1 ? 's' : '') + ' sur la période sélectionnée</p></div>' +
    '<button type="button" class="btn" data-act="doExport">Exporter en ' + (exp.format === 'pdf' ? 'PDF' : 'Excel') + '</button>' +
    '<p class="sub" style="font-size:12px;text-align:center;line-height:1.45">Le fichier s\'ouvre dans le menu de partage de l\'iPhone. Rien ne quitte le téléphone sans votre action.</p>' +
    '<div class="card"><h2>Sauvegarde complète</h2><p class="sub" style="line-height:1.45">Si l\'app est supprimée ou si vous changez de téléphone, les données sont perdues. Faites une sauvegarde chaque mois et gardez le fichier (Fichiers, iCloud Drive).</p>' +
    '<div class="grid2"><button type="button" class="btn ghost" data-act="backup">Sauvegarder</button><label class="btn ghost" style="display:flex;align-items:center;justify-content:center">Restaurer<input type="file" accept=".json,application/json" data-field="restore" style="display:none"></label></div></div>';
}

async function shareFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function loadScript(src) {
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
}

function rowsFor(list) {
  return list.map((c) => [fmtLong(c.date), c.time, c.intensity, c.apr.taken ? (c.apr.time || 'oui') : '', c.alm.taken ? (c.alm.time || 'oui') : '', c.symptoms.join(', '), c.triggers.join(', '), c.note]);
}
const HEAD = ['Date', 'Heure', 'Intensité', 'Apranax', 'Almotriptan', 'Symptômes', 'Déclencheurs', 'Note'];

function summaryLines(list, from, to) {
  const st = stats(list);
  const weeks = {};
  list.forEach((c) => { const w = weekStart(c.date); weeks[w] = weeks[w] || { apr: 0, alm: 0 }; ['apr', 'alm'].forEach((k) => { if (c[k].taken) weeks[w][k]++; }); });
  const over = (k) => Object.values(weeks).filter((w) => w[k] > WEEK_LIMIT).length;
  const months = Math.max(1, (parse(to).getFullYear() - parse(from).getFullYear()) * 12 + parse(to).getMonth() - parse(from).getMonth() + 1);
  return [
    ['Nombre de crises', String(st.n)],
    ['Moyenne par mois', (st.n / months).toFixed(1).replace('.', ',')],
    ['Intensité moyenne (sur 10)', st.avg],
    ['Prises d\'Apranax', String(st.apr)],
    ['Prises d\'Almotriptan', String(st.alm)],
    ['Semaines au-delà de ' + WEEK_LIMIT + ' Apranax', String(over('apr'))],
    ['Semaines au-delà de ' + WEEK_LIMIT + ' Almotriptan', String(over('alm'))],
    ['Symptômes', st.symptoms.map(([k, v]) => k + ' (' + v + ')').join(', ') || 'Aucun'],
    ['Déclencheurs', st.triggers.map(([k, v]) => k + ' (' + v + ')').join(', ') || 'Non renseignés']
  ];
}

async function doExport() {
  const [from, to] = exportRange();
  if (from > to) return toast('La date de début est après la date de fin.');
  const list = between(from, to).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const stamp = from + '_' + to;
  try {
    if (exp.format === 'xlsx') {
      if (!window.XLSX) await loadScript('vendor/xlsx.full.min.js');
      const wb = XLSX.utils.book_new();
      if (exp.summary) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Suivi des migraines avec aura'], ['Période', fmtLong(from) + ' au ' + fmtLong(to)], [], ...summaryLines(list, from, to)]), 'Résumé');
      if (exp.list || !exp.summary) {
        const ws = XLSX.utils.aoa_to_sheet([HEAD, ...rowsFor(list)]);
        ws['!cols'] = [22, 8, 9, 10, 12, 30, 30, 50].map((w) => ({ wch: w }));
        XLSX.utils.book_append_sheet(wb, ws, 'Crises');
      }
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      await shareFile(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'migraines_' + stamp + '.xlsx');
    } else {
      if (!window.jspdf) await loadScript('vendor/jspdf.umd.min.js');
      if (!window.jspdf.jsPDF.API.autoTable) await loadScript('vendor/jspdf.plugin.autotable.min.js');
      const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      let y = 18;
      doc.setFontSize(18); doc.text('Suivi des migraines avec aura', 14, y); y += 8;
      doc.setFontSize(11); doc.setTextColor(90); doc.text('Période : ' + fmtLong(from) + ' au ' + fmtLong(to) + '   ·   Édité le ' + fmtLong(today()), 14, y); y += 8;
      doc.setTextColor(0);
      if (exp.summary) {
        doc.autoTable({ startY: y, head: [['Résumé', '']], body: summaryLines(list, from, to), theme: 'grid', styles: { fontSize: 10 }, headStyles: { fillColor: [17, 19, 24] }, columnStyles: { 0: { cellWidth: 70, fontStyle: 'bold' } } });
        y = doc.lastAutoTable.finalY + 10;
      }
      if (exp.chart) {
        const months = [];
        for (let d = parse(from.slice(0, 8) + '01'); iso(d) <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(d);
        const shown = months.slice(-24);
        const counts = shown.map((d) => between(iso(d), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))).length);
        const max = Math.max(1, ...counts), w = 182 / shown.length, h = 40;
        if (y + h + 20 > 280) { doc.addPage(); y = 18; }
        doc.setFontSize(12); doc.text('Crises par mois', 14, y); y += 4;
        doc.setFontSize(8);
        shown.forEach((d, i) => {
          const bh = counts[i] / max * h, x = 14 + i * w;
          doc.setFillColor(108, 196, 180); doc.rect(x + 1, y + h - bh, w - 2, bh, 'F');
          doc.text(String(counts[i]), x + w / 2, y + h - bh - 1, { align: 'center' });
          doc.text(MONTHS[d.getMonth()].slice(0, 3) + (shown.length > 12 ? ' ' + String(d.getFullYear()).slice(2) : ''), x + w / 2, y + h + 4, { align: 'center' });
        });
        y += h + 12;
      }
      if (exp.list || (!exp.summary && !exp.chart)) {
        doc.autoTable({ startY: y, head: [HEAD], body: rowsFor(list), styles: { fontSize: 8, cellPadding: 1.5 }, headStyles: { fillColor: [17, 19, 24] }, columnStyles: { 0: { cellWidth: 26 }, 7: { cellWidth: 45 } } });
      }
      await shareFile(doc.output('blob'), 'migraines_' + stamp + '.pdf');
    }
  } catch (e) {
    toast('Export impossible : ' + (e.message || e));
  }
}

async function restore(file) {
  try {
    const d = JSON.parse(await file.text());
    if (!validDb(d)) throw new Error('fichier non reconnu');
    if (!confirm('Remplacer les données actuelles (' + db.crises.length + ' crises) par la sauvegarde (' + d.crises.length + ' crises) ?')) return;
    db = { ...emptyDb(), ...d }; save(); toast('Sauvegarde restaurée.'); render();
  } catch (e) { toast('Restauration impossible : ' + e.message); }
}

// ---------- Rendu et événements ----------
let toastTimer;
function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), 2600);
}

function render() {
  const screens = { crise: renderCrise, cal: renderCal, res: renderRes, stock: renderStock, export: renderExport };
  document.getElementById('app').innerHTML = screens[tab]();
  renderNav();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const v = b.dataset.v, act = b.dataset.act;
  if (act === 'tab') { tab = v; if (v !== 'crise' && draft.id) draft = newDraft(); render(); window.scrollTo(0, 0); }
  else if (act === 'level') { draft.intensity = Number(v); render(); }
  else if (act === 'med') { draft[v].taken = !draft[v].taken; if (draft[v].taken && !draft[v].time) draft[v].time = nowTime(); render(); }
  else if (act === 'chip') { const k = b.dataset.k; draft[k] = draft[k].includes(v) ? draft[k].filter((x) => x !== v) : [...draft[k], v]; render(); }
  else if (act === 'save') saveDraft();
  else if (act === 'cancelEdit') { draft = newDraft(); tab = 'cal'; render(); }
  else if (act === 'edit') editCrise(v);
  else if (act === 'del') deleteCrise(v);
  else if (act === 'calView') { cal.view = v; cal.sel = null; render(); }
  else if (act === 'calMove') { const d = parse(cal.ref); if (cal.view === 'month') cal.ref = iso(new Date(d.getFullYear(), d.getMonth() + Number(v), 1)); else cal.ref = addDays(cal.ref, 7 * Number(v)); cal.sel = null; render(); }
  else if (act === 'day') { cal.sel = cal.sel === v ? null : v; render(); }
  else if (act === 'resMonth') { res.month = Number(v); res.open = null; render(); }
  else if (act === 'resYear') { res.year += Number(v); res.open = null; render(); }
  else if (act === 'resMove') { const d = new Date(res.year, res.month + Number(v), 1); res.year = d.getFullYear(); res.month = d.getMonth(); res.open = null; render(); }
  else if (act === 'resOpen') { res.open = res.open === v ? null : v; render(); }
  else if (act === 'stock') stockMove(b.dataset.k, v);
  else if (act === 'expPeriod') { exp.period = v; if (v === 'custom' && !exp.from) exp.from = exportRange()[0]; render(); }
  else if (act === 'expFormat') { exp.format = v; render(); }
  else if (act === 'doExport') doExport();
  else if (act === 'backup') shareFile(new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' }), 'migraines_sauvegarde_' + today() + '.json');
});

document.addEventListener('change', (e) => {
  const f = e.target.dataset && e.target.dataset.field;
  if (!f) return;
  const el = e.target;
  if (f === 'restore') { if (el.files[0]) restore(el.files[0]); return; }
  if (f.startsWith('exp.')) { const k = f.slice(4); exp[k] = el.type === 'checkbox' ? el.checked : el.value; render(); return; }
  if (f.startsWith('box.')) { const n = Math.round(Number(el.value)); if (n >= 1 && n <= 200) { db.box[f.slice(4)] = n; save(); } render(); return; }
  if (f.includes('.')) { const [k, p] = f.split('.'); draft[k][p] = el.value; } else draft[f] = el.value;
  if (f === 'date') render(); // le compteur de la semaine dépend de la date
});
document.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.field === 'note') draft.note = e.target.value; });

render();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
