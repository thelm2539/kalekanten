// Seasons. Plan 2–24 months of living in places, around the seasons.
// Data: data.json beside this page, built by `node agents/seasons-build.mjs` from the public town catalogue (seasons/catalogue/).
// Each view is a stage: a night globe with the story laid over it (headline, the few numbers that matter, the route),
// and the working detail below it. Colour rules: a colour belongs to a measure (sea = surf, sage = hiking, clay = city,
// warm white = cost), never to a town. Only the better value in a comparison takes its colour; the rest stay grey.
// Brick is kept for problems.

import { initGlobe, setScene, setGlobeTheme } from './globe.js?v=17';
import { openPlace, updatePlace, closePlace, setPlaceLook, zoomPlace, dirName, warmPlace, WALK, GLYPH } from './place.js?v=27';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const MONL = 'January February March April May June July August September October November December'.split(' ');
const ML = 'JFMAMJJASOND';
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
const mean = a => a.length ? sum(a) / a.length : 0;
const NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
const cname = c => { try { return NAMES.of(c) } catch { return c } };
const WORDS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four'.split(' ');
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const list = a => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

/* ---------- palette ---------- */
// two looks, night and day; each set of measure colours passed the dataviz validator against its own page colour
const PLANE = '<path d="M21 15.5 13.5 11V5a1.5 1.5 0 0 0-3 0v6L3 15.5V17l7.5-2.2V19L8 20.5V22l4-1 4 1v-1.5L13.5 19v-4.2L21 17z"/>';
// icons shared by the map, its key and the page below: a table and chairs for eating out, a basket for groceries, a house for a rental
const gl = (d, z = 14, w = 2) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const eatB = (z = 16) => `<span class="eb" style="width:${z}px;height:${z}px">${gl(GLYPH.eat, Math.round(z * .68), 2.6)}</span>`;
const bskB = (mkt, z = 16) => `<span class="bb ${mkt ? 'mkt' : ''}" style="width:${z}px;height:${z}px">${gl(GLYPH.basket, Math.round(z * .74), 2.3)}</span>`;
const houseN = (n, z = 22) => `<svg class="hn" width="${z}" height="${z}" viewBox="0 0 24 24"><path class="hn-b" d="M2.5 11.2 12 3l9.5 8.2V21.5h-19z"/><text class="hn-t" x="12" y="18.6" text-anchor="middle">${n}</text></svg>`;
const PAL = {
  night: { CARD: '#10223a', FILL: '#152a45', OFF: '#2a4263', INK: '#eef2f0', INK2: '#b0bfcb', INK3: '#7d90a8', GRID: 'rgba(232,238,240,.07)', FIT: '#eef2f0', OVER: '#5d7392',
    COL: { surf: '#3f8fd6', hike: '#48a878', city: '#8f5e9e', cost: '#dfe7ec' } },
  day: { CARD: '#f6f1e5', FILL: '#e5dbc4', OFF: '#cdc1a6', INK: '#1b2433', INK2: '#495266', INK3: '#767b88', GRID: 'rgba(27,36,51,.07)', FIT: '#1b2433', OVER: '#a39b86',
    COL: { surf: '#1f63a0', hike: '#3d8a5c', city: '#9372c8', cost: '#7a8191' } },
};
let CARD, FILL, OFF, INK, INK2, INK3, GRID, FIT, OVER, COL, RAMP, COSTC;
// sequential ramps mixed in OKLab from the card fill up to the measure's colour: brighter (night) or stronger (day) = better
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const gam = v => Math.round(255 * Math.max(0, Math.min(1, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)));
function lab(h) {
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16)));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
function hexOf([L, A, B]) {
  const l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(v => gam(v).toString(16).padStart(2, '0')).join('');
}
const mix = (a, b, t) => { const A = lab(a), B = lab(b); return hexOf(A.map((v, i) => v + (B[i] - v) * t)) };
const ACT = {
  surf: { label: 'Surfing', short: 'Surf', col: null, cap: 31, unit: 'good surf days', sub: 'Good-surf days, from four years of wave and wind history' },
  hike: { label: 'Hiking', short: 'Hiking', col: null, cap: 31, unit: 'good hiking days', sub: 'Dry, comfortable days on the trail' },
  city: { label: 'City', short: 'City', col: null, cap: 100, unit: 'city life, of 100', sub: 'Cafés, culture and a real city within reach' },
};
const HH = {
  single: { label: 'Single', sub: '1 bedroom', beds: 1, rent: .55, food: .4, other: .5, pax: 1, dots: [11], who: 'one' },
  couple: { label: 'Couple', sub: '1–2 bedrooms', beds: 2, rent: .72, food: .7, other: .8, pax: 2, dots: [11, 11], who: 'two' },
  young:  { label: 'Family, under 5s', sub: '3 bedrooms · hospital close', beds: 3, rent: 1, food: .9, other: .95, pax: 2.6, dots: [11, 11, 6], who: 'the family' },
  older:  { label: 'Family, over 5s', sub: '3 bedrooms · schools in reach', beds: 3, rent: 1, food: 1.05, other: 1.05, pax: 3, dots: [11, 11, 8], who: 'the family' },
};
let REGIONS = [];                                       // [name, [country codes]] in map order, from the data
const PASSPORTS = { AU: 'an Australian passport' };      // whose visitor stays the data holds
const passWords = () => PASSPORTS[D?.passport] || 'one passport';
// Ways to plan, each a name, what it leans towards, and a score for one stay: x = { act 0–1, cost, over (share above target), hop (1,000 km),
// t, cms (calendar months), fresh (a region the plan hasn't used) }. The first three open; "New options" deals the rest in turn.
const between = (v, lo, hi, fade) => v == null ? .3 : Math.max(0, 1 - Math.max(0, lo - v, v - hi) / fade);
const KINDS = {
  activity: { name: 'Full throttle', sub: 'leans to good days', score: x => x.act * 100 - x.hop * .6 - x.over * 40 },
  cost: { name: 'Long runway', sub: 'leans to low cost', score: x => -x.cost / S.target * 70 + x.act * 25 - x.hop * .6 },
  balanced: { name: 'Sweet spot', sub: 'good days for the money', score: x => x.act * 70 - Math.max(0, x.cost - S.target * .85) / S.target * 90 - x.hop * 1.1 },
  roots: { name: 'Put down roots', sub: 'leans to longer stays', long: true, score: x => x.act * 80 - x.hop - x.over * 40 },
  summer: { name: 'Endless summer', sub: 'leans to 23–31° days', score: x => x.act * 45 + mean(x.cms.map(cm => between(x.t.climate.tmax[cm], 23, 31, 8))) * 60 - x.hop * .6 - x.over * 40 },
  hops: { name: 'Short hops', sub: 'leans to short flights', score: x => x.act * 60 - x.hop * 14 - x.over * 40 },
  world: { name: 'Far corners', sub: 'leans to new parts of the world', score: x => x.act * 60 + (x.fresh ? 45 : 0) - x.over * 40 },
  quiet: { name: 'Quiet life', sub: 'leans to small towns', score: x => x.act * 65 + (!x.t.life.population || x.t.life.population < 30000 ? 35 : x.t.life.population < 100000 ? 10 : 0) - x.hop * .6 - x.over * 40 },
  dry: { name: 'Blue skies', sub: 'leans to dry months', score: x => x.act * 45 + mean(x.cms.map(cm => between(x.t.climate.rain_days[cm], 0, 3, 12))) * 60 - x.hop * .6 - x.over * 40 },
  warm: { name: 'No wetsuit', sub: 'leans to warm water', need: 'surf', score: x => x.act * 55 + mean(x.cms.map(cm => x.t.climate.sea?.[cm] == null ? 0 : between(x.t.climate.sea[cm], 25, 40, 4))) * 50 - x.hop * .6 - x.over * 40 },
  lights: { name: 'City lights', sub: 'leans to big cities', need: 'city', score: x => x.act * 40 + x.t.city * .6 - x.hop * .6 - x.over * 40 },
};
const OWN = { name: 'Your call' };
const CHEV = `<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 2 7 5 3.5 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON = {
  walk: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4" r="2"/><path d="m8 22 3-7 3 3v4M9.5 12l1.5-4 3 1 2 3 3 1M11 8l-4 3v3"/></svg>',
  car: '<svg width="14" height="12" viewBox="0 0 26 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 15.5V12l2.6-6h14.8L23 12v3.5z"/><path d="M3 12h20M7 15.5V18M19 15.5V18"/></svg>',
  warn: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  info: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  check: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
  ok: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
  arrow: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  keep: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path class="kp" d="M4 2.2h8v11.6L8 10.6l-4 3.2z"/></svg>',
  globe: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="6.2"/><path d="M1.8 8h12.4M8 1.8c4 3.6 4 8.8 0 12.4M8 1.8c-4 3.6-4 8.8 0 12.4"/></svg>',
  deal: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-4M13.6 1.6v3h-3"/></svg>',
  play: '<svg width="13" height="13" viewBox="0 0 12 12"><path d="M3 1.6v8.8L10.4 6z" fill="currentColor"/></svg>',
  pause: '<svg width="13" height="13" viewBox="0 0 12 12"><rect x="2" y="1.5" width="3" height="9" rx="1" fill="currentColor"/><rect x="7" y="1.5" width="3" height="9" rx="1" fill="currentColor"/></svg>',
};

/* ---------- state ---------- */
const KEY = 'seasons-mock-v1';
const monthAhead = i => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` };
const DEF = { view: 'setup', hh: 'couple', acts: ['surf', 'hike'], level: 'b', cur: 'AUD', target: 5000, start: monthAhead(1), months: 12,
  plans: null, active: 0, stash: null, last: {}, dealt: [], lens: 'surf', cmpA: null, cmpB: null, scLens: null, theme: 'night' };
let S = { ...DEF, ...(JSON.parse(localStorage[KEY] || 'null') || {}) };
if (S.view === 'compare') S.view = 'plan';              // the Compare view folded into Plan
if (!/^\d{4}-\d\d$/.test(S.start || '') || S.start < DEF.start) { S.start = DEF.start; S.plans = null }   // a saved start in the past moves to next month
const save = () => { localStorage[KEY] = JSON.stringify(S) };
let D = null, TOWNS = [], BY = new Map();
function applyTheme() {
  const day = S.theme === 'day';
  ({ CARD, FILL, OFF, INK, INK2, INK3, GRID, FIT, OVER, COL } = PAL[day ? 'day' : 'night']); COSTC = COL.cost;
  RAMP = Object.fromEntries(Object.entries(COL).map(([k, c]) => [k, [0, .13, .25, .39, .55, .76, 1].map(t => mix(FILL, c, t))]));
  for (const k in ACT) ACT[k].col = COL[k];
  document.documentElement.classList.toggle('day', day);
  setGlobeTheme(day);
  setPlaceLook({ day, eat: COL.city, ink: INK });
}
applyTheme();

// plans saved before they had names of their own
const OLD = { 'Most activity': 'activity', 'Lowest cost': 'cost', 'Balanced': 'balanced' };
(S.plans || []).forEach(p => { if (!p.k && !p.own) p.k = OLD[p.kind] || 'balanced' });

/* ---------- money ---------- */
const rate = () => S.cur === 'USD' ? D.fx.USD : 1;
const sym = () => S.cur === 'USD' ? 'US$' : 'A$';
const money = (aud, step = 50) => sym() + (Math.round(aud * rate() / step) * step).toLocaleString('en-AU');
const kmoney = aud => sym() + (aud * rate() / 1000).toFixed(1) + 'k';
const TGT = { AUD: [2000, 15000], USD: [1500, 10000] };

/* ---------- model ---------- */
const startM = () => +S.start.slice(5) - 1, startY = () => +S.start.slice(0, 4);
const cal = k => (startM() + k) % 12;
const yearOf = k => startY() + Math.floor((startM() + k) / 12);
const mlabel = k => `${MON[cal(k)]} ${yearOf(k)}`;
const acts = () => S.acts.length ? S.acts : ['surf'];
const val = (a, t, cm) => a === 'surf' ? t.surf[S.level][cm] : a === 'hike' ? t.hike[cm] : t.city;
// rent a month for a stay of L months: the town's rent for this many bedrooms where it's been researched,
// else its 3-bedroom rent scaled to the household; a fifth more in high season
function rentOf(t, L, cm) {
  const h = HH[S.hh], c = t.cost, b = c.beds?.[h.beds];
  const base = b && b.r23 != null ? (L <= 3 ? b.r23 : b.r46 ?? b.r23) : (L <= 3 ? c.rent23 : c.rent46) * h.rent;
  return base * (c.peak.includes(cm) ? 1.2 : 1);
}
function mcost(t, cm, L) {
  const h = HH[S.hh], c = t.cost;
  return rentOf(t, L, cm) + c.food * h.food + c.other * h.other;
}
const typical = t => mcost(t, -1, 4);
function annual(a, t) { return a === 'surf' ? sum(t.surf[S.level]) : a === 'hike' ? sum(t.hike) : t.city }
const actScore = (t, cm) => { const A = acts(); return sum(A.map(a => Math.min(1, val(a, t, cm) / ACT[a].cap))) / A.length };
function km(a, b) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
function runs(m) {
  const out = [];
  m.forEach((id, k) => { if (!id) return; const l = out[out.length - 1]; if (l && l.id === id && l.to === k - 1) l.to = k; else out.push({ id, from: k, to: k }) });
  out.forEach(r => r.len = r.to - r.from + 1);
  return out;
}
const runAt = (m, k) => runs(m).find(r => k >= r.from && k <= r.to);
/* ---------- visas ---------- */
// Each country has a holiday stay, sometimes an extension to it, and perhaps a nomad or other medium-stay visa after that (D.visas).
// A plan uses holiday stays wherever they fit and asks for the longer visa only where they don't. Neighbours can share one holiday
// stay (CA-4, the US with Puerto Rico), and Schengen counts 90 days in any 180; months on a country's own longer visa leave both counts.
const visaOf = c => D.visas[c] || { kind: 'none', why: 'no longer visa has been looked up' };
const visaNoun = v => v.kind === 'nomad' ? 'nomad visa' : 'longer-stay visa';
const toShow = (v, c) => v.need || (v.kind === 'nomad' ? `income from outside ${cname(c)}, no fixed minimum published` : 'enough to live on, no figure published');
function visaPlan(m) {
  const cr = [], at = new Array(m.length).fill(null), over = [];
  m.forEach((id, k) => {
    if (!id) return;
    const t = BY.get(id), l = cr[cr.length - 1];
    if (l && l.c === t.country && l.to === k - 1) { l.to = k; l.n++; l.days = Math.min(l.days, t.stay.days); l.towns.add(id) }
    else cr.push({ c: t.country, zone: t.stay.zone || null, from: k, to: k, n: 1, days: t.stay.days, towns: new Set([id]), v: visaOf(t.country), long: false, ext: false });
    at[k] = cr[cr.length - 1];
  });
  const open = r => !r.long && (r.v.kind === 'nomad' || r.v.kind === 'medium') && r.n <= r.v.max;
  const longest = rs => rs.filter(open).reduce((a, b) => !a || b.n > a.n || (b.n === a.n && b.v.kind === 'nomad' && a.v.kind !== 'nomad') ? b : a, null);
  for (let i = 0; i < cr.length;) {
    if (cr[i].zone === 'schengen') { i++; continue }
    const u = [cr[i++]];
    while (i < cr.length && u[0].zone && cr[i].zone === u[0].zone && cr[i].from === u[u.length - 1].to + 1) u.push(cr[i++]);
    for (;;) {
      const rest = u.filter(r => !r.long), need = sum(rest.map(r => r.n)) * 30 - 2;
      if (!rest.length || need <= Math.min(...rest.map(r => r.days))) break;
      if (rest.length === 1 && need <= (rest[0].v.ext || 0)) { rest[0].ext = true; break }
      const r = longest(rest);
      if (r) { r.long = true; continue }
      over.push({ k: rest[0].from, runs: rest }); break;
    }
  }
  const used = k => { let n = 0; for (let j = Math.max(0, k - 5); j <= k; j++) if (at[j]?.zone === 'schengen' && !at[j].long) n++; return n * 30 };
  let flagged = false;
  for (let k = 0; k < m.length; k++) {
    while (used(k) > 90) {
      const r = longest([...new Set(at.slice(Math.max(0, k - 5), k + 1))].filter(x => x?.zone === 'schengen'));
      if (r) { r.long = true; continue }
      if (!flagged) over.push({ k, schengen: true }); flagged = true; break;
    }
    if (used(k) <= 90) flagged = false;
  }
  return { runs: cr, at, over, long: cr.filter(r => r.long), ext: cr.filter(r => r.ext), sch: m.map((_, k) => used(k)) };
}
const placeOf = r => r.towns.size === 1 ? BY.get([...r.towns][0]).town : cname(r.c);
// the visas of a plan in a few words
function visaWords(vp) {
  const L = [...new Map(vp.long.map(r => [r.c, r])).values()], x = vp.ext.length;
  if (vp.runs.length && vp.runs.every(r => r.v.kind === 'free')) return 'none needed';
  const hol = vp.runs.some(r => !r.long && r.v.kind !== 'free') ? `holiday stays${x ? `, ${WORDS[x] || x} extended` : ''}` : '';
  const lng = !L.length ? '' : L.length > 2 ? `longer visas for ${L.length} countries` : L.length === 2 ? `longer visas for ${list(L.map(r => cname(r.c)))}` : `a ${visaNoun(L[0].v)} for ${cname(L[0].c)}`;
  return [hol, lng].filter(Boolean).join(', plus ') || 'nothing to sort yet';
}
function issues(m, vp = visaPlan(m)) {
  const out = vp.over.map(o => {
    if (o.schengen) return { kind: 'over', k: o.k, msg: `Over 90 Schengen days in 180 by ${mlabel(o.k)}: every Schengen country counts toward one total, and no longer visa covers these stays` };
    const r = o.runs[0], n = sum(o.runs.map(x => x.n)), z = r.zone;
    if (o.runs.length > 1 || z === 'us') return { kind: 'over', k: o.k, msg: `${n} months in a row in ${z === 'us' ? 'the US and Puerto Rico' : 'Guatemala, El Salvador and Nicaragua'}, which share one 90-day holiday stay` };
    const why = r.v.max ? `the ${r.v.name} covers ${r.v.max} months at most` : r.v.why;
    return { kind: 'over', k: o.k, msg: `${n} months in ${placeOf(r)} is longer than the ${r.v.ext || r.days}-day holiday stay${why ? `: ${why}` : ''}` };
  });
  for (const r of vp.long) out.push({ kind: 'visa', k: r.from, msg: `${placeOf(r)}, ${r.n} month${r.n === 1 ? '' : 's'}: ${r.v.name}, ${r.v.len}. To show: ${toShow(r.v, r.c)}${r.v.check ? '. Sources differ, so check first' : ''}` });
  for (const r of vp.ext) out.push({ kind: 'visa', k: r.from, msg: `${placeOf(r)}, ${r.n} months: ${r.v.how || 'a holiday stay with an extension, which you ask for once you’re there and isn’t guaranteed'}${r.v.check && r.v.kind === 'none' ? '. Sources differ, so check first' : ''}` });
  const per = {};
  m.forEach((id, k) => { if (!id) return; const c = BY.get(id).country, y = yearOf(k); per[c + y] = per[c + y] || { c, y, n: 0, k }; per[c + y].n++ });
  Object.values(per).forEach(p => { if (p.n * 30 >= 183) out.push({ kind: 'info', k: p.k, msg: `${p.n} months in ${cname(p.c)} in ${p.y}: 183 days in a year can make you tax resident there` }) });
  return out.sort((a, b) => a.k - b.k);
}
function stats(m) {
  const R = runs(m), per = new Array(m.length).fill(null), act = { surf: 0, hike: 0, city: 0 };
  let total = 0, n = 0;
  for (const r of R) {
    const t = BY.get(r.id);
    for (let k = r.from; k <= r.to; k++) {
      const cm = cal(k), c = mcost(t, cm, r.len);
      per[k] = c; total += c; n++;
      act.surf += t.surf[S.level][cm]; act.hike += t.hike[cm]; act.city += t.city;
    }
  }
  let dist = 0, flights = 0, hrs = 0;
  for (let i = 1; i < R.length; i++) { const d = km(BY.get(R[i - 1].id), BY.get(R[i].id)); dist += d; flights += (80 + .09 * d) * HH[S.hh].pax; hrs += d / 750 + 1.5 }
  const vp = visaPlan(m), iss = issues(m, vp);
  return { R, vp, per, n, total, avg: n ? total / n : 0, surf: act.surf, hike: act.hike, city: n ? act.city / n : 0, moves: Math.max(0, R.length - 1),
    dist, flights, hrs, issues: iss, problems: iss.filter(i => i.kind === 'over').length, over: per.filter(v => v != null && v > S.target).length, gaps: m.length - n };
}

