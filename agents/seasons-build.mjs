#!/usr/bin/env node
// Data for Seasons (seasons/index.html). No dependencies.
//
//   node agents/seasons-life.mjs    → agents/out/seasons-life.json   OpenStreetMap around each town (cached; run first for new towns)
//   node agents/seasons-build.mjs   → seasons/data.json              what the page loads (and seasons/towns/, one file per close-up)
//
// Reads public inputs only: the catalogue (seasons/catalogue/towns.json and countries.json), the computed climate and surf model
// (agents/out/seasons-model.json) and the OpenStreetMap fetches (agents/out/seasons-life.json, seasons-poi.json). It never reads
// agents/private/. Everything here is good enough to judge a design, not to plan with:
//   surf     good beginner and intermediate days a month, counted from 2022–2025 wave and wind history at each break
//   hiking   weather only: dry days a month × how comfortable the afternoon temperature is (trails not counted yet)
//   city     a stand-in index: places to eat within 3 km, town size and drive time to the airport
//   cost     A$ a month: furnished-let rent by bedrooms, food and everyday costs; the page scales them per household.
//            Towns without researched rents get an estimate (cost.est) from Numbeo's country rent index, fitted on a log scale to
//            the towns that have been researched (cheap countries' furnished lets cost more than the index suggests, dear ones' less),
//            15% more in cities of a million or more.
//   stay     holiday stays for one passport (PASSPORT below), the only one researched so far
//   visas    by country: the nomad or other medium-stay visa open to that passport after the holiday stay
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..');
const read = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch (e) { if (d !== undefined) return d; throw new Error(`${f}: ${e.message}`) } };
const CAT = read(join(root, 'seasons', 'catalogue', 'towns.json'));
const CTY = read(join(root, 'seasons', 'catalogue', 'countries.json'));
const OSM = read(join(here, 'out', 'seasons-life.json'), {});
const POP = read(join(root, 'seasons', 'catalogue', 'populations.json'), { towns: {} }).towns;   // corrections, which win over towns.json
const MODEL = read(join(here, 'out', 'seasons-model.json'), { towns: {} }).towns;
const PASSPORT = 'AU';
const VISAS = read(join(root, 'seasons', 'catalogue', 'visas.json'));   // what comes after the holiday stay in each country, for the same passport

const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
const logScale = (v, lo, hi) => v > 0 ? clamp(100 * Math.log(v / lo) / Math.log(hi / lo)) : 0;
const r = x => x == null ? null : Math.round(x);
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Shops and places to eat within 3 km, counted from the saved OpenStreetMap layer, for towns agents/seasons-services.mjs hasn't reached.
// Without them a big city would score as if it had nowhere to eat.
function counts(p) {
  const L = OSM[p.id]; if (!L) return {};
  const in3 = q => { const x = (q[0] - p.lon) * Math.cos(p.lat * Math.PI / 180), y = q[1] - p.lat; return Math.hypot(x, y) * 111.195 < 3 };
  const g = kind => (L.g || []).filter(q => q[3] === kind && in3(q)).length;
  return { food_drink: (L.e || []).filter(in3).length, supermarkets: g('super'), markets: g('market'), pharmacies: (L.p || []).filter(in3).length };
}
function peakMonths(s) {                                  // "Jul–Sep" or "Dec–Mar" → month indexes
  const m = String(s || '').match(/([A-Z][a-z]{2})\s*[–-]\s*([A-Z][a-z]{2})/);
  if (!m) return [];
  const a = MON.indexOf(m[1]), b = MON.indexOf(m[2]);
  if (a < 0 || b < 0) return [];
  const out = [];
  for (let i = a; ; i = (i + 1) % 12) { out.push(i); if (i === b || out.length > 12) break; }
  return out;
}
function comfort(t) { return t == null ? 0 : t < 8 ? 0 : t < 14 ? (t - 8) / 6 : t <= 27 ? 1 : t < 35 ? (35 - t) / 8 : 0; }   // tropical coasts: walk early


const fxRes = await fetch('https://open.er-api.com/v6/latest/AUD');
if (!fxRes.ok) throw new Error('exchange rates: HTTP ' + fxRes.status);
const FX = (await fxRes.json()).rates;                    // units of each currency per A$1
const toAUD = (v, c) => c === 'AUD' ? v : FX[c] ? v / FX[c] : null;

const au = CTY.countries.AU.prices, towns = [], missing = [];
// rent estimates: how a researched 3-bedroom furnished let (2–3 months) compares with its country's rent index
const med = a => { const v = [...a].sort((x, y) => x - y); return v.length ? v[v.length >> 1] : null };
const FIT = CAT.towns.map(p => { const b = p.rent?.beds?.[3], ri = CTY.countries[p.country]?.prices?.rent;
  const a = b && toAUD((b.m2_3[0] + b.m2_3[1]) / 2, p.rent.currency), c = b && toAUD((b.m4_6[0] + b.m4_6[1]) / 2, p.rent.currency);
  return a && ri ? { x: Math.log(ri), y: Math.log(a), q: c / a } : null }).filter(Boolean);
const fit = (P => { if (P.length < 8) return null; const mx = P.reduce((a, p) => a + p.x, 0) / P.length, my = P.reduce((a, p) => a + p.y, 0) / P.length;
  const b = P.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / P.reduce((a, p) => a + (p.x - mx) ** 2, 0); return { a: Math.exp(my - b * mx), b } })(FIT);