/* a simple plan generator: a stay at a time, the best town for this kind of plan. avoid: towns to steer away from, by how many points */
function generate(kind, avoid = null, pen = 0) {
  const N = S.months, m = new Array(N).fill(null), used = new Set(), K = KINDS[kind], regions = new Set();
  const regionOf = t => REGIONS.findIndex(([, cs]) => cs.includes(t.country));
  let k = 0, prev = null;
  const pick = L => {
    let best = null, bs = -Infinity;
    for (const t of TOWNS) {
      if (t.id === prev) continue;
      const tm = m.slice(); for (let j = 0; j < L; j++) tm[k + j] = t.id;
      if (t.stay.zone === 'ca4' && prev && BY.get(prev).stay.zone === 'ca4') continue;
      const vp = visaPlan(tm);                            // a longer visa is only worth it for a long stay, in a plan that wants them
      if (vp.over.length || vp.long.some(r => !K.long || r.n < 4)) continue;
      let act = 0, cost = 0; const cms = [];
      for (let j = 0; j < L; j++) { const cm = cal(k + j); cms.push(cm); act += actScore(t, cm); cost += mcost(t, cm, L) }
      act /= L; cost /= L;
      let s = K.score({ t, act, cost, cms, hop: prev ? km(BY.get(prev), t) / 1000 : 0, over: Math.max(0, cost - S.target) / S.target, fresh: !regions.has(regionOf(t)) });
      if (used.has(t.id)) s -= 12;
      if (vp.at[k].long) s -= 10; else if (vp.at[k].ext) s -= 4;
      if (avoid?.has(t.id)) s -= pen;
      if (s > bs) { bs = s; best = t }
    }
    return best;
  };
  while (k < N) {
    const left = N - k;
    let L = left <= 3 ? left : left === 4 ? 2 : 3, best = null;
    if (K.long && left > 3) for (const l of [6, 5, 4]) { if (l > left || left - l === 1) continue; best = pick(l); if (best) { L = l; break } }
    best ||= pick(L);
    if (!best) break;
    for (let j = 0; j < L; j++) m[k + j] = best.id;
    used.add(best.id); regions.add(regionOf(best)); prev = best.id; k += L;
  }
  return m;
}
const LET = 'ABCD';
const nameOf = i => 'Plan ' + LET[i], titleOf = p => p.own ? OWN.name : KINDS[p.k].name, subOf = p => p.own ? `built on ${p.from}` : KINDS[p.k].sub;
const ownPlan = () => S.plans?.[3] || null;
const towns = m => new Set(m.filter(Boolean));
const shared = (a, b) => { const A = towns(a), B = towns(b); return [...A].filter(id => B.has(id)).length / Math.max(1, Math.min(A.size, B.size)) };
// a plan of this kind that shares at most half its towns with any plan in others, steering away from their towns only as hard as it takes
function fresh(kind, others) {
  const avoid = new Set(others.flatMap(m => m.filter(Boolean)));
  let m = generate(kind);
  for (const pen of [15, 30, 60, 120]) { if (others.every(o => shared(m, o) <= .5)) break; m = generate(kind, avoid, pen) }
  return m;
}
// deal new plans into the slots that aren't kept: the kinds shown longest ago come up first
function deal() {
  const old = S.plans || [], keep = [0, 1, 2].map(i => old[i]?.keep ? old[i] : null), on = new Set([0, 1, 2].map(i => old[i]?.k));
  const age = k => S.dealt.lastIndexOf(k), pool = Object.keys(KINDS).filter(k => (!KINDS[k].need || acts().includes(KINDS[k].need)) && !on.has(k)).sort((a, b) => age(a) - age(b));
  const out = [...keep], seen = old.slice(0, 3).map(p => p.months);
  for (let i = 0; i < 3; i++) {
    if (out[i]) continue;
    const k = pool.shift(), months = fresh(k, [...seen, ...(S.last[k] ? [S.last[k]] : [])]);
    out[i] = { k, months }; seen.push(months); S.last[k] = months; S.dealt = [...S.dealt.filter(x => x !== k), k];
  }
  if (old[3]) out.push(old[3]);
  S.plans = out;
}
// new choices in Setup drop the options, but not the plans you kept or made, as long as the dates still fit them
function dropPlans() {
  if (S.plans) S.stash = { start: S.stamped?.start, months: S.stamped?.months, plans: S.plans.map(p => p.keep || p.own ? p : null) };
  S.plans = null;
}
function buildPlans() {
  const st = S.stash, back = st && st.start === S.start && st.months === S.months ? st.plans : [];
  S.last = {}; S.dealt = []; S.plans = []; S.stash = null; S.active = 0;
  const slots = [0, 1, 2].map(i => back[i] || null);     // plans kept from before the change of setup stay put
  const pool = Object.keys(KINDS).filter(k => (!KINDS[k].need || acts().includes(KINDS[k].need)) && !slots.some(p => p?.k === k));
  for (let i = 0; i < 3; i++) if (!slots[i]) { const k = pool.shift(); slots[i] = { k, months: fresh(k, slots.filter(Boolean).map(p => p.months)) } }
  S.plans = slots;
  S.plans.forEach(p => { S.last[p.k] = p.months; S.dealt.push(p.k) });
  if (back[3]) S.plans.push(back[3]);
  S.stamped = { start: S.start, months: S.months };
}
const plan = () => S.plans[S.active];

/* ---------- a note at the foot of the stage, with something to do about it ---------- */
let sayT = 0;
function say(text, ...acts) {
  const el = $('#say'); clearTimeout(sayT);
  el.innerHTML = `<span>${text}</span>${acts.map(([t], i) => `<button data-i="${i}">${t}</button>`).join('')}<button class="x" aria-label="Dismiss">×</button>`;
  el.classList.add('on');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { hush(); acts[b.dataset.i]?.[1]() });
  sayT = setTimeout(hush, 9000);
}
function hush() { clearTimeout(sayT); $('#say').classList.remove('on') }
// run a change to the plans that can be taken back from the note
function undoable(fn, text) {
  const was = JSON.stringify([S.plans, S.active, S.dealt, S.last]);
  fn(); S.gm = null; camBump++; save(); intro(); renderPlan();
  say(text, ['Undo', () => { [S.plans, S.active, S.dealt, S.last] = JSON.parse(was); S.gm = null; camBump++; save(); render() }]);
}
function newOptions() {
  stopPlay();
  const n = S.plans.slice(0, 3).filter(p => !p.keep).length;
  undoable(deal, n === 3 ? 'Three new options.' : `${cap(WORDS[n])} new option${n === 1 ? '' : 's'}; the plan${n === 2 ? '' : 's'} you kept stayed.`);
}
// Plan D: your own copy of an option. The options themselves stay as they were laid out
function customise(i) {
  const make = () => { const src = S.plans[i]; S.plans[3] = { own: true, from: titleOf(src), base: [...src.months], months: [...src.months] }; S.active = 3 };
  const toGrid = () => $('#main .sect')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (!ownPlan()) { make(); S.gm = null; save(); render(); toGrid(); return }
  if (i === 3) { toGrid(); return }
  say(`Plan D already holds your version of ${ownPlan().from}.`, ['Open Plan D', () => { pickPlan(3); toGrid() }], [`Replace it with ${titleOf(S.plans[i])}`, () => { undoable(make, 'Plan D replaced.'); toGrid() }]);
}
function pickPlan(i) { if (S.active === i) return; S.active = i; S.gm = null; stopPlay(); hush(); save(); render() }

/* ---------- tooltip ---------- */
const tip = $('#tip');
document.addEventListener('mousemove', e => {
  const el = e.target.closest('[data-tip]');
  if (!el) { tip.style.display = 'none'; return }
  tip.innerHTML = el.dataset.tip; tip.style.display = 'block';
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.min(innerWidth - w - 12, e.clientX + 14) + 'px';
  tip.style.top = (e.clientY + h + 24 > innerHeight ? e.clientY - h - 12 : e.clientY + 16) + 'px';
});

/* ---------- shell ---------- */
let warmT = 0, G = null, playT = 0, camBump = 0, PL = null, shownId = null;   // PL: the town in close-up { id, k: plan month, cm: calendar month }
const stopPlay = () => { if (playT) { clearInterval(playT); playT = 0 } };
const withGlobe = fn => { if (G) G.then(ok => ok && fn()) };
const lenText = n => n === 12 ? '1 year' : n === 24 ? '2 years' : n > 12 && n % 12 === 0 ? `${n / 12} years` : `${n} months`;
const lenWords = n => n === 12 ? 'one year' : n === 24 ? 'two years' : `${WORDS[n]} months`;
const monRange = r => r.len === 1 ? MON[cal(r.from)] : `${MON[cal(r.from)]} – ${MON[cal(r.to)]}`;
const mid = (l, r) => Math.max(.32, Math.min(.68, (l + (innerWidth - r)) / 2 / innerWidth));   // globe centre between the side panels
addEventListener('scroll', () => $('#top').classList.toggle('solid', scrollY > 40), { passive: true });
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => D && render(), 180) });

// the entrance: each view's story rises in, in order, while the route draws itself on the globe.
// A render inside it rebuilds the panels, so --el tells the new ones how far along the entrance already is.
let introAt = -1e4, lastView = null;
function intro() {
  introAt = performance.now(); document.body.classList.add('intro');
  clearTimeout(intro.t); intro.t = setTimeout(() => document.body.classList.remove('intro'), 2400);
}
const stamp = () => document.body.style.setProperty('--el', Math.round(Math.min(5000, performance.now() - introAt)) + 'ms');
function render() {
  if (S.view !== lastView) { lastView = S.view; intro() }
  stamp();
  if (S.view !== 'plan') { stopPlay(); if (PL) leavePlace() }
  $('#theme').innerHTML = [['night', 'Night'], ['day', 'Day']].map(([k, t]) => `<button data-th="${k}" class="${(S.theme || 'night') === k ? 'on' : ''}">${t}</button>`).join('');
  $('#theme').querySelectorAll('button').forEach(b => b.onclick = () => { if (S.theme === b.dataset.th) return; S.theme = b.dataset.th; save(); applyTheme(); render() });
  $('#nav').innerHTML = [['setup', 'Setup'], ['plan', 'Plan']].map(([k, t]) =>
    `<button data-view="${k}" class="${S.view === k ? 'on' : ''}">${t}</button>`).join('');
  $('#nav').querySelectorAll('button').forEach(b => b.onclick = () => { if (!S.plans) buildPlans(); if (PL) leavePlace(); S.view = b.dataset.view; S.gm = null; hush(); save(); render(); scrollTo(0, 0); trackUrl() });
  ({ setup: renderSetup, plan: renderPlan })[S.view]();
  $('#foot').innerHTML = `${TOWNS.length} towns, with partly real data. Surf: good days a month for beginners and intermediates, counted from 2022–25 wave and wind history at each break. Weather: Open-Meteo. Hiking: weather only, trails not counted yet. City: a stand-in index from places to eat, town size and airport time. Costs: estimates for a furnished let, ${HH[S.hh].label.toLowerCase()}. Holiday stays and longer visas are for ${passWords()}, read in December 2026; rules change, so check the official page before you book. Land outline: Natural Earth. Close-ups: OpenFreeMap and OpenStreetMap (places to eat, shops, holiday lets, neighbourhoods, trails, airports), terrain from Mapzen on AWS open data. Rental prices by area and their quality are placeholders.`;
}

/* ---------- setup: four choices beside a globe that answers as you move them ---------- */
function renderSetup() {
  const [lo, hi] = TGT[S.cur], tv = Math.round(S.target * rate() / 250) * 250;
  const startOpts = Array.from({ length: 13 }, (_, i) => monthAhead(i + 1));
  $('#ov').innerHTML = `<div class="scrim"></div>
    <div class="lhs"><div class="eyebrow">Long stays, planned around the seasons</div>
      <h1 class="display xl">Live somewhere<br><em>for a season.</em></h1>
      <p class="lede" style="max-width:350px">Two months to two years in places with good surf, dry trails or a real city close by, at a cost you choose. Four choices, and we lay out three ways to spend the time.</p>
      <p class="muted" style="max-width:350px;font-size:11.5px;margin-top:12px">Holiday stays depend on your passport; these are for ${passWords()}. Nomad visas also ask for income or savings.</p></div>
    <div class="fitbig"><div class="n num" id="fitn"></div><div class="t" id="fitt"></div></div>
    <div class="glass setp">
      <div class="sb"><div class="sh"><b>Who's going</b><span>sets bedrooms and everyday costs</span></div>
        <div class="chips">${Object.entries(HH).map(([k, h]) => `<button class="chip ${S.hh === k ? 'on' : ''}" data-hh="${k}">
          <div class="ppl">${h.dots.map(d => `<i style="width:${d}px;height:${d}px"></i>`).join('')}</div>
          <div class="t">${h.label}</div><div class="s">${h.sub}</div></button>`).join('')}</div></div>
      <div class="sb"><div class="sh"><b>What you'll do</b><span>choose any · each keeps its colour</span></div>
        <div class="acts">${Object.entries(ACT).map(([k, a]) => { const on = S.acts.includes(k); return `<div class="act ${on ? 'on' : ''}" data-act="${k}" role="button" tabindex="0">
          <span class="cb" style="background:${a.col}"></span><span><div class="t">${a.label}</div><div class="s">${a.sub}</div></span><span class="tick">${on ? ICON.check : ''}</span>
          ${k === 'surf' ? `<div class="lvl"><div class="seg">${[['b', 'Beginner'], ['i', 'Intermediate']].map(([l, t]) => `<button data-lvl="${l}" class="${S.level === l ? 'on' : ''}">${t}</button>`).join('')}</div></div>` : ''}
        </div>` }).join('')}</div></div>
      <div class="sb"><div class="sh"><b>Monthly spend</b><div class="seg">${['AUD', 'USD'].map(c => `<button data-cur="${c}" class="${S.cur === c ? 'on' : ''}">${c}</button>`).join('')}</div></div>
        <div class="bigv num" id="tv">${sym()}${tv.toLocaleString('en-AU')}</div>
        <input type="range" id="tgt" min="${lo}" max="${hi}" step="250" value="${tv}" aria-label="Monthly spend">
        <div class="ticks num"><span>${sym()}${lo.toLocaleString('en-AU')}</span><span>${sym()}${hi.toLocaleString('en-AU')}</span></div>
        <div class="muted" style="font-size:11px;margin-top:6px">Rent, food and everyday life. Flights between stays are counted apart.</div></div>
      <div class="sb"><div class="sh"><b>When</b><span class="num" id="lenv">${lenText(S.months)}</span></div>
        <div style="display:grid;grid-template-columns:auto minmax(0,1fr);gap:16px;align-items:center"><select id="start" aria-label="Starting month">${startOpts.map(v => `<option value="${v}" ${S.start === v ? 'selected' : ''}>from ${MON[+v.slice(5) - 1]} ${v.slice(0, 4)}</option>`).join('')}</select>
        <div><input type="range" id="len" min="2" max="24" step="1" value="${S.months}" aria-label="Length of stay" style="margin-top:4px"><div class="ticks"><span>2 mo</span><span>1 yr</span><span>2 yrs</span></div></div></div></div>
      <div class="ctaw"><button class="cta" id="go"><span>Lay out three plans</span>${ICON.arrow}</button></div>
    </div>`;
  $('#main').innerHTML = '';
  const o = $('#ov');
  const changed = () => { dropPlans(); save(); renderSetup() };
  o.querySelectorAll('[data-hh]').forEach(b => b.onclick = () => { S.hh = b.dataset.hh; changed() });
  o.querySelectorAll('[data-act]').forEach(b => b.onclick = e => {
    if (e.target.closest('[data-lvl]')) return;
    const k = b.dataset.act; S.acts = S.acts.includes(k) ? S.acts.filter(x => x !== k) : [...S.acts, k];
    S.acts.sort((a, c) => Object.keys(ACT).indexOf(a) - Object.keys(ACT).indexOf(c)); changed() });
  o.querySelectorAll('[data-lvl]').forEach(b => b.onclick = () => { S.level = b.dataset.lvl; if (!S.acts.includes('surf')) S.acts.unshift('surf'); changed() });
  o.querySelectorAll('[data-cur]').forEach(b => b.onclick = () => { S.cur = b.dataset.cur; changed() });
  const tg = $('#tgt');
  tg.oninput = () => { S.target = +tg.value / rate(); setupTargetBits() };
  tg.onchange = () => { dropPlans(); save() };
  $('#len').oninput = e => { S.months = +e.target.value; $('#lenv').textContent = lenText(S.months); setLen(e.target) };
  $('#len').onchange = () => changed();
  $('#start').onchange = e => { S.start = e.target.value; changed() };
  $('#go').onclick = () => { if (!S.plans) buildPlans(); S.view = 'plan'; S.lens = acts()[0]; S.gm = null; save(); render(); scrollTo(0, 0); trackUrl() };
  setLen($('#len'));
  setupTargetBits();
}
const setLen = el => el.style.setProperty('--p', ((el.value - 2) / 22 * 100) + '%');
function setupTargetBits() {
  const [lo, hi] = TGT[S.cur], tv = Math.round(S.target * rate() / 250) * 250, tg = $('#tgt');
  tg.style.setProperty('--p', ((tv - lo) / (hi - lo) * 100) + '%');
  $('#tv').textContent = sym() + tv.toLocaleString('en-AU');
  const fit = TOWNS.filter(t => typical(t) <= S.target);
  $('#fitn').textContent = fit.length;
  $('#fitt').innerHTML = `of ${TOWNS.length} towns fit <b>${money(S.target, 250)}</b> a month<br>for a ${HH[S.hh].label.toLowerCase()}, on a 4–6 month let
    <div style="display:flex;gap:16px;margin-top:10px;font-size:11px;color:var(--ink3)"><span style="display:flex;align-items:center;gap:6px"><i class="sw" style="background:${FIT};box-shadow:0 0 8px ${FIT}"></i>fits</span>
    <span style="display:flex;align-items:center;gap:6px"><i class="sw" style="border:1px solid var(--ink3)"></i>over it</span><span>larger: more of what you chose</span></div>`;
  withGlobe(setupScene);
}
function setupScene() {
  setScene({
    pos: { x: mid(430, 436), y: .54, r: .37 }, center: [-38, 12], scale: 1, camKey: 'setup', spin: true,
    dots: TOWNS.map(t => { const fit = typical(t) <= S.target, a = mean(MON.map((_, cm) => actScore(t, cm)));
      return { id: t.id, lon: t.lon, lat: t.lat, c: fit ? FIT : OVER, g: fit ? .25 + a * .75 : .2 + a * .3, o: fit ? 1 : .85, ring: !fit } }),
    routes: [], stops: [],
    tip: id => { const t = BY.get(id); return `<b>${esc(t.town)}</b> <span class='tm'>${cname(t.country)}</span><br>about ${money(typical(t))} a month${typical(t) > S.target ? ' · over your target' : ''}` },
  });
}

/* ---------- plan ---------- */
let paint = null;
document.addEventListener('mouseup', () => { if (paint) { paint = null; save(); if (S.view === 'plan') renderPlan() } });
document.addEventListener('keydown', e => {
  if (!PL || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,select')) return;
  if (e.key === 'Escape') wholePlan();
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const R = runs(plan().months), i = R.findIndex(r => r.id === PL.id && PL.k >= r.from && PL.k <= r.to), x = i < 0 ? null : R[i + (e.key === 'ArrowLeft' ? -1 : 1)]; if (x) enterPlace(x.id, x.from) }
});
function goodness(a, v) { return a === 'cost' ? Math.max(0, Math.min(1, (1.6 * S.target - v) / (1.2 * S.target))) : Math.max(0, Math.min(1, v / ACT[a].cap)) }
function shade(a, v) { if (a !== 'cost' && !v) return RAMP[a][0]; return RAMP[a][1 + Math.min(5, Math.floor(goodness(a, v) * 6))] }   // cost: your target sits mid-ramp
const lensVal = (a, t, k, L = 3) => a === 'cost' ? mcost(t, cal(k), L) : val(a, t, cal(k));
const lensWords = (a, t, k, L) => a === 'cost' ? `${money(lensVal(a, t, k, L))} that month` : a === 'city' ? `city life ${t.city} of 100` : `${val(a, t, cal(k))} ${ACT[a].unit}`;
const lensName = a => a === 'cost' ? 'Cost' : ACT[a].short;

function renderPlan() {
  stamp();
  const p = plan(), m = p.months, N = m.length, st = stats(m), A = acts();
  if (!A.includes(S.lens) && S.lens !== 'cost') S.lens = A[0];
  if (S.gm != null && S.gm >= N) S.gm = null;
  if (PL) placeStage(p, st); else planStage(p, st);
  if (PL) placeBody(p); else planBody(p, st);
  withGlobe(() => planScene(st));
  if (PL) placeMap(); else { clearTimeout(warmT); warmT = setTimeout(() => { warmPlace(); warmTowns() }, 1500) }
}