const Q = med(FIT.map(f => f.q)), K = fit && (ri => fit.a * ri ** fit.b);
for (const p of CAT.towns) {
  const pop = +(POP[p.id] ?? p.life?.population?.value) || null;
  const cc = CTY.countries[p.country] || {}, n = cc.prices, m = MODEL[p.id] || {}, cl = m.climate || {}, rt = p.rent || {};
  if (!cl.tmax || !n) { missing.push(`${p.town} (${!n ? 'no price level for ' + p.country : 'no climate yet'})`); continue; }
  const mid = b => b ? toAUD((b[0] + b[1]) / 2, rt.currency) : null;
  const beds = Object.fromEntries(Object.entries(rt.beds || {}).map(([k, v]) => [k, { r23: r(mid(v.m2_3)), r46: r(mid(v.m4_6)) }]));
  const lg = rt.long, life = p.life?.food_drink == null ? { ...p.life, ...counts(p) } : p.life, air = (life.airports || [])[0], tier = p.groceries?.tier ?? 1;
  let b3 = beds[3] || (lg ? { r23: r(toAUD(lg.amount, lg.currency) * 1.3), r46: r(toAUD(lg.amount, lg.currency) * 1.15) } : null), est = false;
  if (!b3 || b3.r23 == null) {
    if (!n.rent || !K) { missing.push(`${p.town} (no rent)`); continue; }
    const big = (pop || 0) >= 1e6 ? 1.15 : 1;
    b3 = { r23: r(K(n.rent) * big), r46: r(K(n.rent) * big * Q) }; est = true;
  }
  const city = .5 * logScale(life.food_drink, 10, 400) + .3 * logScale(pop, 5000, 1e6) +
    .2 * (air?.drive_min == null ? 30 : clamp((120 - air.drive_min) / 100 * 100));
  const spread = est ? [.7, 1.4] : (b => { if (!b) return [.84, 1.18]; const md = (b[0] + b[1]) / 2; return [Math.round(b[0] / md * 100) / 100, Math.round(b[1] / md * 100) / 100] })(rt.beds?.[3]?.m2_3);
  const zero = Array(12).fill(0);
  towns.push({
    id: p.id, town: p.town.split('/')[0].trim(), region: p.region || '', country: p.country,
    lat: p.lat, lon: p.lon,
    surf: m.surf ? { b: m.surf.beginner.map(r), i: m.surf.intermediate.map(r) } : { b: zero, i: zero },
    hike: cl.tmax.map((t, mo) => r(Math.max(0, DIM[mo] - (cl.rain_days?.[mo] ?? 8)) * comfort(t))),
    city: r(city),
    climate: { tmax: cl.tmax.map(v => v == null ? null : Math.round(v)), sea: (cl.sea || []).map(v => v == null ? null : Math.round(v)),
               sun: (cl.sun || []).map(v => v == null ? null : Math.round(v * 10) / 10), rain_days: (cl.rain_days || []).map(r) },
    cost: { rent23: b3.r23, rent46: b3.r46, beds, food: r(1400 * n.groc / au.groc * tier), other: r(2000 * n.col / au.col),
            peak: peakMonths(rt.peak), money: p.money?.use || 'local', spread, ...(est ? { est: true } : {}) },
    stay: { days: cc.stay?.[PASSPORT]?.days ?? 90, t: cc.stay?.[PASSPORT]?.t || '', zone: cc.zone || null },
    life: { airport: air ? `${air.iata}${air.drive_min != null ? ` · ${air.drive_min} min` : ""}` : null, hospital_min: life.hospital?.drive_min ?? null,
            school_min: life.intl_school?.drive_min ?? null, cafes: life.food_drink ?? null, population: pop,
            // the close-up: what daily life looks like within 3 km, and the drives that matter
            shops: { eat: life.food_drink ?? null, super: life.supermarkets ?? null, market: life.markets ?? null, pharm: life.pharmacies ?? null, schools: life.schools_10km ?? null },
            hospital: life.hospital ? { name: life.hospital.name, min: life.hospital.drive_min, km: r(life.hospital.km) } : null,
            air: air ? { iata: air.iata, name: air.name, note: air.note || '', min: air.drive_min } : null,
            school: life.intl_school ? { name: life.intl_school.name, min: life.intl_school.drive_min } : null },
    // surf breaks with the way each beach faces, the usual wave height (m) and the share of clean mornings and afternoons
    spots: (p.spots || []).map(sp => { const q = m.surf?.spots?.[sp.id] || {}, w = q.wind || {};
      return { name: sp.name, lat: sp.lat, lon: sp.lon, facing: sp.facing, bottom: sp.bottom || '', diff: m.difficulty?.[sp.id]?.d || '', levels: (m.difficulty?.[sp.id]?.levels || []).map(l => l[0]), size: q.size || null,
        am: { b: w.beginner?.am || null, i: w.intermediate?.am || null }, pm: { b: w.beginner?.pm || null, i: w.intermediate?.pm || null } } }),
    wind: m.wind?.rose ? { bands: m.wind.bands, rose: m.wind.rose.map(mo => mo && mo.map(d => d.map(v => Math.round(v * 10) / 10))) } : null,
    rain_mm: (cl.rain || []).map(r),
    notes: { money: p.money?.note || '', groceries: p.groceries?.note || '' },
    voice: p.voice || null,
  });
}
if (missing.length) console.warn(`left out ${missing.length}: ${missing.join(', ')}`);

// places to eat, shops, markets and pharmacies within 3 km of each town, as points for the close-up map (OpenStreetMap via Overpass).
// Cached in agents/out/seasons-poi.json so a rebuild doesn't ask again; delete that file to refresh.
const POI_FILE = join(here, 'out', 'seasons-poi.json');
let poi = {}; try { poi = JSON.parse(readFileSync(POI_FILE, 'utf8')) } catch {}
const EAT = 'cafe|restaurant|fast_food|bar|pub|ice_cream|food_court';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
async function overpass(t, i = 0) {
  const a = `(around:3000,${t.lat},${t.lon})`;
  const q = `[out:json][timeout:40];(nwr["amenity"~"^(${EAT})$"]${a};nwr["shop"~"^(supermarket|convenience|greengrocer|butcher|bakery|deli|chemist)$"]${a};nwr["amenity"~"^(marketplace|pharmacy)$"]${a};);out center tags qt;`;
  const res = await fetch(OVERPASS[i % OVERPASS.length], { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'seasons-design-mock' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const els = (await res.json()).elements || [];
  return els.map(e => { const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, tg = e.tags || {};
    return lat == null ? null : [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5, new RegExp(`^(${EAT})$`).test(tg.amenity || '') ? 'e' : 's'] }).filter(Boolean);
}
const HAVE = (() => { try { return JSON.parse(readFileSync(join(here, 'out', 'seasons-life.json'), 'utf8')) } catch { return {} } })();   // the newer, fuller fetch
for (const t of towns) {
  if (!poi[t.id] && !HAVE[t.id]) {
    for (let i = 0; i < 3 && !poi[t.id]; i++) {
      try { poi[t.id] = await overpass(t, i); writeFileSync(POI_FILE, JSON.stringify(poi)) }
      catch (e) { console.warn(`poi ${t.town}: ${e.message}`); await new Promise(r => setTimeout(r, 4000 * (i + 1))) }
    }
    await new Promise(r => setTimeout(r, 1200));
  }
  t.poi = poi[t.id] || [];
}
// The close-up's liveability layer, from agents/out/seasons-life.json (built by agents/seasons-life.mjs):
//   centre   where places to eat are densest (a 250 m kernel), named by the street most of them are on, else the neighbourhood
//   poi      the map's dots: e eat, g supermarket or market, s small food shop, p pharmacy
//   groc     supermarkets and markets with their names
//   areas    up to three rental areas: where holiday lets cluster on OpenStreetMap, named by the nearest neighbourhood.
//            s says how close to the surf and the centre each is (0–1); the page turns that into a price within the town's
//            listing range and a placeholder quality, until real listings are read
//   outdoors the nearest hiking route, trailhead, named peak and park or reserve within 25–30 km
//   air      the airport's position, found by its IATA code
let LIFE = {}; try { LIFE = JSON.parse(readFileSync(join(here, 'out', 'seasons-life.json'), 'utf8')) } catch {}
const dist = (a, b) => { const R = 6371000, la = a[1] * Math.PI / 180, lb = b[1] * Math.PI / 180, dl = (b[0] - a[0]) * Math.PI / 180, dp = lb - la;
  return 2 * R * Math.asin(Math.sqrt(Math.sin(dp / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2)) };
const avg = ps => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
const r5 = v => Math.round(v * 1e5) / 1e5;
const latin = s => !!s && /^[\p{Script=Latin}\p{N}\p{P}\p{S}\p{Zs}\p{M}]+$/u.test(s);   // readers here read Latin script; others fall back to a description
const KIND = { apartment: 'flats', guest_house: 'guest houses', chalet: 'cabins', hostel: 'hostels', hotel: 'hotels', motel: 'motels' };
function centreOf(t, e) {
  if (e.length < 4) return [t.lon, t.lat];
  let best = e[0], bv = -1;
  for (const p of e) { let v = 0; for (const q of e) { const d = dist(p, q); if (d < 800) v += Math.exp(-d * d / (2 * 250 * 250)) } if (v > bv) { bv = v; best = p } }
  return avg(e.filter(q => dist(best, q) < 250));
}
function nameNear(L, p, used, max = 1200) {
  const c = L.n.filter(n => latin(n[2]) && !used.has(n[2])).map(n => [n, dist(n, p)]).filter(x => x[1] < max).sort((a, b) => a[1] - b[1]);
  return c[0]?.[0][2] || null;
}
function rentalAreas(t, L, c) {
  const pts = L.a.filter(p => dist(p, c) < 4000), sea = t.spots.map(s => [s.lon, s.lat]).filter(s => dist(s, c) < 8000);
  const toSea = p => sea.length ? Math.min(...sea.map(s => dist(p, s))) : 3000;
  const k = pts.length >= 14 ? 3 : pts.length >= 6 ? 2 : pts.length >= 2 ? 1 : 0;
  if (!k) return [];
  const near = (q, list) => list.reduce((b, p) => dist(p, q) < dist(b, q) ? p : b, list[0]);
  let seeds = [near(c, pts)];
  if (k > 1) { const sb = sea.length ? near(sea[0], pts) : null; seeds.push(sb && dist(sb, seeds[0]) > 700 ? sb : pts.reduce((b, p) => dist(p, seeds[0]) > dist(b, seeds[0]) ? p : b)) }
  if (k > 2) seeds.push(pts.reduce((b, p) => Math.min(...seeds.map(s => dist(p, s))) > Math.min(...seeds.map(s => dist(b, s))) ? p : b));
  let groups = [];
  for (let it = 0; it < 14; it++) {
    groups = seeds.map(() => []);
    for (const p of pts) { let j = 0; seeds.forEach((s, i) => { if (dist(p, s) < dist(p, seeds[j])) j = i }); groups[j].push(p) }
    seeds = groups.map((g, i) => g.length ? avg(g) : seeds[i]);
  }
  const used = new Set([t.town]);
  return groups.map((g, i) => ({ g, at: seeds[i] })).filter(x => x.g.length >= 2).map(({ g, at }) => {
    const ds = g.map(p => dist(p, at)).sort((a, b) => a - b), kinds = {};
    g.forEach(p => { const k2 = KIND[p[2]] || 'flats'; kinds[k2] = (kinds[k2] || 0) + 1 });
    const dc = dist(at, c), dsea = toSea(at);
    let name = nameNear(L, at, used);
    if (!name) name = [dc < 700 ? 'Around the centre' : null, dsea < 900 && t.spots[0] ? 'By ' + t.spots[0].name.replace(/\s*\(.*\)/, '') : null,
      `${['North', 'East', 'South', 'West'][Math.round(((Math.atan2((at[0] - c[0]) * Math.cos(c[1] * Math.PI / 180), at[1] - c[1]) * 180 / Math.PI + 360) % 360) / 90) % 4]} side`, 'Edge of town', 'Further out']
      .find(n => n && !used.has(n));
    used.add(name);
    const s = .55 * Math.max(0, 1 - dsea / 2500) + .45 * Math.max(0, 1 - dc / 2500);
    return { lon: r5(at[0]), lat: r5(at[1]), r: Math.round(Math.max(160, Math.min(650, ds[Math.floor(ds.length * .7)] || 160))), name, n: g.length,
      kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]), s: Math.round(s * 100) / 100 };
  }).sort((a, b) => b.s - a.s);
}
function outdoors(t, L, c) {
  const LABEL = { route: 'Hiking route', trailhead: 'Trailhead', peak: 'A peak', park: 'National park', reserve: 'Nature reserve' };
  // a park or reserve is placed at its middle, so a big one can sit far from where you'd walk in; 40 km is the limit
  const all = L.h.filter(h => h[3] === 'trailhead' || h[2]).map(h => ({ lon: h[0], lat: h[1], name: latin(h[2]) ? h[2] : LABEL[h[3]], local: latin(h[2]) ? null : h[2] || null,
    kind: h[3], ele: h[4] ?? null, d: Math.round(dist(h, c)) })).filter(h => h.d > 150 && h.d < 40000).sort((a, b) => a.d - b.d);
  const pick = [], seen = new Set(), take = h => { if (h && !seen.has(h.name + h.kind)) { pick.push(h); seen.add(h.name + h.kind) } };
  // walking first: a hiking route, a trailhead, two peaks and a national park; reserves (which include heritage sites) only to fill
  for (const k of ['route', 'trailhead', 'peak', 'peak', 'park']) take(all.find(x => x.kind === k && !seen.has(x.name + x.kind)));
  for (const h of all) { if (pick.length >= 4) break; take(h) }
  return pick.sort((a, b) => a.d - b.d).slice(0, 5);
}
for (const t of towns) {
  const L = LIFE[t.id];
  t.centre = { lon: t.lon, lat: t.lat, name: null, street: null };
  t.groc = []; t.areas = []; t.outdoors = [];
  if (!L) continue;
  const c = centreOf(t, L.e);
  const streets = {}; L.e.filter(e => e[2] && dist(e, c) < 350).forEach(e => { streets[e[2]] = (streets[e[2]] || 0) + 1 });
  const top = Object.entries(streets).sort((a, b) => b[1] - a[1])[0];
  const used = new Set([t.town]);
  t.centre = { lon: r5(c[0]), lat: r5(c[1]), street: top && top[1] >= 3 && latin(top[0]) ? top[0] : null, name: nameNear(L, c, used, 900) };
  const near = arr => arr.filter(p => dist(p, c) < 3600);
  t.poi = [...near(L.e).map(p => [p[0], p[1], 'e']), ...near(L.g).map(p => [p[0], p[1], 'g']), ...near(L.s).map(p => [p[0], p[1], 's']), ...near(L.p).map(p => [p[0], p[1], 'p'])];
  t.groc = near(L.g).map(g => [g[0], g[1], latin(g[2]) ? g[2] : '', g[3], Math.round(dist(g, c))]).sort((a, b) => a[4] - b[4]).slice(0, 24);
  t.areas = rentalAreas(t, L, c);
  t.outdoors = outdoors(t, L, c);
  if (L.air && t.life.air) Object.assign(t.life.air, { lon: L.air[0], lat: L.air[1], d: Math.round(dist(L.air, c)) });
}
const noVoice = towns.filter(t => !t.voice).map(t => t.town);
if (noVoice.length) console.warn('no locals line for: ' + noVoice.join(', '));
// regions in the catalogue's order, each with its countries from west to east
const lonOf = c => { const ts = towns.filter(t => t.country === c); return ts.reduce((s, t) => s + t.lon, 0) / ts.length };
const used = [...new Set(towns.map(t => t.country))];
const regions = CTY.regions.map(rg => [rg, used.filter(c => CTY.countries[c].region === rg).sort((a, b) => lonOf(a) - lonOf(b))]).filter(x => x[1].length);
const stray = used.filter(c => !regions.some(([, cs]) => cs.includes(c)));
if (stray.length) regions.push(['Elsewhere', stray]);
towns.sort((a, b) => a.lon - b.lon);
const out = { built: new Date().toISOString(), fx: { USD: FX.USD }, passport: PASSPORT, visas: { read: VISAS.read, ...Object.fromEntries(used.map(c => [c, VISAS.countries[c]])) }, regions, towns,
  notes: 'Design mock. Surf is modelled from wave and wind history; hiking is weather only; city is a stand-in index; rents are for furnished lets, scaled per household, and estimated from the country’s rent level where listings haven’t been read.' };
// what only a town's close-up needs (map dots, wind, shops, trails) goes in a file per town, so the page can open on a small data.json
const CLOSE = ['poi', 'wind', 'groc', 'outdoors'], dir = join(root, 'seasons', 'towns');
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
for (const t of towns) { writeFileSync(join(dir, t.id + '.json'), JSON.stringify(Object.fromEntries(CLOSE.map(k => [k, t[k]])))); for (const k of CLOSE) delete t[k] }
writeFileSync(join(root, 'seasons', 'data.json'), JSON.stringify(out));
console.log(`seasons-build: ${towns.length} towns in ${used.length} countries, ${towns.filter(t => t.cost.est).length} with estimated rents (A$${Math.round(fit?.a)} × rent index^${fit?.b.toFixed(2)}) → seasons/data.json (A$1 = US$${FX.USD})`);