// the plans side by side, at the top of the itinerary: pick one, keep it, deal new ones, or make your own as Plan D.
// In each column the better value is lit
function plansTable() {
  const A = acts(), P = S.plans.map(p => ({ p, s: stats(p.months) })), kept = S.plans.slice(0, 3).filter(p => p.keep).length;
  const cols = [['A month', 'lo', s => s.avg, v => kmoney(v), null, 'Cost a month, on average'],
    ...A.map(a => [ACT[a].short, 'hi', s => a === 'city' ? s.city : s[a], v => String(Math.round(v)), COL[a], a === 'city' ? 'City life, of 100' : `Good ${ACT[a].short.toLowerCase()} days in all`]),
    ['Moves', 'lo', s => s.moves, v => String(v), null, 'Flights between stays'],
    ['Visas', 'lo', s => s.problems * 100 + s.vp.long.length, v => v >= 100 ? `<span class="bad" style="display:flex;align-items:center;gap:3px">${ICON.warn.replace(/14/g, '11')}${Math.floor(v / 100)}</span>` : v ? String(v) : ICON.ok.replace(/14/g, '11'), null, 'Longer visas to apply for. A tick: holiday stays are enough. A warning: a stay no visa covers']];
  const win = cols.map(([lbl, dir, get]) => {
    const vals = P.map(x => get(x.s)), best = dir === 'lo' ? Math.min(...vals) : Math.max(...vals);
    const near = v => Math.abs(v - best) <= Math.max(Math.abs(best) * .02, lbl === 'Moves' || lbl === 'Visas' ? 0 : 1);
    return vals.every(near) ? vals.map(() => false) : vals.map(near);
  });
  const grid = `style="grid-template-columns:minmax(0,1.3fr) repeat(${cols.length - 1},minmax(0,1fr))"`;
  const rows = P.map(({ p, s }, i) => `<div class="po ${i === S.active ? 'on' : ''}" data-pl="${i}">
      <button class="pm" aria-pressed="${i === S.active}"><i class="lt">${LET[i]}</i><b>${titleOf(p)}</b><small>${esc(subOf(p))}</small></button>
      ${p.own ? `<button class="kb" data-bin aria-label="Remove Plan D" data-tip="Remove Plan D">×</button>`
        : `<button class="kb ${p.keep ? 'on' : ''}" data-keep="${i}" aria-pressed="${!!p.keep}" data-tip="${p.keep ? 'Kept: new options leave this plan alone. Click to let it go' : 'Keep this plan when you ask for new options'}">${ICON.keep}${p.keep ? 'Kept' : 'Keep'}</button>`}
      <div class="pv2 num" ${grid}>${cols.map(([, , get, fmt, c], j) => `<span class="${win[j][i] ? 'win' : ''}">${win[j][i] && c ? `<span class="sw" style="background:${c}"></span>` : ''}${fmt(get(s))}</span>`).join('')}</div></div>`).join('');
  return `<div class="ph"><span class="eyebrow">Plans</span><button class="btn sm" id="deal" ${kept === 3 ? 'disabled' : ''} data-tip="${kept === 3 ? 'All three are kept: let one go to make room' : kept ? 'Replaces the plans you haven’t kept' : 'Three different plans for the same setup. Keep any you want to hold on to'}">${ICON.deal}New options</button></div>
    <div class="plist"><div class="pv2 hd" ${grid}>${cols.map(([lbl, , , , c, tip]) => `<span data-tip="${tip}">${c ? `<span class="sw" style="background:${c}"></span>` : ''}${lbl}</span>`).join('')}</div>${rows}
    ${ownPlan() ? '' : `<button class="po mk" id="mkown"><i class="lt">D</i><b>Customise a plan</b><small>start from ${titleOf(plan())}, change any month</small></button>`}</div>`;
}
// the trail: the whole plan and each stop on it, in the same place on the plan and in every town
function trail(R) {
  const p = plan(), at = PL ? R.findIndex(r => r.id === PL.id && PL.k >= r.from && PL.k <= r.to) : -1, i0 = PL && at < 0 ? R.findIndex(r => r.id === PL.id) : at;
  const tight = R.length > (innerWidth > 1500 ? 6 : innerWidth > 1360 ? 5 : 4);
  return `<nav class="glass trail ${tight ? 'tight' : ''}" style="left:${planX() * 100}%" aria-label="The whole plan and its towns">
    <button data-whole class="${PL ? '' : 'on'}" ${PL ? '' : 'aria-current="page"'} data-tip="${PL ? `Back to all of ${nameOf(S.active)}<br><span class='tm'>Esc</span>` : `${nameOf(S.active)}, ${titleOf(p)}`}">${ICON.globe}Whole plan</button>
    ${R.map((r, i) => { const t = BY.get(r.id), on = i === i0; return `<button data-stop="${i}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''} data-tip="<b>${esc(t.town)}</b> <span class='tm'>${cname(t.country)}</span><br>${monRange(r)}"><i>${i + 1}</i><span>${esc(t.town)}</span></button>` }).join('')}
    ${PL && i0 < 0 ? `<button class="on look" aria-current="page"><span>${esc(BY.get(PL.id).town)}</span><small>not in this plan</small></button>` : ''}</nav>`;
}
function bindTrail(R) {
  const o = $('#ov');
  o.querySelectorAll('[data-whole]').forEach(b => b.onclick = () => PL ? wholePlan() : S.gm != null && (stopPlay(), S.gm = null, camBump++, renderPlan()));
  o.querySelectorAll('[data-stop]').forEach(b => b.onclick = () => { const r = R[+b.dataset.stop]; if (!PL || PL.id !== r.id || PL.k !== r.from) enterPlace(r.id, r.from) });
}
// what a stay needs, for the itinerary: the holiday stay, or the longer visa and what to show for it
const stayText = t => cap(t.stay.t || t.stay.days + ' days');
function visaRows(t, r) {
  const v = r.v, kv = (a, b) => `<div class="kv"><span>${a}</span><span>${esc(b)}</span></div>`;
  if (v.kind === 'free') return kv('Visa', 'none needed');
  if (r.long) return kv('Visa', `${v.name}, ${v.len}`) + kv('To show', toShow(v, t.country) + (v.check ? ' (sources differ)' : ''));
  return kv(r.ext ? 'Holiday stay, extended' : 'Holiday stay', t.stay.t || t.stay.days + ' days');
}
// the same for the town page: both steps, with the one your stay uses marked
function visaPanel(t, r) {
  const v = visaOf(t.country), on = r && (r.long ? 'l' : 'h');
  const step = (k, name, text) => `<div class="vs2 ${on === k ? 'on' : ''}"><b>${name}</b><span>${text}</span></div>`;
  return `<div class="ds"><div class="dh"><span>Visas</span>${r ? `<small class="muted" style="margin-left:auto">${v.kind === 'free' ? 'none needed' : r.long ? `yours: ${visaNoun(v)}` : r.ext ? 'yours: holiday stay, extended' : 'yours: holiday stay'}</small>` : ''}</div>
    ${v.kind === 'free' ? `<div>${esc(stayText(t))}.</div>` : step('h', 'Holiday', `${esc(stayText(t))}.`) + step('l', 'Longer', v.max
      ? `${esc(cap(v.name))}: ${esc(v.len)}. To show: ${esc(toShow(v, t.country))}.${v.check ? ' Sources differ, so check first.' : ''}` : `${esc(cap(v.why))}.`)}
    ${v.src ? `<a class="vsrc" href="${esc(v.src)}" target="_blank" rel="noopener">Source for longer stays</a>` : ''}</div>`;
}
function planStage(p, st) {
  const A = acts(), m = p.months, N = m.length, lens = S.lens, gm = S.gm, R = st.R;
  const cur = gm != null ? runAt(m, gm) : null;
  const countries = [...new Set(R.map(r => BY.get(r.id).country))].map(cname);
  const first = R.length && BY.get(R[0].id), lastT = R.length && BY.get(R[R.length - 1].id);
  const l3 = !R.length ? 'Nowhere yet.' : countries.length <= 3 ? list(countries) + '.' : `${cap(WORDS[countries.length])} countries.`;
  const lede = !R.length ? 'Paint months onto towns in the grid below to add stays.'
    : R.length === 1 ? `All of it in ${esc(first.town)}, from ${MONL[startM()]} ${startY()}.`
    : `From ${esc(first.town)} to ${esc(lastT.town)}, starting ${MONL[startM()]} ${startY()}. ${cap(WORDS[st.moves] || String(st.moves))} flight${st.moves === 1 ? '' : 's'}, ${Math.round(st.dist).toLocaleString('en-AU')} km in all, about ${money(st.flights, 100)} in fares for ${HH[S.hh].who}.`;
  const mx = Math.max(S.target, st.avg) * 1.18, over = st.avg > S.target;
  const problems = st.issues.filter(i => i.kind === 'over'), notes = st.issues.filter(i => i.kind === 'info');
  const flag = problems.length ? `<div class="flag bad">${ICON.warn}${problems.length} visa ${problems.length === 1 ? 'problem' : 'problems'} to fix, listed below</div>`
    : `<div class="flag">${ICON.ok}<span>Visas: ${visaWords(st.vp)}</span>${notes.length ? ` · ${notes.length} tax ${notes.length === 1 ? 'note' : 'notes'} below` : ''}</div>`;

  // itinerary: one row per stay; the dots are the lens measure for that stay
  const rows = R.map((r, i) => {
    const t = BY.get(r.id), ks = Array.from({ length: r.len }, (_, j) => r.from + j), c = mean(ks.map(k => st.per[k]));
    const g = mean(ks.map(k => goodness(lens, lensVal(lens, t, k, r.len)))), lit = Math.round(g * 10), on = cur && cur.from === r.from;
    const bad = st.issues.some(x => x.kind === 'over' && x.k >= r.from && x.k <= r.to);
    const lv = lens === 'cost' ? `${money(c)} a month` : lens === 'city' ? `city life ${t.city} of 100` : `${Math.round(mean(ks.map(k => val(lens, t, cal(k)))))} ${ACT[lens].unit} a month`;
    let x = `<button class="it ${on ? 'on' : ''} ${bad ? 'bad' : ''}" data-open="${r.from}" aria-label="Open ${esc(t.town)}">
      <span class="ix">${String(i + 1).padStart(2, '0')}</span>
      <span class="iw"><b>${esc(t.town)}</b><small>${cname(t.country)} · ${monRange(r)}${st.vp.at[r.from].long ? ` · ${visaNoun(st.vp.at[r.from].v)}` : ''}</small></span>
      <span class="dotbar" data-tip="${esc(t.town)}: ${lv}">${Array.from({ length: 10 }, (_, j) => `<i style="${j < lit ? `background:${COL[lens]}` : ''}"></i>`).join('')}</span>
      <span class="ic num">${bad ? ICON.warn.replace(/14/g, '11') + ' ' : ''}${kmoney(c)}</span><span class="go">${CHEV}</span></button>`;
    if (on) {
      const inM = new Set(ks.map(cal));
      x += `<div class="itx"><div class="mstrip">${MON.map((_, cm) => `<div class="${inM.has(cm) ? 'in' : ''}" style="background:${shade(lens, lens === 'cost' ? mcost(t, cm, r.len) : val(lens, t, cm))}" data-tip="${esc(t.town)} · ${MONL[cm]}<br>${lens === 'cost' ? money(mcost(t, cm, r.len)) + ' a month' : lens === 'city' ? 'city life ' + t.city + ' of 100' : val(lens, t, cm) + ' ' + ACT[lens].unit}"></div>`).join('')}
        ${[...ML].map(l => `<span>${l}</span>`).join('')}</div>
        ${A.filter(a => a !== 'city').map(a => `<div class="kv"><span>${ACT[a].label}</span><span>${Math.round(mean(ks.map(k => val(a, t, cal(k)))))} good days a month</span></div>`).join('')}
        ${A.includes('city') ? `<div class="kv"><span>City life</span><span>${t.city} of 100</span></div>` : ''}
        <div class="kv"><span>Cost</span><span>${money(c)} a month${ks.some(k => t.cost.peak.includes(cal(k))) ? ' · high season' : ''}</span></div>
        ${visaRows(t, st.vp.at[r.from])}
        ${t.life.airport ? `<div class="kv"><span>Airport</span><span>${esc(t.life.airport)}</span></div>` : ''}
        ${S.hh === 'young' ? `<div class="kv"><span>Hospital</span><span>${t.life.hospital_min ?? '–'} min</span></div>` : ''}
        ${S.hh === 'older' ? `<div class="kv"><span>International school</span><span>${t.life.school_min ?? '–'} min</span></div>` : ''}
        <button class="closer" data-closer="${r.from}"><span>Look closer at ${esc(t.town)}</span>${ICON.arrow}</button></div>`;
    }
    return x;
  }).join('');

  // one line of insight: the best and leanest month for the lens
  const mv = m.map((id, k) => id ? { k, t: BY.get(id), v: lensVal(lens, BY.get(id), k, runAt(m, k).len) } : null).filter(Boolean);
  let capTxt = '';
  if (mv.length > 1 && lens !== 'city') {
    const hiB = lens === 'cost' ? (a, b) => a.v - b.v : (a, b) => b.v - a.v, srt = [...mv].sort(hiB), b = srt[0], w = srt[srt.length - 1];
    capTxt = lens === 'cost' ? `Cheapest month: <b>${MON[cal(b.k)]} in ${esc(b.t.town)}</b>, ${money(b.v)}. Dearest: <b>${MON[cal(w.k)]} in ${esc(w.t.town)}</b>, ${money(w.v)}${w.t.cost.peak.includes(cal(w.k)) ? ', high season' : ''}.`
      : `Best month for ${ACT[lens].short.toLowerCase()}: <b>${MON[cal(b.k)]} in ${esc(b.t.town)}</b>, ${b.v} good days. Leanest: <b>${MON[cal(w.k)]} in ${esc(w.t.town)}</b>, ${w.v}.`;
  }

  $('#ov').innerHTML = `<div class="scrim"></div>
    <div class="lhs"><div class="eyebrow">${nameOf(S.active)} · ${titleOf(p)}</div>
      <h1 class="display">${cap(lenWords(N))}.<br>${R.length ? `${cap(WORDS[R.length])} home${R.length === 1 ? '' : 's'}.` : 'No homes yet.'}<br><em>${l3}</em></h1>
      <p class="lede">${lede}</p>
      <div class="stats" style="grid-template-columns:1fr;gap:0">
        <div class="st"><div class="sl" style="justify-content:space-between"><span>Cost a month, on average</span><span>target ${kmoney(S.target)}</span></div>
          <div class="sv xl num ${over ? 'bad' : ''}">${money(st.avg)}</div>
          <div class="meter"><i style="width:${st.avg / mx * 100}%;${over ? 'background:var(--brick)' : ''}"></i><b style="left:${S.target / mx * 100}%"></b></div>
          <div class="ss">${over ? `${money(st.avg - S.target)} over your target` : `${money(S.target - st.avg)} under your target`}</div>${stayPutLine(m, R, 'cost')}</div>
      </div>
      <div class="stats" style="grid-template-columns:repeat(${A.length},minmax(0,1fr));margin-top:18px;padding-top:16px">
        ${A.map(a => `<div class="st"><div class="sl"><span class="sw" style="background:${COL[a]}"></span>${ACT[a].short}</div>
          <div class="sv num">${a === 'city' ? Math.round(st.city) : st[a]}<small>${a === 'city' ? 'of 100' : 'days'}</small></div>
          <div class="ss">${a === 'city' ? 'city life, on average' : `good days · ${Math.round(st[a] / Math.max(1, st.n))} a month`}</div>${stayPutLine(m, R, a)}</div>`).join('')}
      </div>
      ${flag}
    </div>
    <div class="glass rhs">${plansTable()}<div class="ph" style="margin-top:14px"><span class="eyebrow">Itinerary · ${nameOf(S.active)}</span><span class="muted" style="font-size:10.5px">dots: ${lens === 'cost' ? 'how far under your target' : lens === 'city' ? 'city life' : ACT[lens].unit + ' a month'}</span></div>${rows || '<div class="muted" style="padding:10px">No stays yet.</div>'}</div>
    ${trail(R)}
    ${capTxt ? `<div class="glass cap" style="left:${planX() * 100}%">${capTxt}</div>` : ''}
    ${dockHtml(m, st)}`;
  const o = $('#ov');
  o.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const f = +b.dataset.open; enterPlace(m[f], f) });
  o.querySelectorAll('[data-closer]').forEach(b => b.onclick = () => { const f = +b.dataset.closer; enterPlace(m[f], f) });
  o.querySelectorAll('[data-pl]').forEach(b => b.onclick = e => { if (!e.target.closest('.kb')) pickPlan(+b.dataset.pl) });
  o.querySelectorAll('[data-keep]').forEach(b => b.onclick = () => { const q = S.plans[+b.dataset.keep]; q.keep = !q.keep; save(); renderPlan() });
  o.querySelectorAll('[data-bin]').forEach(b => b.onclick = () => undoable(() => { S.plans.length = 3; S.active = Math.min(S.active, 2) }, 'Plan D removed.'));
  $('#deal').onclick = newOptions;
  if ($('#mkown')) $('#mkown').onclick = () => customise(S.active);
  bindTrail(R);
  bindDock(m);
}

// the month player: stays above, a column of dots per month (the lens measure), month letters below
function dockHtml(m, st) {                              // the month player: play, which town when (click to jump), and the lens for the whole page
  const A = acts(), N = m.length, lens = S.lens, gm = S.gm, R = st.R, cur = gm != null ? runAt(m, gm) : null;
  let tl = '', k = 0;
  while (k < N) {
    const r = R.find(x => x.from === k);
    if (r) { tl += `<div class="sg ${cur && cur.from !== r.from ? 'off' : ''}" data-it="${r.from}" style="grid-column:${k + 1}/span ${r.len}">${esc(BY.get(r.id).town)}</div>`; k += r.len }
    else { let e = k; while (e < N && !m[e]) e++; tl += `<div class="sg gap" style="grid-column:${k + 1}/span ${e - k}">open</div>`; k = e }
  }
  tl += m.map((_, k) => `<div class="ml ${k === gm ? 'on' : ''}" data-gm="${k}" style="grid-column:${k + 1}" data-tip="${mlabel(k)}${m[k] ? `<br><b>${esc(BY.get(m[k]).town)}</b> · ${lensWords(lens, BY.get(m[k]), k, runAt(m, k).len)}` : '<br>no stay yet'}">${ML[cal(k)]}</div>`).join('');
  const head = `<div class="nt"><b>${MONL[cal(gm)]} ${yearOf(gm)}</b><a id="whole" data-tip="Back to the whole plan">all</a></div>`;
  const now = cur ? `${head}<small>${esc(BY.get(cur.id).town)} · ${lensWords(lens, BY.get(cur.id), gm, cur.len)}</small>`
    : gm != null ? `${head}<small>No stay this month</small>`
    : `<b>Month by month</b><small>play it, or pick a month</small>`;
  return `<div class="glass dock">
      <button class="play" id="play" aria-label="${playT ? 'Pause' : 'Play the plan month by month'}">${playT ? ICON.pause : ICON.play}</button>
      <div class="now">${now}</div>
      <div class="tl" style="--n:${N}">${tl}</div>
      <div class="lens">${[...A, 'cost'].map(a => `<button data-lens="${a}" class="${lens === a ? 'on' : ''}"><span class="sw" style="background:${COL[a]}"></span>${lensName(a)}</button>`).join('')}</div>
    </div>`;
}
// does moving pay off? the plan against spending the same months in the best of its own towns, on a long let
function stayPut(m, R, lens) {
  const towns = [...new Set(R.map(r => r.id))].map(id => BY.get(id)), C = lens === 'cost';
  if (towns.length < 2 || lens === 'city') return null;
  const ks = m.map((id, k) => id ? k : -1).filter(k => k >= 0);
  const mine = sum(ks.map(k => lensVal(lens, BY.get(m[k]), k, runAt(m, k).len)));
  const alt = towns.map(t => ({ t, v: sum(ks.map(k => C ? mcost(t, cal(k), 12) : lensVal(lens, t, k))) }));
  const best = alt.reduce((a, b) => (C ? b.v < a.v : b.v > a.v) ? b : a);
  const vp = visaPlan(ks.map(() => best.t.id));          // staying put all that time may need more than a holiday stay
  return { d: Math.round(mine - best.v), t: best.t, visa: vp.over.length ? 'none' : vp.long.length ? visaNoun(vp.long[0].v) : '' };
}
function stayPutLine(m, R, lens) {
  const x = stayPut(m, R, lens); if (!x) return '';
  const town = esc(x.t.town), C = lens === 'cost';
  const tip = `Your plan against spending the same months in ${town}, the ${C ? 'cheapest' : 'best for ' + ACT[lens].short.toLowerCase()} of your towns, on a long let${C ? '. Fares between towns not included' : ''}.${x.visa ? ` Holiday stay in ${cname(x.t.country)}: ${esc(x.t.stay.t || x.t.stay.days + ' days')}. ${x.visa === 'none' ? 'No longer visa we know of covers the whole time' : `Staying put would take the ${esc(visaOf(x.t.country).name)}`}.` : ''}`;
  const txt = C ? (x.d > 0 ? `<b>${money(x.d)} more</b> than staying put in ${town}, before fares` : `<b>${money(-x.d)} less</b> than staying put in ${town}`)
    : x.d > 0 ? `<b>+${x.d}</b> on staying put in ${town}` : x.d < 0 ? `<b>${-x.d} fewer</b> than staying put in ${town}` : `the same as staying put in ${town}`;
  return `<div class="ss vs" data-tip="${tip}">${txt}${x.visa ? `, <span class="vv">${x.visa === 'none' ? 'if a visa let you' : `on a ${x.visa}`}</span>` : ''}</div>`;
}
function bindDock(m) {
  const o = $('#ov'), N = m.length;
  o.querySelectorAll('.dock [data-lens]').forEach(b => b.onclick = () => { S.lens = b.dataset.lens; save(); renderPlan() });
  o.querySelectorAll('.dock [data-gm]').forEach(b => b.onclick = () => { stopPlay(); S.gm = +b.dataset.gm; if (PL) followPL(m); renderPlan() });
  o.querySelectorAll('.dock [data-it]').forEach(b => b.onclick = () => { stopPlay(); const f = +b.dataset.it;
    if (PL) { S.gm = f; followPL(m) } else { S.gm = S.gm != null && runAt(m, S.gm)?.from === f ? null : f; if (S.gm == null) camBump++ }
    renderPlan() });
  if ($('#whole')) $('#whole').onclick = () => { stopPlay(); S.gm = null; camBump++; renderPlan() };
  $('#play').onclick = () => {
    if (playT) { stopPlay(); renderPlan(); return }
    if (S.gm == null || S.gm >= N - 1) S.gm = 0;
    if (PL) followPL(m);
    playT = setInterval(() => { if (S.gm >= N - 1) { stopPlay(); renderPlan(); return } S.gm++; if (PL) followPL(m); renderPlan() }, PL ? 3200 : 1500);
    renderPlan();
  };
}
const followPL = m => { PL = { id: m[S.gm] || PL.id, k: S.gm, cm: cal(S.gm) } };

const planX = () => mid(innerWidth > 1280 ? 470 : 410, innerWidth > 1280 ? 372 : 342);
function sides(pts) {                                   // put each label on the side away from its neighbours
  return pts.map((p, i) => { const nb = [pts[i - 1], pts[i + 1]].filter(Boolean); if (!nb.length) return 'r';
    const d = nb.reduce((s, q) => s + (((q[0] - p[0] + 540) % 360) - 180), 0); return d > 0 ? 'l' : 'r' })
    .map((sd, i, all) => { if (i && all[i - 1] === sd && Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < 9) all[i] = sd === 'l' ? 'r' : 'l'; return all[i] });
}
function planScene(st) {
  const p = plan(), m = p.months, lens = S.lens, gm = S.gm, R = st.R;
  const cur = gm != null ? runAt(m, gm) : null, inPlan = new Set(R.map(r => r.id));
  const ks = gm != null ? [gm] : m.map((_, k) => k);
  const v = t => mean(ks.map(k => lensVal(lens, t, k, 3)));
  const pts = R.map(r => { const t = BY.get(r.id); return [t.lon, t.lat] }), sd = sides(pts);
  if (PL) { const t = BY.get(PL.id);        // the globe dives towards the town while the map fades up over it
    setScene({ pos: { x: planX(), y: .5, r: .3 }, dots: [], routes: [{ k: 'active', pts }], stops: [], camKey: 'place:' + PL.id, focus: [t.lon, t.lat], focusScale: 3.4 });
    return }
  setScene({
    pos: { x: planX(), y: .46, r: .3 },
    dots: TOWNS.filter(t => !inPlan.has(t.id)).map(t => { const g = goodness(lens, v(t)); return { id: t.id, lon: t.lon, lat: t.lat, c: g < .04 ? OFF : RAMP[lens][2 + Math.round(g * 4)], g, o: typical(t) > S.target ? .3 : 1 } }),
    routes: [{ k: 'active', pts }],
    stops: R.map((r, i) => { const t = BY.get(r.id), c = mean(st.per.slice(r.from, r.to + 1)), on = cur && cur.from === r.from;
      return { id: r.id, k: r.from, lon: t.lon, lat: t.lat, n: i + 1, label: esc(t.town), sub: `${monRange(r)} · ${kmoney(c)}`, cur: on, dim: !!cur && !on, side: sd[i],
        tip: `<b>${esc(t.town)}</b> <span class='tm'>${cname(t.country)}</span><br>${mlabel(r.from)} – ${mlabel(r.to)}<br>about ${money(c)} a month<br><span class='tm'>click to look closer</span>` } }),
    camKey: `plan:${S.active}:${cur ? cur.from : 'all'}:${camBump}:${m.length}`,
    fit: pts, focus: cur ? pts[R.findIndex(r => r.from === cur.from)] : null, focusScale: 1.45,
    tip: id => { const t = BY.get(id), x = v(t);
      return `<b>${esc(t.town)}</b> <span class='tm'>${cname(t.country)}</span><br>${lens === 'cost' ? money(x) + ' a month' : lens === 'city' ? 'city life ' + Math.round(x) + ' of 100' : Math.round(x) + ' ' + ACT[lens].unit + (gm != null ? ' in ' + MON[cal(gm)] : ' a month on average')}${typical(t) > S.target ? '<br>over your target' : ''}<br><span class='tm'>click to look closer</span>` },
    onDot: id => enterPlace(id),
    onStop: s => enterPlace(s.id, s.k),
  });
}

function planBody(p, st) {
  const m = p.months, N = m.length, sch = st.vp.sch, A = acts(), lens = S.lens, R = st.R;
  // after the months, figures that compare the towns: good days a year, a typical month's cost, and how long you can stay
  const wide = innerWidth >= 1180, X = A.length + 1 + (wide ? 1 : 0), xc = i => N + 2 + i;
  const stayShort = t => { const v = visaOf(t.country), d = t.stay.days; return v.kind === 'free' ? 'no limit' : `${d >= 365 ? '1 year' : d + ' days'}${v.max ? `<small>${v.kind === 'nomad' ? 'nomad' : 'longer'} visa after</small>` : v.ext ? '<small>can be extended</small>' : ''}` };
  const extra = (vals, gr, cls = '', attr = '') => vals.slice(0, X).map((v, i) => `<div class="xc ${i ? '' : 'x0'} ${i === X - 1 && wide ? 'xv' : ''} ${cls}" ${attr} ${gr ? `style="grid-column:${xc(i)};grid-row:${gr}"` : ''}>${v}</div>`).join('');
  const heads = gr => extra([...A.map(a => `<span data-tip="${a === 'city' ? 'City life, of 100' : `Good ${ACT[a].short.toLowerCase()} days in a year`}"><span class="sw" style="background:${COL[a]}"></span>${ACT[a].short}</span>`), '<span data-tip="A typical month, on a 4–6 month let">A month</span>', 'Holiday stay'], gr, 'xh');
  const cols = `188px repeat(${N}, minmax(${N > 18 ? 14 : 18}px, 1fr)) repeat(${A.length}, 58px) 66px${wide ? ' 150px' : ''}`, at = (c, r) => `grid-column:${c};grid-row:${r}`;
  const mine = paint?.ids || [...new Set(R.map(r => r.id))];        // the plan's towns in the order you reach them (held still while you paint)
  const row = (t, gr, own) => {                                      // one town: its name, then a cell per month of the plan
    const over = typical(t) > S.target, gs = gr ? `;grid-row:${gr}` : '';
    const nums = R.map((r, i) => r.id === t.id ? i + 1 : 0).filter(Boolean);
    let x = `<div class="lab ${over && !own ? 'over' : ''} ${own ? 'own' : ''}" style="grid-column:1${gs}" data-row="${t.id}" data-look="${t.id}" data-tip="<b>${esc(t.town)}</b> <span class='tm'>${esc(t.region)}, ${cname(t.country)}</span><br>typical month ${money(typical(t))}${over ? ' · over target' : ''}<br>Holiday stay: ${esc(t.stay.t || t.stay.days + ' days')}${visaOf(t.country).max ? `<br>Longer: ${esc(visaOf(t.country).name)}` : ''}<br><span class='tm'>click to look closer</span>">${own ? nums.map(n => `<span class="ln">${n}</span>`).join('') : ''}<span class="lt">${esc(t.town)}</span> <small>${t.country}</small>${t.stay.zone === 'schengen' ? '<span class="badge">Schengen</span>' : ''}<span class="lk">${ICON.arrow.replace(/16/g, '12')}</span></div>`;
    x += m.map((id, k) => {
      const cm = cal(k), r = id === t.id ? runAt(m, k) : null, L = r ? r.len : 3, v = lensVal(lens, t, k, L);
      const pos = r ? (r.len === 1 ? '' : k === r.from ? 'l' : k === r.to ? 'r' : 'm') : '';
      const tipTxt = `<b>${esc(t.town)}</b> · ${mlabel(k)}<br>` + A.map(a => a === 'city' ? `city life ${t.city} of 100` : `${val(a, t, cm)} ${ACT[a].unit}`).join('<br>') +
        `<br>${money(mcost(t, cm, L))} a month${t.cost.peak.includes(cm) ? ' (high season)' : ''}<br><span class='tm'>${id === t.id ? 'click to remove' : 'click or drag to stay here'}</span>`;
      const num = own && r ? `<span class="cv" style="color:${goodness(lens, v) > .55 ? 'var(--on)' : 'var(--ink)'}">${lens === 'cost' ? (v * rate() / 1000).toFixed(1) + 'k' : Math.round(v)}</span>` : '';
      return `<div class="cell ${r ? 'in ' + pos : ''} ${over && !r && !own ? 'dim' : ''} ${t.cost.peak.includes(cm) ? 'pk' : ''}" data-t="${t.id}" data-k="${k}" style="background:${shade(lens, v)}${gr ? `;grid-column:${k + 2};grid-row:${gr}` : ''}" data-tip="${tipTxt}">${num}</div>`;
    }).join('');
    return x + extra([...A.map(a => Math.round(annual(a, t))), `<span class="${over ? 'bad' : ''}">${kmoney(typical(t))}</span>`, stayShort(t)], gr, over && !own ? 'dim' : '');
  };
  let h = `<section class="sect"><div class="shd"><div><div class="eyebrow">${p.own ? `Plan D · ${OWN.name}` : `Shape ${nameOf(S.active)} · ${titleOf(p)}`}</div><h2 style="margin-top:10px">Your stays, then every other town</h2>
      <p class="lede" style="max-width:680px">Paint months onto a town to move a stay; click a month in a stay to clear it.${p.own ? '' : ' Your changes go into Plan D, so this option stays as it is.'} Brighter means a better month for ${lens === 'cost' ? 'your budget' : ACT[lens].short.toLowerCase()}. Click a town's name to look at it closely.</p></div>
      ${p.own ? `<button class="btn" id="regen">Start again from ${esc(p.from)}</button>` : `<button class="btn" id="fork">Customise this plan</button>`}</div>`;
  if (st.issues.length) h += `<div class="issues">${st.issues.map(i => `<div class="issue ${i.kind !== 'over' ? 'info' : ''}">${i.kind !== 'over' ? ICON.info : ICON.warn}<span>${esc(i.msg)}</span></div>`).join('')}</div>`;
  h += `<div class="card"><div class="gtools"><div class="seg">${[...A, 'cost'].map(a => `<button data-lens="${a}" class="${lens === a ? 'on' : ''}"><span class="sw" style="background:${COL[a]}"></span>${lensName(a)}</button>`).join('')}</div>
    <div class="legend">${lens === 'cost' ? 'dearer' : 'fewer'}<span class="rmp">${RAMP[lens].slice(1).map(c => `<i style="background:${c}"></i>`).join('')}</span>${lens === 'cost' ? 'cheaper' : lens === 'city' ? 'more city life' : 'more good days'}
      <span style="margin-left:14px;display:flex;align-items:center;gap:5px"><i style="width:4px;height:4px;border-radius:2px;background:rgba(var(--fg),.5);display:inline-block"></i>high season rent</span>
      <span style="margin-left:10px;opacity:.6">faded: over your target</span></div></div>`;
  h += `<div class="g" style="--cols:${cols}" id="gridp">`;
  h += m.map((_, k) => `<div class="yh" style="${at(k + 2, 1)}">${k === 0 || cal(k) === 0 ? yearOf(k) : ''}</div>`).join('');
  h += m.map((_, k) => `<div class="mh" style="${at(k + 2, 2)};${k === S.gm ? 'color:var(--ink);font-weight:600' : ''}">${ML[cal(k)]}</div>`).join('');
  h += heads(2) + extra([...A.map(a => a === 'city' ? Math.round(st.city) : st[a]), kmoney(st.avg), st.problems ? `<span class="bad">${st.problems} to fix</span>` : st.vp.long.length ? `${WORDS[st.vp.long.length]} longer visa${st.vp.long.length > 1 ? 's' : ''}` : 'all covered'], 3, 'xs');
  h += `<div class="lab" style="${at(1, 3)};color:var(--ink)">Your stays</div>`;
  let k = 0;
  while (k < N) {
    const r = R.find(x => x.from === k);
    if (r) { const t = BY.get(r.id), bad = st.issues.some(i => i.kind === 'over' && i.k >= r.from && i.k <= r.to), c = mean(st.per.slice(r.from, r.to + 1));
      h += `<div class="stay ${bad ? 'bad' : ''}" style="grid-column:${k + 2}/span ${r.len};grid-row:3" data-tip="<b>${esc(t.town)}</b> <span class='tm'>${cname(t.country)}</span><br>${mlabel(r.from)} – ${mlabel(r.to)}<br>about ${money(c)} a month"><b>${esc(t.town)}</b><small>${N > 18 ? `${r.len} mo` : `${r.len > 1 ? r.len + ' mo · ' : ''}${kmoney(c)}`}</small></div>`;
      k += r.len } else { let e = k; while (e < N && !m[e]) e++; h += `<div class="gap" style="grid-column:${k + 2}/span ${e - k};grid-row:3">open</div>`; k = e }
  }
  let gr = 4;
  for (const id of mine) h += row(BY.get(id), gr++, true);
  const cmax = Math.max(S.target * 1.25, ...st.per.filter(Boolean));
  h += `<div class="lab" style="${at(1, gr)};align-self:end;flex-direction:column;align-items:flex-start;justify-content:flex-end;gap:0;padding-top:12px"><span>Cost a month</span><small>dashed line: your ${kmoney(S.target)} target</small></div>`;
  h += m.map((_, k) => { const v = st.per[k]; return `<div class="bars" style="grid-column:${k + 2};grid-row:${gr}">${v ? `<i class="${v > S.target ? 'over' : ''}" style="height:${v / cmax * 58}px" data-tip="${mlabel(k)}<br>${money(v)}${v > S.target ? ' · over target' : ''}"></i>` : ''}</div>` }).join('');
  h += `<div class="tline" style="grid-column:2/span ${N};grid-row:${gr};margin-bottom:${S.target / cmax * 58}px"></div>`;
  if (sch.some(Boolean)) {
    gr++;
    h += `<div class="lab" style="${at(1, gr)};align-self:end;flex-direction:column;align-items:flex-start;gap:0"><span>Schengen days</span><small>on holiday stays, in the last 180</small></div>`;
    h += m.map((_, k) => `<div class="bars" style="height:34px;grid-column:${k + 2};grid-row:${gr}">${sch[k] ? `<i class="${sch[k] > 90 ? 'over' : ''}" style="height:${Math.min(180, sch[k]) / 180 * 34}px" data-tip="${mlabel(k)}<br>${sch[k]} Schengen days in the last 180"></i>` : ''}</div>`).join('');
    h += `<div class="tline" style="grid-column:2/span ${N};grid-row:${gr};margin-bottom:17px;border-top-style:dotted"></div>`;
  }
  h += `</div><div class="sep" style="margin:22px 0 0"></div><div class="g" style="--cols:${cols}" id="grid">`;
  h += `<div class="rg" style="grid-column:1;padding-top:12px;color:var(--ink2)">Every other town</div>` + m.map((_, k) => `<div class="mh" style="align-self:end">${ML[cal(k)]}</div>`).join('') + heads(0);
  // each region folds to one row, shaded by its best town that month; regions holding a stay of the plan start open
  const fold = S.rgOpen ||= {};
  for (const [rg, cs] of REGIONS) {
    const ts = TOWNS.filter(t => cs.includes(t.country) && !mine.includes(t.id));
    if (!ts.length) continue;
    const open = fold[rg] ?? cs.some(c => mine.some(id => BY.get(id).country === c));
    if (open) {
      h += `<div class="rg rgo" data-rg="${esc(rg)}" role="button" tabindex="0" aria-expanded="true">${CHEV}${rg}<small>${ts.length} towns · fold</small></div>`;
      for (const t of ts) h += row(t, 0, false);
      continue;
    }
    h += `<div class="lab rgl" data-rg="${esc(rg)}" role="button" tabindex="0" aria-expanded="false" data-tip="<b>${esc(rg)}</b><br>${ts.length} towns, ${new Set(ts.map(t => t.country)).size} countries<br><span class='tm'>click to open</span>">${CHEV}<span class="lt">${rg}</span><small>${ts.length}</small></div>`;
    h += m.map((_, k) => {
      let best = null, bg = -1;
      for (const t of ts) { const v = lensVal(lens, t, k), g = goodness(lens, v); if (g > bg) { bg = g; best = { t, v } } }
      const v = best.v, t = best.t, words = lens === 'cost' ? `${money(v)} a month` : lens === 'city' ? `city life ${Math.round(v)} of 100` : `${Math.round(v)} ${ACT[lens].unit}`;
      return `<div class="cell rgs" data-rg="${esc(rg)}" style="background:${shade(lens, v)}" data-tip="<b>${esc(rg)} · ${mlabel(k)}</b><br>Best: ${esc(t.town)}, ${words}<br><span class='tm'>click to see every town</span>"></div>`;
    }).join('');
    // folded, a region shows the best its towns reach, and where costs start
    h += extra([...A.map(a => Math.round(Math.max(...ts.map(t => annual(a, t))))), `<span data-tip="From ${esc(ts.reduce((a, b) => typical(b) < typical(a) ? b : a).town)}">${kmoney(Math.min(...ts.map(typical)))}</span>`, '<small>best days, lowest cost</small>'], 0, 'xr', `data-rg="${esc(rg)}"`);
  }
  h += `</div></div></section>`;
  if (!S.scLens || !A.includes(S.scLens)) S.scLens = A[0];
  h += `<section class="sect"><div class="shd"><div><div class="eyebrow">Value for money</div><h2 style="margin-top:10px">Every town: cost against ${ACT[S.scLens].short.toLowerCase()}</h2>
      <p class="lede" style="max-width:660px">Coloured towns are the best value: no other town is both cheaper and better. Grey towns are beaten on both counts. Your plan's towns are ringed. Click a town to look at it closely.</p></div>
      <div class="seg">${A.map(a => `<button data-sc="${a}" class="${S.scLens === a ? 'on' : ''}"><span class="sw" style="background:${COL[a]}"></span>${ACT[a].short}</button>`).join('')}</div></div>
    <div class="card"><svg id="sc" viewBox="0 0 1000 400" width="100%" style="display:block"></svg></div></section>`;
  $('#main').innerHTML = h;
  drawScatter(new Set(st.R.map(r => r.id)));
  $('#main').querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { S.scLens = b.dataset.sc; save(); renderPlan() });
  $('#main').querySelectorAll('[data-lens]').forEach(b => b.onclick = () => { S.lens = b.dataset.lens; save(); renderPlan() });
  $('#main').querySelectorAll('[data-look]').forEach(b => b.onclick = () => enterPlace(b.dataset.look));
  $('#main').querySelectorAll('[data-rg]').forEach(b => {
    const flip = () => { const rg = b.dataset.rg; S.rgOpen[rg] = b.getAttribute('aria-expanded') !== 'true'; save(); renderPlan() };
    b.onclick = flip; b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip() } };
  });
  if ($('#regen')) $('#regen').onclick = () => undoable(() => { p.months = [...p.base] }, `Plan D is back to ${p.from}.`);
  if ($('#fork')) $('#fork').onclick = () => customise(S.active);
  for (const g of [$('#gridp'), $('#grid')]) {
    g.addEventListener('mousedown', e => {
      const c = e.target.closest('.cell[data-t]'); if (!c) return; e.preventDefault();
      const k = +c.dataset.k, id = c.dataset.t;
      if (!p.own) {                                      // the options stay as laid out: the first change starts Plan D
        if (ownPlan()) { customise(S.active); return }
        S.plans[3] = { own: true, from: titleOf(p), base: [...m], months: [...m] }; S.active = 3; S.gm = null;
        say(`You’re now editing Plan D, your copy of ${titleOf(p)}.`);
      }
      const mm = plan().months;
      paint = { id, to: mm[k] === id ? null : id, k, ids: mine };
      mm[k] = paint.to; renderPlan();
    });
    g.addEventListener('mouseover', e => {             // fill every month between the last one painted and this one
      if (!paint) return; const c = e.target.closest('.cell[data-t]'); if (!c) return;
      const k = +c.dataset.k; if (k === paint.k) return;
      const [a, b] = k > paint.k ? [paint.k, k] : [k, paint.k];
      let hit = false;
      for (let j = a; j <= b; j++) if ((paint.to !== null || m[j] === paint.id) && m[j] !== paint.to) { m[j] = paint.to; hit = true }
      paint.k = k; if (hit) renderPlan();
    });
  }
}

/* ---------- close-up: one town on a real map, with what a month there costs and what a day there is like ---------- */
const placePad = () => ({ left: innerWidth > 1280 ? 500 : 430, right: innerWidth > 1280 ? 400 : 360, top: 90, bottom: 70 });
let backTo = 0;                                         // how far down the plan page you were when you opened the town
// a town's close-up (map dots, wind, shops, trails) comes in its own small file, fetched on the way in and ahead of time for the plan's towns
const CLOSE = new Map();
function closeUp(id) {
  if (!CLOSE.has(id)) CLOSE.set(id, fetch(`towns/${id}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json() })
    .then(d => { Object.assign(BY.get(id), d); BY.get(id).near = true }).catch(e => { CLOSE.delete(id); console.warn('close-up', id, e) }));
  return CLOSE.get(id);
}
async function warmTowns() { for (const id of new Set(plan()?.months.filter(Boolean))) if (!PL) await closeUp(id) }
let going = 0;
async function enterPlace(id, k, track = true) {
  const me = ++going;
  if (!BY.get(id).near) {
    document.body.style.cursor = 'progress';
    await Promise.race([closeUp(id), new Promise(r => setTimeout(r, 8000))]);
    document.body.style.cursor = '';
    if (me !== going || S.view !== 'plan') return;        // you went somewhere else meanwhile
  }
  stopPlay(); hush();
  const m = plan().months;
  if (k == null) { const r = runs(m).find(x => x.id === id); k = r ? r.from : (S.gm ?? 0) }
  if (!PL) backTo = scrollY;
  S.gm = k; PL = { id, k, cm: cal(k) };
  if (scrollY > 0) scrollTo({ top: 0, behavior: 'smooth' });
  intro(); renderPlan(); if (track) trackUrl();
}
function wholePlan(track = true) {                      // back to the plan, where you left it
  going++; stopPlay(); leavePlace(); S.gm = null; intro(); renderPlan();
  scrollTo(0, backTo); if (track) trackUrl();
}
function leavePlace() {
  PL = null; shownId = null; closePlace(); camBump++;
  $('#stage').classList.remove('place', 'mapon');
}
// the browser's own back and forward move between setup, the plan and its towns
function trackUrl(replace) {
  const st = { v: S.view, id: PL?.id || null, k: PL?.k ?? null }, h = PL ? '#' + PL.id : S.view === 'plan' ? '#plan' : '#setup';
  if (!replace && location.hash === h && history.state?.k === st.k) return;
  history[replace ? 'replaceState' : 'pushState'](st, '', h);
}
addEventListener('popstate', e => {
  if (!D) return;
  const st = e.state || { v: location.hash === '#plan' ? 'plan' : BY.has(location.hash.slice(1)) ? 'plan' : 'setup', id: BY.has(location.hash.slice(1)) ? location.hash.slice(1) : null, k: null };
  if (st.v === 'plan' && !S.plans) buildPlans();
  hush();
  if (st.v !== S.view) { if (PL) leavePlace(); S.view = st.v; S.gm = null; save(); if (!st.id) { render(); return } render() }
  if (st.id) enterPlace(st.id, st.k != null && st.k < S.months && plan().months[st.k] === st.id ? st.k : null, false);
  else if (PL) wholePlan(false);
});
function placeMap() {
  const t = BY.get(PL.id), stg = $('#stage');
  const o = { rose: t.wind?.rose?.[PL.cm] || null, spotSub: sp => spotSub(sp, PL.cm), pad: placePad(), jump: !stg.classList.contains('mapon'), marks: placeMarks(t) };
  stg.classList.add('place');
  if (shownId === PL.id) { updatePlace(o); return }
  shownId = PL.id;
  openPlace($('#map'), t, o).then(() => { if (PL) stg.classList.add('mapon') }, e => { console.warn('map', e); const el = $('#mapmsg'); if (el) el.textContent = 'The map did not load, so this shows the globe instead.' });
}
const n1 = (v, one, many) => `${v == null ? 'no' : v.toLocaleString('en-AU')} ${v === 1 ? one : many}`;
const mins = v => v < 90 ? `${v} minutes` : `${(Math.round(v / 30) / 2).toString()} hours`;
function people(n) {
  if (!n) return 'A town';
  const r = n < 10000 ? Math.round(n / 100) * 100 : n < 100000 ? Math.round(n / 1000) * 1000 : Math.round(n / 10000) * 10000, v = r.toLocaleString('en-AU');
  return n < 2500 ? `A village of about ${v} people` : n < 25000 ? `A small town of about ${v}` : n < 120000 ? `A town of about ${v}` : `A city of about ${v}`;
}
function placeLede(t) {                                  // size goes in the coordinates line; airport and hospital times are in the grid and the compass below
  const L = t.life;
  return S.hh === 'older' && L.school ? `An international school is ${mins(L.school.min)} by road.` : '';
}
function wave(hs) {                                      // a model wave height at the spot, put as roughly how big the faces look
  if (hs == null) return '';
  const f = hs * 1.5;
  return 'about ' + (f < .45 ? 'knee high' : f < .75 ? 'waist high' : f < 1.05 ? 'chest high' : f < 1.4 ? 'head high' : f < 2 ? 'overhead' : 'double overhead');
}
const suit = c => c == null ? '' : c >= 25 ? 'boardshorts' : c >= 22.5 ? 'springsuit or rash vest' : c >= 19.5 ? '3/2 full suit' : c >= 16.5 ? '4/3 full suit' : c >= 13 ? '4/3 and booties' : '5/4, hood and booties';
const spotSub = (sp, cm) => [wave(sp.size?.[cm]), sp.am?.[S.level] ? `${sp.am[S.level][cm]}% clean mornings` : ''].filter(Boolean).join(' · ');
const angd = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
function windInfo(rose) {
  if (!rose) return null;
  const tot = rose.map(d => d[0] + d[1] + d[2]), all = sum(tot) || 1; let k = 0; tot.forEach((v, i) => { if (v > tot[k]) k = i });
  const near = (tot[(k + 15) % 16] + tot[k] + tot[(k + 1) % 16]) / all, mod = sum(rose.map(d => d[1])) / all, strong = sum(rose.map(d => d[2])) / all;
  return { deg: k * 22.5, near, mod, strong, words: strong >= .25 ? 'often strong, 25 km/h and up' : mod + strong >= .5 ? 'mostly moderate, 12–25 km/h' : 'mostly light, under 12 km/h' };
}
function roseSvg(rose) {
  const c = 36, max = Math.max(...rose.map(d => d[0] + d[1] + d[2])) || 1, pt = (a, r) => `${(c + r * Math.sin(a * Math.PI / 180)).toFixed(1)},${(c - r * Math.cos(a * Math.PI / 180)).toFixed(1)}`;
  let s = `<circle cx="${c}" cy="${c}" r="31" fill="none" stroke="${INK3}" stroke-opacity=".35" stroke-dasharray="1.5 3"/><circle cx="${c}" cy="${c}" r="17" fill="none" stroke="${INK3}" stroke-opacity=".25" stroke-dasharray="1.5 3"/>`;
  rose.forEach((d, k) => { let r0 = 4; const a = k * 22.5;
    d.forEach((v, b) => { const r1 = r0 + 27 * v / max; if (r1 - r0 > .4) s += `<path d="M${pt(a - 9, r0)} L${pt(a - 9, r1)} A${r1} ${r1} 0 0 1 ${pt(a + 9, r1)} L${pt(a + 9, r0)} Z" fill="${INK}" fill-opacity="${[.2, .5, .92][b]}" stroke="${CARD}" stroke-width=".6"/>`; r0 = r1 }) });
  return `<svg viewBox="0 0 72 72" width="60" height="60" data-tip="Where the wind blows from in daylight hours: the longer the petal, the more often; pale to solid is light to strong">${s}<text x="${c}" y="7" text-anchor="middle" font-size="7.5" fill="${INK3}">N</text></svg>`;
}
// the year as a weather almanac: a classic symbol a month for the sky, a wind mark when it blows, a snowflake when it's cool,
// then the afternoon high and the sea. Sky: rain from the month's rain days and millimetres, sun from hours of sunshine
const WXI = {
  sun: '<circle cx="10" cy="10" r="3.6"/><path d="M10 2.4v2M10 15.6v2M2.4 10h2M15.6 10h2M4.6 4.6 6 6M14 14l1.4 1.4M4.6 15.4 6 14M14 6l1.4-1.4"/>',
  part: '<circle cx="7.2" cy="7.4" r="2.7"/><path d="M7.2 2v1.3M2 7.4h1.3M3.5 3.7l.9.9M10.9 3.7l-.9.9"/><path class="cf" d="M6.6 16.6h8.1a2.9 2.9 0 0 0 .3-5.8 4.1 4.1 0 0 0-7.9-.5 2.9 2.9 0 0 0-.5 6.3z"/>',
  cloud: '<path class="cf" d="M5.4 15.4h9.6a3.3 3.3 0 0 0 .3-6.6 4.8 4.8 0 0 0-9.3-.7 3.3 3.3 0 0 0-.6 7.3z"/>',
  showers: '<path class="cf" d="M5.4 12.6h9.6a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-9.2-.7 3.2 3.2 0 0 0-.7 7.1z"/><path d="M7.6 15.2l-.7 1.8M11.6 15.2l-.7 1.8"/>',
  rain: '<path class="cf" d="M5.4 11.6h9.6a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-9.2-.7 3.2 3.2 0 0 0-.7 7.1z"/><path d="M6.4 14l-1 2.4M9.6 14l-1 2.4M12.8 14l-1 2.4M8 17.4l-.6 1.4M11.2 17.4l-.6 1.4"/>',
};
const WINDG = '<path d="M1.5 5h8.2a2 2 0 1 0-2-2M1.5 8.6h10.6a2.2 2.2 0 1 1-2.2 2.2"/>', FLAKE = '<path d="M6 1v10M1.7 3.5l8.6 5M1.7 8.5l8.6-5"/>';
const SKYW = { sun: 'mostly sunny', part: 'sun and some cloud', cloud: 'often grey', showers: 'some showers', rain: 'wet' };
function sky(t, i) {
  const cl = t.climate, rd = cl.rain_days?.[i] ?? 0, mm = t.rain_mm?.[i] ?? 0, sun = cl.sun?.[i], w = windInfo(t.wind?.rose?.[i]), tx = cl.tmax[i];
  const k = mm >= 150 || rd >= 13 ? 'rain' : mm >= 60 || rd >= 7 ? 'showers' : sun == null ? (rd <= 3 ? 'sun' : 'part') : sun >= 9 && rd <= 4 ? 'sun' : sun >= 6.5 ? 'part' : 'cloud';
  return { k, windy: !!w && (w.strong >= .2 || w.mod + w.strong >= .55), cold: tx != null && tx <= 15 };
}
const wxIcon = (k, z = 20) => `<svg width="${z}" height="${z}" viewBox="0 0 20 20" class="wxi">${WXI[k]}</svg>`;
function yearSvg(t, cm, inStay) {
  const x = i => 13 + i * 24, A = acts().filter(a => a !== 'city'), W = Array.from({ length: 12 }, (_, i) => sky(t, i));
  let s = '';
  for (let i = 0; i < 12; i++) if (inStay.has(i)) s += `<rect x="${x(i) - 11}" y="0" width="22" height="92" rx="2" fill="${GRID}"/>`;
  s += `<rect x="${x(cm) - 11}" y=".75" width="22" height="90.5" rx="2" fill="none" stroke="${INK}" stroke-opacity=".7" stroke-width="1.2"/>`;
  for (let i = 0; i < 12; i++) {
    const w = W[i], tx = t.climate.tmax[i], sea = t.climate.sea?.[i];
    s += `<g transform="translate(${x(i) - 10} 4)" class="wxi">${WXI[w.k]}</g>`;
    if (w.windy) s += `<g transform="translate(${x(i) - (w.cold ? 11 : 7)} 27) scale(.9)" class="wxi">${WINDG}</g>`;
    if (w.cold) s += `<g transform="translate(${x(i) + (w.windy ? 2 : -5)} 27) scale(.85)" class="wxi">${FLAKE}</g>`;
    s += `<text x="${x(i)}" y="53" text-anchor="middle" font-size="11" fill="${INK}" font-weight="${i === cm ? 600 : 400}">${tx ?? '–'}°</text>`;
    if (sea != null) s += `<text x="${x(i)}" y="66" text-anchor="middle" font-size="9.5" fill="${INK3}">${sea}°</text>`;
    s += `<text x="${x(i)}" y="85" text-anchor="middle" font-size="9.5" fill="${i === cm ? INK : INK3}" font-weight="${i === cm ? 600 : 400}">${ML[i]}</text>`;
  }
  s += W.map((w, i) => `<rect data-pm="${i}" x="${x(i) - 12}" y="0" width="24" height="92" fill="transparent" style="cursor:pointer" data-tip="<b>${esc(t.town)} · ${MONL[i]}</b><br>${cap(SKYW[w.k])}${w.windy ? ', windy' : ''}${w.cold ? ', cool' : ''}<br>${t.climate.tmax[i]}° afternoons${t.climate.sea?.[i] != null ? ` · sea ${t.climate.sea[i]}°` : ''}<br>${t.climate.sun?.[i] != null ? Math.round(t.climate.sun[i]) + ' h of sun a day · ' : ''}${t.climate.rain_days?.[i] ?? '–'} rainy days, ${t.rain_mm?.[i] ?? '–'} mm${A.length ? '<br>' + A.map(a => `${val(a, t, i)} ${ACT[a].unit}`).join(' · ') : ''}"/>`).join('');
  const seen = [...new Set(W.map(w => w.k))], order = ['sun', 'part', 'cloud', 'showers', 'rain'];
  const key = order.filter(k => seen.includes(k)).map(k => `<span>${wxIcon(k, 15)}${SKYW[k].replace('mostly ', '').replace('sun and some cloud', 'some cloud')}</span>`).join('') +
    (W.some(w => w.windy) ? `<span><svg width="15" height="15" viewBox="0 0 14 14" class="wxi">${WINDG}</svg>windy</span>` : '') +
    (W.some(w => w.cold) ? `<span><svg width="13" height="13" viewBox="0 0 12 12" class="wxi">${FLAKE}</svg>15° or less</span>` : '');
  return `<svg viewBox="0 0 290 92" width="100%" style="display:block">${s}</svg><div class="yl">${key}<span><b style="color:var(--ink);font-weight:500">25°</b> high${t.climate.sea?.some(v => v != null) ? ', <span>18°</span> sea' : ''}</span>${inStay.size ? `<span><i class="sw" style="background:${GRID};border:1px solid var(--line);border-radius:2px"></i>your stay</span>` : ''}</div>`;
}
function placeStage(p, st) {
  const A = acts(), m = p.months, t = BY.get(PL.id), cm = PL.cm, R = st.R, k = PL.k;
  const here = runs(m).filter(r => r.id === t.id), r = here.find(x => k >= x.from && k <= x.to) || here[0] || null;
  const idx = r ? R.findIndex(x => x.from === r.from) : -1, L = r ? r.len : 4;
  const inStay = new Set(r ? Array.from({ length: r.len }, (_, j) => cal(r.from + j)) : []);
  const h = HH[S.hh], c = t.cost, peak = c.peak.includes(cm);
  const rent = rentOf(t, L, cm), food = c.food * h.food, other = c.other * h.other, total = rent + food + other;
  const span = r => r.len === 1 ? `${MONL[cal(r.from)]} ${yearOf(r.from)}` : yearOf(r.from) === yearOf(r.to) ? `${MONL[cal(r.from)]} to ${MONL[cal(r.to)]} ${yearOf(r.to)}` : `${MONL[cal(r.from)]} ${yearOf(r.from)} to ${MONL[cal(r.to)]} ${yearOf(r.to)}`;
  const eyebrow = r ? `Stay ${idx + 1} of ${R.length} · ${span(r)}` : `Not in ${nameOf(S.active)} · a look`;
  const max = Math.max(S.target, total) * 1.06, pc = v => (v / max * 100).toFixed(2) + '%', over = total > S.target;
  const big = v => { const x = v * rate(); return sym() + (x >= 1e6 ? (x / 1e6).toFixed(2).replace(/0$/, '') + 'm' : Math.round(x / 1000) + 'k') };
  const bedrooms = h.sub.split(' · ')[0];
  const cost = `<div class="pcost">
      <div class="ph2"><span>A month here, for ${HH[S.hh].who}${peak ? ' · high season' : ''}</span><span>target ${kmoney(S.target)}</span></div>
      <div class="pv num ${over ? 'bad' : ''}">${money(total)}</div>
      <div class="cbar"><i style="width:${pc(rent)};background:${RAMP.cost[6]}" data-tip="Rent ${money(rent)}"></i><i style="width:${pc(food)};background:${RAMP.cost[4]}" data-tip="Food ${money(food)}"></i><i style="width:${pc(other)};background:${RAMP.cost[3]}" data-tip="Everything else ${money(other)}"></i>${over ? '' : `<i class="spare" style="width:calc(${pc(S.target - total)} - 6px)" data-tip="${money(S.target - total)} to spare each month"></i>`}<b style="left:${pc(S.target)}"></b></div>
      <div class="crow"><i style="background:${RAMP.cost[6]}"></i><span>Rent${c.est ? `<em class="est" data-tip="No listings read for ${esc(t.town)} yet: this is ${esc(cname(t.country))}’s rent level against towns that have been researched, and could be half or double">est.</em>` : ''}</span><span class="num">${money(rent)}</span><small>furnished, ${bedrooms.toLowerCase()}, ${t.spots.length ? 'about 1 km from the main beach' : 'near the centre'} · ${L <= 3 ? '2–3' : '4–6'} month let${peak ? ' · high season +20%' : ''}${c.est ? ` · <span data-tip="No listings read for ${esc(t.town)} yet: this is ${esc(cname(t.country))}’s rent level against towns that have been researched, and could be half or double" style="border-bottom:1px dotted currentColor">an estimate</span>` : ''}</small></div>
      <div class="crow"><i style="background:${RAMP.cost[4]}"></i><span>Food</span><span class="num">${money(food)}</span><small>${esc(t.notes?.groceries || 'groceries at local prices')}</small></div>
      <div class="crow"><i style="background:${RAMP.cost[3]}"></i><span>The rest</span><span class="num">${money(other)}</span><small>eating out, getting about, phone, the everyday</small></div>
      <div class="pnote">${Math.abs(total - S.target) < 50 ? '<b>Right on your target.</b>' : over ? `<b>${money(total - S.target)} over</b> your target each month.` : `<b>${money(S.target - total)} to spare</b> each month against your target.`} A year at this pace is <b>${big(total * 12)}</b>; 25 times that, the 4% rule of thumb, is <b>${big(total * 300)}</b>.${t.notes?.money ? ` Money: ${esc(t.notes.money)}.` : ''}</div>
    </div>`;
  const cl = t.climate, w = windInfo(t.wind?.rose?.[cm]), sp0 = t.spots[0];
  const rel = w && sp0 ? (d => d < 45 ? 'onshore' : d > 135 ? 'offshore' : 'cross-shore')(angd(w.deg, sp0.facing)) : null;
  const tmax = cl.tmax[cm], sea = cl.sea?.[cm];
  const dayp = `<div class="glass rhs dayp">
      <div class="ph" style="padding:0 0 2px"><span class="eyebrow">A day here in</span><span class="muted" style="font-size:10.5px">four years of weather</span></div>
      <div class="dm">${MONL[cm]}${wxIcon(sky(t, cm).k, 30)}${r && !inStay.has(cm) ? `<small>you're here ${MON[cal(r.from)]}${r.len > 1 ? '–' + MON[cal(r.to)] : ''}</small>` : ''}</div>
      <div class="wx">
        <div data-tip="Afternoon high, on average"><span class="k">Air</span><b class="num">${tmax ?? '–'}°</b><small>high</small></div>
        <div data-tip="${sea != null ? `Sea ${sea}°: ${suit(sea)}` : t.spots.length ? 'No sea data' : 'No sea temperature: this town is away from the surf'}"><span class="k">Sea</span><b class="num">${sea ?? '–'}°</b><small>${sea == null ? (t.spots.length ? '–' : 'inland') : sea >= 25 ? 'no suit' : sea >= 22.5 ? 'springsuit' : sea >= 19.5 ? '3/2 suit' : sea >= 16.5 ? '4/3 suit' : sea >= 13 ? '4/3, boots' : '5/4, hood'}</small></div>
        <div data-tip="Hours of sunshine a day (the model reads a little high)"><span class="k">Sun</span><b class="num">${cl.sun?.[cm] != null ? Math.round(cl.sun[cm]) : '–'}h</b><small>a day</small></div>
        <div data-tip="${cl.rain_days?.[cm] ?? '–'} rainy days, ${t.rain_mm?.[cm] ?? '–'} mm in the month"><span class="k">Rain</span><b class="num">${cl.rain_days?.[cm] ?? '–'}<span style="font-size:14px"> d</span></b><small>${t.rain_mm?.[cm] ?? '–'} mm</small></div>
      </div>
      ${w ? `<div class="wrow">${roseSvg(t.wind.rose[cm])}<div>Wind ${w.near >= .55 ? 'steady from the' : 'variable, most often from the'} <b>${dirName(w.deg)}</b>, ${w.words}.${rel ? ` That's ${rel} at ${esc(sp0.name)}.` : ''}</div></div>` : ''}
      ${A.includes('surf') ? `<div class="ds"><div class="dh"><span class="sw" style="background:${COL.surf}"></span>Surf<span class="dv num">${val('surf', t, cm)}<small> good days</small></span></div>
        ${t.spots.length ? '' : '<div class="muted">No surf breaks near here.</div>'}${t.spots.slice(0, 3).map(sp => `<div class="sp"><b>${esc(sp.name)}</b> <span class="muted">${esc(sp.bottom)}${sp.bottom ? ', ' : ''}faces ${dirName(sp.facing)}${sp.diff ? ` · ${esc(sp.diff)}` : ''}</span><div>${wave(sp.size?.[cm]) || 'no wave data'}${sp.levels && !sp.levels.includes(S.level) ? (sp.levels.length ? `; only counted for ${sp.levels[0] === 'b' ? 'beginners' : 'intermediates'}` : '; too hard, not counted') : sp.am?.[S.level] ? `; clean ${sp.am[S.level][cm]}% of mornings, ${sp.pm[S.level][cm]}% of afternoons` : ''}</div></div>`).join('')}</div>` : ''}
      ${A.includes('hike') ? `<div class="ds"><div class="dh"><span class="sw" style="background:${COL.hike}"></span>Hiking<span class="dv num">${val('hike', t, cm)}<small> good days</small></span></div>
        <div>${Math.max(0, 30 - Math.round(cl.rain_days?.[cm] ?? 0))} dry days, ${tmax}° afternoons${tmax >= 29 ? ': set out early' : tmax <= 14 ? ': bring a warm layer' : ''}. <span class="muted">Weather only; trails come later.</span></div></div>` : ''}
      ${A.includes('city') ? `<div class="ds"><div class="dh"><span class="sw" style="background:${COL.city}"></span>City<span class="dv num">${t.city}<small> of 100</small></span></div>
        <div>${n1(t.life.shops?.eat, 'place', 'places')} to eat and drink within 3 km${t.life.air ? `; ${mins(t.life.air.min)} to the airport` : ''}.</div></div>` : ''}
      ${visaPanel(t, r ? st.vp.at[r.from] : null)}
      <div class="yr"><div class="dh" style="display:flex;justify-content:space-between;font-size:11px;color:var(--ink3);margin-bottom:6px"><span>The year here</span><span>click a month</span></div>${yearSvg(t, cm, inStay)}</div>
    </div>`;
  $('#ov').innerHTML = `<div class="scrim"></div>
    <div class="lhs"><button class="back" id="back">${ICON.arrow}Back to ${nameOf(S.active)} · ${titleOf(p)}</button>
      <div class="eyebrow sn"><span>${eyebrow}</span>${r && R.length > 1 ? `<span class="snv">${[[idx - 1, 'Previous', 'M9.5 3 5 8l4.5 5'], [idx + 1, 'Next', 'M6.5 3 11 8l-4.5 5']].map(([i, w, d]) => i >= 0 && i < R.length ? `<button data-stay="${i}" aria-label="${w} stay" data-tip="${w} stay: ${esc(BY.get(R[i].id).town)}"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></button>` : `<button disabled aria-hidden="true"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></button>`).join('')}</span>` : ''}</div>
      <h1 class="display">${esc(t.town)}<br><em>${t.region && !t.town.startsWith(t.region) ? esc(t.region) + ', ' : ''}${cname(t.country)}</em></h1>
      <div class="coord">${Math.abs(t.lat).toFixed(2)}° ${t.lat < 0 ? 'S' : 'N'} &nbsp;·&nbsp; ${Math.abs(t.lon).toFixed(2)}° ${t.lon < 0 ? 'W' : 'E'}${t.life.population ? ` &nbsp;·&nbsp; ${people(t.life.population).replace(/^A (village|small town|town|city) of about /, (m, k) => k + ' of ').replace(/ people$/, '')}` : ''}</div>
      ${t.voice ? `<div class="voice"><span class="eyebrow">Why locals love it</span><p>${esc(t.voice)}</p></div>` : ''}
      ${placeLede(t) ? `<p class="lede pfacts">${placeLede(t)}</p>` : ''}
      ${cost}
    </div>
    ${dayp}
    ${trail(R)}
    <div class="glass mkey" style="left:${planX() * 100}%">
      <span data-tip="Cafés, restaurants and bars; where they crowd together, one mark with a count">${eatB(16)}eating out</span><span data-tip="Supermarkets and markets">${bskB(false, 16)}groceries</span>
      <span><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="${INK}"><circle cx="9" cy="9" r="2.4" stroke-opacity=".8"/><circle cx="9" cy="9" r="5" stroke-opacity=".5"/><circle cx="9" cy="9" r="7.6" stroke-opacity=".3"/></svg>centre<span class="xl">, 5 · 10 · 15 min walk</span></span>
      <span>${houseN(1, 18)}rental areas</span>
      ${(t.outdoors || []).length ? `<span><svg width="11" height="11"><path d="M5.5 1l4.8 8.5H.7z" fill="${COL.hike}"/></svg>hiking</span>` : ''}
      <span class="zm"><button data-z="-1" aria-label="Zoom out">−</button><button data-z="1" aria-label="Zoom in">+</button></span></div>
    <div class="mapmsg" id="mapmsg"></div>`;
  const o = $('#ov');
  $('#back').onclick = () => wholePlan();
  bindTrail(R);
  o.querySelectorAll('[data-pm]').forEach(b => b.onclick = () => { PL.cm = +b.dataset.pm; renderPlan() });
  o.querySelectorAll('[data-z]').forEach(b => b.onclick = () => zoomPlace(+b.dataset.z));
  o.querySelectorAll('[data-stay]').forEach(b => b.onclick = () => { const x = R[+b.dataset.stay]; enterPlace(x.id, x.from) });
}

/* ---------- living there: where you'd rent, what's a walk away, how far the rest is ---------- */
const RADE = Math.PI / 180;
const gd = (a, b) => { const la = a.lat * RADE, lb = b.lat * RADE, dl = (b.lon - a.lon) * RADE, dp = lb - la;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.sin(dp / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2)) };
const brg = (a, b) => { const la = a.lat * RADE, lb = b.lat * RADE, dl = (b.lon - a.lon) * RADE;
  return (Math.atan2(Math.sin(dl) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dl)) / RADE + 360) % 360 };
const pt = a => ({ lon: a[0], lat: a[1] });
const onFoot = m => Math.max(1, Math.round(m / WALK));
const byCar = m => Math.max(3, Math.round(3 + m / 1000 * 1.35 / 40 * 60));     // 40 km/h on roads 1.35 times the straight line
const trip = m => m <= 1800 ? { min: onFoot(m), by: 'walk' } : { min: byCar(m), by: 'drive' };
const airMin = (t, p) => { const a = t.life.air; if (!a) return null; if (a.lon == null) return a.min;
  return Math.max(5, Math.round(a.min + (gd(p, a) - gd(t.centre, a)) / 1000 * 1.35 / 40 * 60)) };
const kmTxt = m => m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : `${m < 9500 ? (m / 1000).toFixed(1).replace(/\.0$/, '') : Math.round(m / 1000)} km`;
const tripTxt = m => { const x = trip(m); return `${x.min} min ${x.by === 'walk' ? 'on foot' : 'by car'}` };
const tripCell = m => { const x = trip(m); return `<span class="tm2">${x.by === 'walk' ? ICON.walk : ICON.car}<b class="num">${x.min}</b>min</span>` };
const TIER = [null, ['Basic', 'older, a simple kitchen, a fan'], ['Comfortable', 'renovated, good wifi, a proper desk'], ['Smart', 'newer and light, a view or a pool']];
const OUTK = { route: 'hiking route', trailhead: 'trailhead', peak: 'peak', park: 'national park', reserve: 'nature reserve' };
const centreName = t => t.centre.street || t.centre.name || `the middle of ${t.town}`;
const short = s => String(s || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();

function stayCtx(p) {
  const m = p.months, t = BY.get(PL.id), k = PL.k, here = runs(m).filter(r => r.id === t.id);
  const r = here.find(x => k >= x.from && k <= x.to) || here[0] || null;
  return { t, r, L: r ? r.len : 4, cm: PL.cm, inStay: new Set(r ? Array.from({ length: r.len }, (_, j) => cal(r.from + j)) : []) };
}
// each rental area's rent: the town's furnished-let range, spread by how close the area is to the surf and the centre
function rents(t, L, cm) {
  const c = t.cost, base = rentOf(t, L, cm), [lo, hi] = c.spread || [.84, 1.18];
  const A = t.areas || [], ss = A.map(a => a.s), mn = Math.min(...ss), mx = Math.max(...ss);
  return { base, lo: base * lo, hi: base * hi, areas: A.map((a, i) => { const q = A.length > 1 && mx - mn > .04 ? .1 + .8 * (a.s - mn) / (mx - mn) : .5;
    return { ...a, i: i + 1, rent: base * (lo + q * (hi - lo)), tier: q >= .62 ? 3 : q >= .36 ? 2 : 1 } }) };
}
function reach(t, p) {
  const near = (list, f) => list.map(x => [x, gd(p, f(x))]).sort((a, b) => a[1] - b[1])[0] || null;
  return { centre: gd(p, t.centre), groc: near(t.groc || [], pt), surf: near(t.spots, x => x), trail: near((t.outdoors || []).some(o => o.kind !== 'reserve') ? t.outdoors.filter(o => o.kind !== 'reserve') : t.outdoors || [], x => x), air: airMin(t, p) };   // reserves can be heritage sites, so trails and peaks first
}

function liveGrid(t, R, L) {
  const a = R.areas, h = HH[S.hh];
  if (!a.length) return `<p class="none">No holiday lets are mapped on OpenStreetMap around ${esc(t.town)} yet, so there are no rental areas to show. A furnished let for ${h.who} runs about <b>${money(R.lo)} to ${money(R.hi)}</b> a month.</p>`;
  const X = a.map(x => ({ x, r: reach(t, x) }));
  const low = f => { const v = X.map(f).filter(v => v != null); return v.length > 1 ? Math.min(...v) : null };
  const row = (head, sub, cells, cls = '', ic = '') => `<div class="rh"><span class="ri">${ic}</span><span>${head}${sub ? `<small>${sub}</small>` : ''}</span></div>${cells.map(c => `<div class="${cls}">${c}</div>`).join('')}`;
  const win = (v, b, html, col) => b != null && v === b ? `<span class="win">${col ? `<i class="sw" style="background:${col}"></i>` : ''}${html}</span>` : html;
  const c = t.centre;
  let g = `<div class="rh"></div>` + X.map(({ x, r }) => `<div class="ah">${houseN(x.i, 26)}<div><b>${esc(x.name)}</b><small>${r.centre < 300 ? 'in the centre' : `${kmTxt(r.centre)} ${dirName(brg(c, x))} of the centre`}</small></div></div>`).join('');
  const span = R.hi - R.lo || 1, rb = low(q => Math.round(q.x.rent));
  g += row('A month’s rent', `furnished, ${h.sub.split(' · ')[0]}, ${L <= 3 ? '2–3' : '4–6'} month let`, X.map(({ x }) =>
    `${win(Math.round(x.rent), rb, `<b class="pr num">${money(x.rent)}</b>`)}<span class="rbar" data-tip="Where this sits in ${esc(t.town)}'s range for ${h.who}: ${money(R.lo)} to ${money(R.hi)}"><i style="left:${((x.rent - R.lo) / span * 100).toFixed(1)}%"></i></span>`), 'rent', gl(GLYPH.house, 15, 1.8));
  g += row('What you get', 'placeholder until listings are read', X.map(({ x }) =>
    `<span class="pips">${[1, 2, 3].map(n => `<i class="${n <= x.tier ? 'on' : ''}"></i>`).join('')}</span><b class="tier">${TIER[x.tier][0]}</b><small>${TIER[x.tier][1]}</small>`));
  g += row('What’s there', 'holiday lets on OpenStreetMap', X.map(({ x }) =>
    `<span class="num">${x.n}</span> lets, ${x.kinds.length ? 'mostly ' + x.kinds[0][0] : ''}${x.kinds[1] ? `<small>and ${x.kinds.slice(1, 3).map(k => k[0]).join(', ')}</small>` : ''}`));
  const eatPts = (t.poi || []).filter(q => q[2] === 'e').map(pt), eat10 = X.map(({ x }) => eatPts.filter(q => gd(x, q) <= 10 * WALK).length), be = eat10.length > 1 ? Math.max(...eat10) : null;
  if (eatPts.length) g += row('Eating out', 'places within a 10 minute walk', eat10.map(n => `${be != null && n === be && n ? `<span class="win"><i class="sw" style="background:${COL.city}"></i><b class="pr num">${n}</b></span>` : `<b class="pr num">${n}</b>`}<small>cafés, restaurants and bars</small>`), '', eatB(15));
  const bc = low(q => trip(q.r.centre).min);
  g += row('The centre', esc(short(centreName(t))), X.map(({ r }) => win(trip(r.centre).min, bc, tripCell(r.centre), COL.city)), '', `<svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor"><circle cx="9" cy="9" r="2.4"/><circle cx="9" cy="9" r="5" stroke-opacity=".6"/><circle cx="9" cy="9" r="7.6" stroke-opacity=".35"/></svg>`);
  if ((t.groc || []).length) { const bg = low(q => q.r.groc && trip(q.r.groc[1]).min);
    g += row('Groceries', 'the nearest supermarket or market', X.map(({ r }) => `${win(trip(r.groc[1]).min, bg, tripCell(r.groc[1]), COL.city)}<small>${esc(r.groc[0][2] || (r.groc[0][3] === 'market' ? 'a market' : 'a supermarket'))}</small>`), '', bskB(false, 15)) }
  if (t.spots.length) { const bs = low(q => trip(q.r.surf[1]).min);
    g += row('Surf', 'the nearest break', X.map(({ r }) => `${win(trip(r.surf[1]).min, bs, tripCell(r.surf[1]), COL.surf)}<small>${esc(short(r.surf[0].name))}</small>`), '', `<svg width="14" height="14" viewBox="0 0 22 22"><circle cx="11" cy="11" r="4.2" fill="${COL.surf}"/><path d="M11 1.5 14 6.5H8z" fill="${COL.surf}"/></svg>`) }
  if ((t.outdoors || []).length) { const bt = low(q => trip(q.r.trail[1]).min);
    g += row('Hiking', 'the nearest trail, peak or park', X.map(({ r }) => `${win(trip(r.trail[1]).min, bt, tripCell(r.trail[1]), COL.hike)}<small>${esc(r.trail[0].name)}</small>`), '', `<svg width="13" height="13"><path d="M6.5 1.5l5.5 9.5H1z" fill="${COL.hike}"/></svg>`) }
  if (t.life.air) { const ba = low(q => q.r.air);
    g += row('The airport', `${esc(t.life.air.iata)}${t.life.air.note ? ', ' + esc(t.life.air.note) : ''}`, X.map(({ r }) => win(r.air, ba, `<span class="tm2">${ICON.car}<b class="num">${r.air}</b>min</span>`)), '', `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">${PLANE}</svg>`) }
  return `<div class="lgrid" style="--n:${a.length}">${g}</div>`;
}

// the wider area as a compass card round the centre: direction true, distance as the time it takes to get there
function farChart(t) {
  const c = t.centre, cx = 170, cy = 170, R0 = 138;
  const far = Math.max(...t.spots.map(s => trip(gd(c, s)).min), ...(t.outdoors || []).map(o => trip(gd(c, o)).min), t.life.air?.lon != null ? t.life.air.min : 0, 20);
  const MAXM = [30, 45, 60, 90, 120, 180, 240, 360].find(v => v >= far * 1.05) || 360, rr = mn => Math.sqrt(Math.min(mn, MAXM) / MAXM) * R0;
  const RINGS = [[10, '10 min'], [30, '30 min'], [60, '1 h'], [120, '2 h'], [240, '4 h']].filter(([m]) => m < MAXM).concat([[MAXM, MAXM < 60 ? MAXM + ' min' : MAXM / 60 + ' h']]);
  const P = (b, r) => [cx + r * Math.sin(b * RADE), cy - r * Math.cos(b * RADE)];
  const items = [];
  for (const s of t.spots) { const d = gd(c, s), x = trip(d); items.push({ k: 'surf', name: short(s.name), b: brg(c, s), mn: x.min, sub: tripTxt(d), d }) }
  for (const o of t.outdoors || []) { const d = gd(c, o); items.push({ k: 'hike', name: o.name, b: brg(c, o), mn: trip(d).min, sub: tripTxt(d), d, kind: o.kind, ele: o.ele }) }
  const air = t.life.air;
  if (air?.lon != null) items.push({ k: 'air', name: air.iata, b: brg(c, air), mn: air.min, sub: `${air.min} min by road`, d: air.d });
  let s = `<defs><pattern id="seah" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="${COL.surf}" stroke-opacity=".35" stroke-width="1.2"/></pattern></defs>`;
  const f = t.spots[0]?.facing;
  if (f != null) { const a0 = f - 70, a1 = f + 70, p0 = P(a0, R0), p1 = P(a1, R0);
    s += `<path d="M${cx} ${cy}L${p0[0].toFixed(1)} ${p0[1].toFixed(1)}A${R0} ${R0} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}Z" fill="url(#seah)"/>`;
    const pl = P(f, R0 - 14); s += `<text x="${pl[0].toFixed(1)}" y="${pl[1].toFixed(1)}" font-size="12" font-style="italic" font-family="Besley,serif" fill="${COL.surf}" text-anchor="middle" dominant-baseline="middle">the sea</text>` }
  for (const [mn, lb] of RINGS) {
    s += `<circle cx="${cx}" cy="${cy}" r="${rr(mn).toFixed(1)}" fill="none" stroke="${INK}" stroke-opacity="${mn === MAXM ? .3 : .13}" ${mn === MAXM ? '' : 'stroke-dasharray="2 3"'}/>`;
    s += `<text x="${(cx + rr(mn) * .72 + 3).toFixed(1)}" y="${(cy - rr(mn) * .69).toFixed(1)}" font-size="9.5" fill="${INK3}">${lb}</text>` }
  for (let k = 0; k < 32; k++) { const a = k * 11.25, l = k % 8 === 0 ? 9 : k % 2 === 0 ? 5 : 3, p0 = P(a, R0 + 3), p1 = P(a, R0 + 3 + l);
    s += `<line x1="${p0[0].toFixed(1)}" y1="${p0[1].toFixed(1)}" x2="${p1[0].toFixed(1)}" y2="${p1[1].toFixed(1)}" stroke="${INK}" stroke-opacity="${k % 8 === 0 ? .6 : .3}"/>` }
  s += ['N', 'E', 'S', 'W'].map((l, i) => { const p = P(i * 90, R0 + 22); return `<text x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" font-size="10" font-weight="600" fill="${INK2}" text-anchor="middle" dominant-baseline="middle" letter-spacing=".1em">${l}</text>` }).join('');
  s += `<circle cx="${cx}" cy="${cy}" r="3" fill="${INK}"/><circle cx="${cx}" cy="${cy}" r="7" fill="none" stroke="${INK}" stroke-opacity=".5"/>`;
  // labels: right of the mark on the east side, left on the west, nudged apart so none overlap
  const pos = items.map(it => { const r = rr(it.mn), [x, y] = P(it.b, Math.max(10, r)); return { ...it, x, y, ly: y, right: x >= cx } });
  for (const side of [true, false]) { const g = pos.filter(p => p.right === side).sort((a, b) => a.y - b.y);
    for (let i = 1; i < g.length; i++) if (g[i].ly - g[i - 1].ly < 13) g[i].ly = g[i - 1].ly + 13 }
  for (const p of pos) {
    const col = p.k === 'surf' ? COL.surf : p.k === 'hike' ? COL.hike : INK;
    s += p.k === 'surf' ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${col}" stroke="${CARD}" stroke-width="1.4"/>`
      : p.k === 'hike' ? `<path d="M${p.x.toFixed(1)} ${(p.y - 5.5).toFixed(1)}l5 8.5h-10z" fill="${col}" stroke="${CARD}" stroke-width="1.2"/>`
      : `<g transform="translate(${(p.x - 7).toFixed(1)} ${(p.y - 7).toFixed(1)}) scale(.58)" fill="${INK}">${PLANE}</g>`;
    const lx = p.x + (p.right ? 9 : -9);
    if (Math.abs(p.ly - p.y) > 3) s += `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${(p.ly - 3).toFixed(1)}" stroke="${INK3}" stroke-opacity=".5"/>`;
    s += `<text x="${lx.toFixed(1)}" y="${(p.ly + 3.5).toFixed(1)}" font-size="10.5" fill="${INK}" text-anchor="${p.right ? 'start' : 'end'}" data-tip="<b>${esc(p.name)}</b><br>${p.sub}, ${kmTxt(p.d)} ${dirName(p.b)}">${esc(p.name.length > 22 ? p.name.slice(0, 21) + '…' : p.name)}</text>`;
  }
  const list = [];
  if (air) list.push(`<div class="fr"><span class="fi">${`<svg width="14" height="14" viewBox="0 0 24 24" fill="${INK}">${PLANE}</svg>`}</span><div><b>${esc(air.name)} (${esc(air.iata)})</b><small>${air.min} min by road${air.d ? `, ${kmTxt(air.d)} ${dirName(brg(c, air))}` : ''}${air.note ? ' · ' + esc(air.note) : ''}</small></div></div>`);
  for (const p of pos.filter(p => p.k === 'hike')) list.push(`<div class="fr"><span class="fi"><svg width="12" height="12"><path d="M6 1l5.2 9H.8z" fill="${COL.hike}"/></svg></span><div><b>${esc(p.name)}</b><small>${OUTK[p.kind] || 'outdoors'}${p.ele ? `, ${p.ele.toLocaleString('en-AU')} m` : ''} · ${p.sub}, ${kmTxt(p.d)} ${dirName(p.b)}</small></div></div>`);
  if (!(t.outdoors || []).length) list.push(`<div class="fr"><span class="fi"><svg width="12" height="12"><path d="M6 1l5.2 9H.8z" fill="none" stroke="${INK3}"/></svg></span><div><b>No trails mapped nearby</b><small>nothing on OpenStreetMap within 25 km</small></div></div>`);
  for (const p of pos.filter(p => p.k === 'surf')) list.push(`<div class="fr"><span class="fi"><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="${COL.surf}"/></svg></span><div><b>${esc(p.name)}</b><small>surf · ${p.sub}, ${kmTxt(p.d)} ${dirName(p.b)}</small></div></div>`);
  if (t.life.hospital) list.push(`<div class="fr"><span class="fi"><svg width="12" height="12"><path d="M6 1.5v9M1.5 6h9" stroke="${INK}" stroke-width="2.2"/></svg></span><div><b>${esc(t.life.hospital.name)}</b><small>hospital · ${t.life.hospital.min} min by road</small></div></div>`);
  return `<div class="far"><svg viewBox="-40 0 420 340" width="100%" style="display:block;max-width:420px;overflow:visible">${s}</svg><div class="flist">${list.join('')}</div></div>`;
}

function placeBody(p) {
  const { t, L, cm } = stayCtx(p), R = rents(t, L, cm);
  const c = t.centre, eat = (t.poi || []).filter(q => q[2] === 'e').length;
  const na = R.areas.length, pair = na && na < 3 ? ` duo d${na}` : '';   // one or two areas leave room, so the wider area sits beside them
  $('#main').innerHTML = `<section class="sect live">
    <div class="shd"><div><div class="eyebrow">Living in ${esc(t.town)}</div><h2 style="margin-top:10px">Where you’d rent, what’s a walk away, <em>and how far the rest is</em></h2>
      <p class="lede" style="max-width:720px">The centre is ${c.street ? `<b>${esc(c.street)}</b>, where` : c.name ? `<b>${esc(c.name)}</b>, where` : 'where'} places to eat are thickest${eat ? ` (${eat} within 3.5 km)` : ''}; the rings on the map are a 5, 10 and 15 minute walk from it. Prices are for ${HH[S.hh].who}, a ${L <= 3 ? '2–3' : '4–6'} month furnished let starting in ${MONL[cm]}.</p></div></div>
    <div class="lcards${pair}"><div class="card"><div class="ch"><span class="eyebrow">Where you’d live</span><span class="muted">numbered as on the map${na > 1 ? ' · the best of each row in bold' : ''}</span></div>${liveGrid(t, R, L)}</div>
    <div class="card"><div class="ch"><span class="eyebrow">Further afield</span><span class="muted">from the centre · direction true, distance in time</span></div>${farChart(t)}</div></div>
    <p class="fnote">Rental areas are where holiday lets cluster on OpenStreetMap, named by the nearest neighbourhood. Rents spread ${esc(t.town)}’s furnished-let range (${money(R.lo)} to ${money(R.hi)} for ${HH[S.hh].who}) by how close each area is to the surf and the centre; the quality marks are placeholders until listings are read. Times come from straight-line distance: on foot up to 1.8 km at a steady walk, by car beyond that; the airport and hospital times are by road. Places from OpenStreetMap; some towns are mapped more fully than others. “Why locals love it” is written from what’s widely known about each town, not quoted from residents.</p>
  </section>`;
}

// the map's markers for the close-up: the centre, the rental areas, supermarkets and markets, trails and the airport
function placeMarks(t) {
  const c = t.centre, m = [];
  (t.groc || []).forEach(g => m.push({ lon: g[0], lat: g[1], cls: 'gr', html: bskB(g[3] === 'market', 19),
    tip: `<b>${esc(g[2] || (g[3] === 'market' ? 'Market' : 'Supermarket'))}</b><br>${g[3] === 'market' ? 'market' : 'supermarket'}, ${tripTxt(gd(c, pt(g)))} from the centre` }));
  (t.outdoors || []).forEach(o => m.push({ lon: o.lon, lat: o.lat, cls: 'hk', anchor: 'left', offset: [-6, 0], html: `<svg width="12" height="12"><path d="M6 1l5.2 9H.8z"/></svg><span>${esc(o.name)}</span>`,
    tip: `<b>${esc(o.name)}</b><br>${OUTK[o.kind] || 'outdoors'}${o.ele ? `, ${o.ele} m` : ''}<br>${tripTxt(gd(c, o))} from the centre` }));
  const a = t.life.air;
  if (a?.lon != null) m.push({ lon: a.lon, lat: a.lat, cls: 'ap', html: `<svg width="16" height="16" viewBox="0 0 24 24">${PLANE}</svg><span>${esc(a.iata)}</span>`, tip: `<b>${esc(a.name)}</b><br>${a.min} min by road from the centre` });
  rents(t, PL ? stayCtx(plan()).L : 4, PL?.cm ?? 0).areas.forEach(a => m.push({ lon: a.lon, lat: a.lat, cls: 'ar', anchor: 'top', offset: [0, 6], html: `${houseN(a.i, 26)}<span>${esc(a.name)}</span>`,
    tip: `<b>${a.i} · ${esc(a.name)}</b><br>${a.n} holiday lets, mostly ${a.kinds[0]?.[0] || 'flats'}<br>about ${money(a.rent)} a month · ${TIER[a.tier][0].toLowerCase()}<br>${tripTxt(gd(c, a))} to the centre` }));
  m.push({ lon: c.lon, lat: c.lat, cls: 'ctr', anchor: 'bottom', offset: [0, -10], html: `<span>Centre${c.street ? `<small>${esc(c.street)}</small>` : ''}</span>`,
    tip: `<b>The centre</b><br>where places to eat are densest${c.street ? `, along ${esc(c.street)}` : ''}<br>rings: a 5, 10 and 15 minute walk` });
  return m;
}

/* ---------- value for money: every town, cost against the activity ---------- */
function front(a) {
  const pts = TOWNS.map(t => ({ t, x: typical(t), y: annual(a, t) }));
  return { pts, front: pts.filter(p => !pts.some(q => q !== p && q.x <= p.x && q.y >= p.y && (q.x < p.x || q.y > p.y))).sort((p, q) => p.x - q.x) };
}
function drawScatter(mine) {
  const a = S.scLens, col = COL[a], { pts, front: fr } = front(a);
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x0 = Math.min(...xs) * .92, x1 = Math.max(...xs, S.target) * 1.04, y1 = Math.max(...ys) * 1.1;
  const X = v => 70 + (v - x0) / (x1 - x0) * 900, Y = v => 350 - v / y1 * 320;
  let s = '';
  const yt = a === 'city' ? [0, 25, 50, 75, 100] : [0, 100, 200, 300];
  yt.filter(v => v <= y1).forEach(v => s += `<line x1="70" x2="970" y1="${Y(v)}" y2="${Y(v)}" stroke="${GRID}"/><text x="60" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="${INK3}">${v}</text>`);
  const step = (x1 - x0) * rate() > 8000 ? 2000 : 1000;
  for (let v = Math.ceil(x0 * rate() / step) * step; v <= x1 * rate(); v += step) s += `<text x="${X(v / rate())}" y="372" text-anchor="middle" font-size="12" fill="${INK3}">${sym()}${(v / 1000).toFixed(0)}k</text>`;
  s += `<text x="970" y="394" text-anchor="end" font-size="12" fill="${INK3}">typical month on a 4–6 month let →</text>`;
  s += `<text x="70" y="18" font-size="12" fill="${INK3}">↑ ${a === 'city' ? 'city life, of 100' : ACT[a].unit + ' a year'}</text>`;
  s += `<line x1="${X(S.target)}" x2="${X(S.target)}" y1="26" y2="350" stroke="${INK}" stroke-opacity=".6" stroke-dasharray="4 4" stroke-width="1.2"/><text x="${X(S.target) + 6}" y="36" font-size="12" fill="${INK2}">your target</text>`;
  s += `<polyline points="${fr.map(p => X(p.x) + ',' + Y(p.y)).join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-opacity=".35" stroke-linejoin="round"/>`;
  const sel = id => mine.has(id);
  const boxes = [];
  pts.forEach(p => boxes.push({ x: X(p.x) - 6, y: Y(p.y) - 6, w: 12, h: 12, dot: true }));
  const labels = new Map();
  [...pts.filter(p => sel(p.t.id)), ...fr.filter(p => !sel(p.t.id))].forEach(p => {
    const w = p.t.town.length * 6.6 + 4, cx = X(p.x), cy = Y(p.y);
    for (const [dx, dy, anchor] of [[11, 4, 'start'], [-11, 4, 'end'], [0, -12, 'middle'], [0, 20, 'middle']]) {
      const bx = anchor === 'start' ? cx + dx : anchor === 'end' ? cx + dx - w : cx - w / 2;
      const b = { x: bx, y: cy + dy - 11, w, h: 14 };
      const others = boxes.filter(o => o.dot ? !sel(p.t.id) && Math.hypot(o.x + 6 - cx, o.y + 6 - cy) > 1 : true);
      if (others.every(o => !(b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y))) { boxes.push(b); labels.set(p, { x: cx + dx, y: cy + dy, anchor }); break }
    }
  });
  pts.sort((p, q) => (fr.includes(p) - fr.includes(q)) || (sel(p.t.id) - sel(q.t.id))).forEach(p => {
    const on = fr.includes(p), cx = X(p.x), cy = Y(p.y), big = sel(p.t.id), L = labels.get(p);
    const beat = on ? null : pts.find(q => q !== p && q.x <= p.x && q.y >= p.y);
    const tipTxt = `<b>${esc(p.t.town)}</b> <span class='tm'>${cname(p.t.country)}</span><br>${money(p.x)} a month · ${p.y} ${a === 'city' ? 'of 100' : 'days'}<br><span class='tm'>${on ? 'best value at this price' : esc(beat.t.town) + ' is cheaper and better'}</span>`;
    s += `<g data-id="${p.t.id}" style="cursor:pointer" data-tip="${tipTxt}"><circle cx="${cx}" cy="${cy}" r="14" fill="transparent"/>
      <circle cx="${cx}" cy="${cy}" r="${big ? 7.5 : 5.5}" fill="${on ? col : OFF}" stroke="${big ? INK : CARD}" stroke-width="2"/>
      ${L ? `<text x="${L.x}" y="${L.y}" text-anchor="${L.anchor}" font-size="12" fill="${big ? INK : INK2}" font-weight="${big ? 600 : 400}" paint-order="stroke" stroke="${CARD}" stroke-width="3">${esc(p.t.town)}</text>` : ''}</g>`;
  });
  const svg = $('#sc'); svg.innerHTML = s;
  svg.querySelectorAll('g[data-id]').forEach(g => g.onclick = () => enterPlace(g.dataset.id));
}

/* ---------- start ---------- */
(async () => {
  G = initGlobe($('#gl'), $('#pins')).then(() => true, e => { console.warn('globe', e); return false });
  $('#ov').innerHTML = '<div class="empty wait"><p>Loading the towns…</p></div>';
  try {
    const r = await fetch('data.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    D = await r.json();
  } catch {
    $('#ov').innerHTML = `<div class="empty"><h2>The towns didn’t load</h2><p>The connection may have dropped. <button class="btn" onclick="location.reload()">Try again</button></p></div>`;
    return;
  }
  REGIONS = D.regions || [];
  const order = REGIONS.flatMap(([, cs]) => cs);
  TOWNS = D.towns.sort((a, b) => order.indexOf(a.country) - order.indexOf(b.country) || a.lon - b.lon);
  BY = new Map(TOWNS.map(t => [t.id, t]));
  if (S.plans && S.plans.some(p => p.months.length !== S.months || p.months.some(id => id && !BY.has(id)))) S.plans = null;
  if (!S.plans && S.view !== 'setup') buildPlans();
  S.stamped ||= { start: S.start, months: S.months };
  // older saves could hold two options with the same towns: lay the later one out afresh
  S.plans?.slice(0, 3).forEach((p, i, all) => { const o = all.slice(0, i).map(q => q.months); if (o.some(x => x.join() === p.months.join())) p.months = fresh(p.k, o) });
  S.gm = null;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const want = location.hash.slice(1);                   // a link straight to a town, the plan or setup
  if (BY.has(want) || want === 'plan') { if (!S.plans) buildPlans(); S.view = 'plan' } else if (want === 'setup') S.view = 'setup';
  render();
  if (BY.has(want)) await enterPlace(want, null, false);
  trackUrl(true);
})();
