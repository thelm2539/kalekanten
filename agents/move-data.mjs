#!/usr/bin/env node
// Climate and surf numbers for the move planner (move.html). No dependencies.
//
//   node agents/move-data.mjs fetch     → download 2022–2025 hourly waves (per surf spot) and wind/sun/rain (per town)
//                                         from Open-Meteo into agents/out/move-cache/. Skips what is already there,
//                                         waits out rate limits, and stops cleanly at the daily limit: run it again tomorrow.
//   node agents/move-data.mjs compute   → monthly climate + "good surf days" per spot and town → agents/out/move-data.json
//   node agents/move-data.mjs push      → send towns, spots and computed numbers to Supabase (needs move-schema.sql run
//                                         and agents/.env with KK_AGENT_TOKEN, the same token as the job agents)
//   node agents/move-data.mjs all       → fetch, compute, push
//
// Towns come from Supabase (move_agent_get) when it is set up, plus agents/private/move-seed.json.
// Surf rules come from your move profile (prefs.rules) when set, otherwise the defaults below.
//
// How a "good day" is counted (the Lazy Surfer idea, applied to history instead of a forecast):
//   for every daylight hour at a spot, the offshore swell height (without local wind waves) is scaled by how squarely the swell hits the beach
//   (spot.facing; swell more than 90° off the beach's facing doesn't reach it) and how sheltered it is (spot.exposure); the hour is good for a level when that height, the wave
//   period and the wind (strength, and direction relative to the beach) are inside the level's rules. A day is good
//   when it has at least min_hours good hours in a row. Heights are model heights, not face heights: logged sessions
//   (phase 4) will tune the ranges.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, 'out'), CACHE = join(OUT, 'move-cache');
const SEED = join(here, 'private', 'move-seed.json');
const START = '2022-01-01', END = '2025-12-31';            // detailed wave history starts in 2022
const SEA_FROM = '2023';                                   // sea temperature starts in 2023
const die = m => { console.error('move-data: ' + m); process.exit(1); };
const log = m => console.log(m);
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const DEFAULT_RULES = {
  beginner:     { h_min: 0.4, h_max: 1.2, t_min: 7, wind_light: 12, wind_cross: 15, wind_offshore: 30, min_hours: 3 },
  intermediate: { h_min: 0.8, h_max: 2.0, t_min: 8, wind_light: 12, wind_cross: 18, wind_offshore: 40, min_hours: 3 },
};
const LEVELS = ['beginner', 'intermediate'];
const WIND_BANDS = [12, 25];                                // km/h: light below 12, moderate 12–25, strong 25+

/* ---------- Supabase (optional) ---------- */
function supa() {
  try {
    const cfg = readFileSync(join(here, '..', 'config.js'), 'utf8');
    const pick = n => (cfg.match(new RegExp(`window\\.${n}\\s*=\\s*['"]([^'"]+)['"]`)) || [])[1];
    const env = readFileSync(join(here, '.env'), 'utf8');
    const token = (env.match(/^\s*KK_AGENT_TOKEN\s*=\s*(\S+)/m) || [])[1];
    const url = pick('SUPABASE_URL'), key = pick('SUPABASE_KEY');
    return url && key && token ? { url, key, token } : null;
  } catch { return null; }
}
async function rpc(fn, body) {
  const s = supa();
  if (!s) throw new Error('no Supabase settings (config.js) or no KK_AGENT_TOKEN in agents/.env');
  const r = await fetch(`${s.url}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: s.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: s.token, ...body }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${fn} failed (${r.status}): ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/* ---------- towns ---------- */
const slug = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const key = p => `${p.country}-${slug(p.town)}`;
// How hard each break is (seasons/catalogue/surf-difficulty.json, shared with Seasons) decides who it counts for, whatever the
// break's own `levels` say: advanced and expert breaks count for nobody, and intermediate or intermediate+ never for beginners.
const COUNTS_FOR = { 'beginner': ['beginner'], 'beginner–intermediate': ['beginner', 'intermediate'], 'intermediate': ['intermediate'],
                     'intermediate+': ['intermediate'], 'advanced': [], 'expert': [] };
const DIFFICULTY = (() => { try { return JSON.parse(readFileSync(join(here, '..', 'seasons', 'catalogue', 'surf-difficulty.json'), 'utf8')).breaks; } catch { return {}; } })();
export function withIds(p) {
  return { ...p, spots: (p.spots || []).map(s => {
    const id = s.id || slug(s.name), d = DIFFICULTY[`${key(p)}/${id}`];
    if (d && !COUNTS_FOR[d.difficulty]) die(`${p.town}, ${s.name}: unknown difficulty "${d.difficulty}"`);
    return { ...s, id, exposure: s.exposure ?? 1, checked: s.checked ?? false,
      ...(d ? { difficulty: d.difficulty, evidence: d.evidence, difficulty_why: d.why, levels: COUNTS_FOR[d.difficulty] } : { difficulty: null }) };
  }) };
}
// research facts (rent, groceries, …): per key, keep whichever copy is dated later, seed or Supabase
// research: per top-level key, the newer of the seed's and Supabase's; `at` (a full timestamp) beats a bare date of the same day
const stamp = x => x?.at || x?.date || '';
function newerResearch(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) if (!out[k] || stamp(v) >= stamp(out[k])) out[k] = v;
  return out;
}
// spots: Supabase's list, except where the seed has the same spot checked more recently (checked_at)
function newerSpots(seed = [], remote = []) {
  if (!remote?.length) return seed;
  const byId = new Map(seed.map(x => [x.id || slug(x.name), x]));
  const have = new Set(remote.map(r => r.id || slug(r.name)));
  return remote.map(r => { const s = byId.get(r.id || slug(r.name)); return s && (s.checked_at || '') > (r.checked_at || '') ? { ...r, ...s } : r; })
    .concat(seed.filter(s => s.checked_at && !have.has(s.id || slug(s.name))));   // checked breaks added to the seed since
}
async function loadPlaces() {
  let seed = [];
  if (existsSync(SEED)) seed = JSON.parse(readFileSync(SEED, 'utf8')).places;
  let remote = null, prefs = {};
  try { const r = await rpc('move_agent_get', {}); remote = r.places; prefs = r.prefs || {}; }
  catch (e) { log(`(Supabase not used: ${e.message.split('\n')[0]})`); }
  const byKey = new Map(seed.map(p => [key(p), withIds(p)]));
  for (const p of remote || []) {             // towns in Supabase win; seed only fills gaps
    const k = key(p), s = byKey.get(k);
    byKey.set(k, withIds({ ...s, ...p, spots: newerSpots(s?.spots, p.spots), research: newerResearch(s?.research, p.research) }));
  }
  if (!byKey.size) die('no towns: neither Supabase nor agents/private/move-seed.json has any');
  const rules = { beginner: { ...DEFAULT_RULES.beginner, ...prefs.rules?.beginner },
                  intermediate: { ...DEFAULT_RULES.intermediate, ...prefs.rules?.intermediate } };
  return { places: [...byKey.values()], rules, remote: !!remote };
}

/* ---------- Open-Meteo, politely ---------- */
async function om(url) {
  for (let attempt = 1; ; attempt++) {
    let r, body;
    try { r = await fetch(url); body = await r.text(); }
    catch (e) { if (attempt > 4) throw e; await sleep(5000 * attempt); continue; }
    if (r.ok) return JSON.parse(body);
    const reason = (() => { try { return JSON.parse(body).reason || body; } catch { return body; } })();
    if (r.status === 429 || /limit exceeded/i.test(reason)) {
      if (/daily/i.test(reason)) { const e = new Error('daily'); e.daily = true; throw e; }
      const wait = /hourly/i.test(reason) ? (61 - new Date().getMinutes()) * 60e3 : 65e3;
      log(`  rate limit (${reason.slice(0, 60)}); waiting ${Math.round(wait / 60e3)} min`);
      await sleep(wait); continue;
    }
    if (attempt > 3) throw new Error(`${r.status}: ${reason.slice(0, 200)}`);
    await sleep(3000 * attempt);
  }
}
const cacheFile = name => join(CACHE, name + '.json.gz');
const readCache = name => existsSync(cacheFile(name)) ? JSON.parse(gunzipSync(readFileSync(cacheFile(name)))) : null;
const writeCache = (name, obj) => writeFileSync(cacheFile(name), gzipSync(JSON.stringify(obj)));

const MARINE = ['wave_height', 'wave_direction', 'wave_period', 'sea_surface_temperature'];
async function fetchSpot(p, s) {
  // the wave model needs a sea cell: if the spot's own point comes back empty, step out to sea along the beach's facing
  for (const d of [0, 0.05, 0.1, 0.2]) {
    const lat = s.lat + d * Math.cos(s.facing * Math.PI / 180);
    const lon = s.lon + d * Math.sin(s.facing * Math.PI / 180) / Math.cos(s.lat * Math.PI / 180);
    const j = await om(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&hourly=${MARINE.join(',')}&start_date=${START}&end_date=${END}&timezone=auto`);
    const h = j.hourly.wave_height, filled = h.filter(v => v != null).length / h.length;
    if (filled > 0.5) return { asked: [lat, lon], grid: [j.latitude, j.longitude], step_deg: d, hourly: j.hourly };
    log(`  ${s.name}: no waves at ${lat.toFixed(3)},${lon.toFixed(3)} (${Math.round(filled * 100)}%), stepping out to sea`);
  }
  throw new Error(`no wave data near ${s.name}`);
}
// swell without the local wind waves, at the same sea point as the spot's waves. Where a strong offshore wind blows (Nicaragua,
// January to April) its own small waves run out to sea and pull the combined direction round, hiding a perfectly good swell.
// The model's swell height is its largest swell only, so all swell together = √(whole sea² − wind waves²); the direction is the largest one's.
const SWELL = ['swell_wave_height', 'swell_wave_direction', 'swell_wave_period'], WINDSEA = ['wind_wave_height'];
async function fetchSwell(p, s, vars = SWELL) {
  const M = readCache(`spot-${key(p)}-${s.id}`);
  if (!M) throw new Error('its waves are not cached yet');
  const [lat, lon] = M.asked;
  const j = await om(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&hourly=${vars.join(',')}&start_date=${START}&end_date=${END}&timezone=auto`);
  if (!j.hourly[vars[0]].some(v => v != null)) throw new Error(`no swell data near ${s.name}`);
  return { asked: M.asked, grid: [j.latitude, j.longitude], hourly: j.hourly };
}
async function fetchTown(p) {
  const j = await om(`https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}` +
    `&hourly=wind_speed_10m,wind_direction_10m,temperature_2m&daily=sunshine_duration,precipitation_sum,sunrise,sunset` +
    `&start_date=${START}&end_date=${END}&timezone=auto&models=ecmwf_ifs`);
  return { grid: [j.latitude, j.longitude], timezone: j.timezone, hourly: j.hourly, daily: j.daily };
}

export async function fetchAll(places) {
  mkdirSync(CACHE, { recursive: true });
  let got = 0, have = 0;
  for (const p of places) {
    const jobs = [[`town-${key(p)}`, () => fetchTown(p), p.town + ' (wind, sun, rain)']]
      .concat(p.spots.map(s => [`spot-${key(p)}-${s.id}`, () => fetchSpot(p, s), `${p.town} · ${s.name} (waves)`]))
      .concat(p.spots.map(s => [`swell-${key(p)}-${s.id}`, () => fetchSwell(p, s), `${p.town} · ${s.name} (swell)`]))
      .concat(p.spots.map(s => [`windsea-${key(p)}-${s.id}`, () => fetchSwell(p, s, WINDSEA), `${p.town} · ${s.name} (wind waves)`]));
    for (const [name, run, label] of jobs) {
      if (existsSync(cacheFile(name))) { have++; continue; }
      try { log(`fetching ${label}`); writeCache(name, await run()); got++; await sleep(1500); }
      catch (e) {
        if (e.daily) { log(`\nOpen-Meteo's daily limit is reached. ${got} downloaded now, ${have} were already cached. Run fetch again tomorrow: it carries on where it stopped.`); return false; }
        log(`  failed: ${e.message}`);
      }
    }
  }
  log(`fetch done: ${got} downloaded, ${have} already cached`);
  return true;
}

/* ---------- compute ---------- */
const angdiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const r1 = v => v == null ? null : Math.round(v * 10) / 10;
const month = t => +t.slice(5, 7) - 1;              // 'YYYY-MM-…' → 0–11
const ym = t => t.slice(0, 7);

// share of the offshore wave height that reaches a beach facing `facing`, for waves coming from `dir`
function reach(dir, facing, exposure, window = 90) {
  const a = angdiff(dir, facing);
  return a >= window ? 0 : exposure * Math.sqrt(Math.cos(a / window * Math.PI / 2));
}
// wind from the sea (onshore) is when the wind comes from the direction the beach faces
function windOK(speed, from, facing, r) {
  const rel = angdiff(from, facing);                // 0 = straight onshore, 180 = straight offshore
  return speed <= r.wind_light || (rel >= 135 && speed <= r.wind_offshore) || (rel >= 90 && speed <= r.wind_cross);
}

export function computeTown(p, rules) {
  const W = readCache(`town-${key(p)}`);
  if (!W) return null;
  // daylight: whole hours between sunrise and sunset, local time
  const light = new Map(W.daily.time.map((d, i) => [d, [+W.daily.sunrise[i].slice(11, 13) + 1, +W.daily.sunset[i].slice(11, 13) - 1]]));
  const wind = new Map(W.hourly.time.map((t, i) => [t, [W.hourly.wind_speed_10m[i], W.hourly.wind_direction_10m[i]]]));

  // climate, by month: mean over every month-year that has data
  const byMY = new Map();
  const add = (t, k, v) => { if (v == null) return; const m = ym(t); if (!byMY.has(m)) byMY.set(m, {}); (byMY.get(m)[k] ||= []).push(v); };
  W.daily.time.forEach((d, i) => { add(d, 'sun', W.daily.sunshine_duration[i] / 3600); add(d, 'rain', W.daily.precipitation_sum[i]); });
  const tmaxDay = new Map();
  W.hourly.time.forEach((t, i) => { const v = W.hourly.temperature_2m[i]; if (v == null) return; const d = t.slice(0, 10); tmaxDay.set(d, Math.max(tmaxDay.get(d) ?? -99, v)); });
  for (const [d, v] of tmaxDay) add(d, 'tmax', v);
  const monthly = f => [...Array(12)].map((_, m) => r1(mean([...byMY].filter(([k]) => month(k + '-') === m).map(([, o]) => f(o)).filter(v => v != null))));
  const climate = {
    sun: monthly(o => mean(o.sun || [])),
    tmax: monthly(o => mean(o.tmax || [])),
    rain: monthly(o => o.rain ? o.rain.reduce((a, b) => a + b, 0) : null).map(v => v == null ? null : Math.round(v)),
    rain_days: monthly(o => o.rain ? o.rain.filter(v => v >= 1).length : null),
    years: `${START.slice(0, 4)}–${END.slice(0, 4)}`, sea_years: `${SEA_FROM}–${END.slice(0, 4)}`,
    model: 'Open-Meteo: ECMWF IFS 9 km (wind, sun, rain), marine wave model (waves, sea temperature)',
    grid: W.grid,
  };

  // wind, daylight hours by month: where it comes from (16 points) and how strong (WIND_BANDS km/h)
  const rose = [...Array(12)].map(() => [...Array(16)].map(() => [0, 0, 0])), roseN = Array(12).fill(0);
  W.hourly.time.forEach((t, i) => {
    const sp = W.hourly.wind_speed_10m[i], dir = W.hourly.wind_direction_10m[i];
    if (sp == null || dir == null) return;
    const [lo, hi] = light.get(t.slice(0, 10)) || [8, 17], hr = +t.slice(11, 13);
    if (hr < lo || hr > hi) return;
    const m = month(t), k = Math.round(dir / 22.5) % 16, b = sp < WIND_BANDS[0] ? 0 : sp < WIND_BANDS[1] ? 1 : 2;
    rose[m][k][b]++; roseN[m]++;
  });
  climate.wind = { bands: WIND_BANDS, hours: 'daylight', rose: rose.map((r, m) => roseN[m] ? r.map(x => x.map(v => r1(v / roseN[m] * 100))) : null) };
  climate.tz = W.timezone;

  // surf, per spot and level, then the town = any of its spots good that day
  const spots = {}, townDays = { beginner: new Set(), intermediate: new Set() }, seaByMonth = [...Array(12)].map(() => []);
  const monthsWithData = new Set();
  for (const s of p.spots) {
    const M = readCache(`spot-${key(p)}-${s.id}`);
    if (!M) continue;
    const H = M.hourly, S = readCache(`swell-${key(p)}-${s.id}`)?.hourly;
    const Q = readCache(`windsea-${key(p)}-${s.id}`)?.hourly, sea = new Map(H.time.map((t, i) => [t, H.wave_height[i]]));
    const allSwell = (t, i) => sea.get(t) == null || Q?.wind_wave_height[i] == null ? null : Math.sqrt(Math.max(0, sea.get(t) ** 2 - Q.wind_wave_height[i] ** 2));
    const swell = S && Q && new Map(S.time.map((t, i) => [t, [allSwell(t, i), S.swell_wave_direction[i], S.swell_wave_period[i]]]));
    const out = { grid: M.grid, step_deg: M.step_deg, size: [], onshore: [], swell_only: !!(S && Q) };
    const run = { beginner: 0, intermediate: 0 }, good = { beginner: new Set(), intermediate: new Set() };
    const sizes = [...Array(12)].map(() => []), onshore = [...Array(12)].map(() => [0, 0]);
    let day = '';
    H.time.forEach((t, i) => {
      const d = t.slice(0, 10), hr = +t.slice(11, 13), m = month(t);
      if (d !== day) { day = d; run.beginner = run.intermediate = 0; }
      const sst = H.sea_surface_temperature[i];
      if (sst != null && t >= SEA_FROM) seaByMonth[m].push(sst);
      const [lo, hi] = light.get(d) || [8, 17];
      if (hr < lo || hr > hi) return;
      // height and direction from the swell alone (the combined sea where the swell isn't cached yet). Period: the longer of the two,
      // because local chop shortens the combined one and the model's swell period reads lower for the same sea
      const sw = swell?.get(t), alone = sw && sw[0] != null && sw[1] != null;
      const h = alone ? sw[0] : H.wave_height[i], dir = alone ? sw[1] : H.wave_direction[i], w = wind.get(t);
      const per = alone && sw[2] != null ? Math.max(sw[2], H.wave_period[i] ?? 0) : H.wave_period[i];
      if (h == null || dir == null || per == null || !w || w[0] == null) return;
      monthsWithData.add(ym(t));
      const eff = h * reach(dir, s.facing, s.exposure ?? 1, s.window || 90);
      sizes[m].push(eff);
      onshore[m][1]++; if (angdiff(w[1], s.facing) < 45 && w[0] > 15) onshore[m][0]++;
      for (const L of LEVELS) {
        if (!(s.levels || []).includes(L)) continue;
        const r = rules[L];
        const ok = eff >= r.h_min && eff <= r.h_max && per >= r.t_min && windOK(w[0], w[1], s.facing, r);
        run[L] = ok ? run[L] + 1 : 0;
        if (run[L] >= r.min_hours) good[L].add(d);
      }
    });
    out.wind = cleanWind(W, light, s, rules);
    out.size = sizes.map(a => r1(median(a)));
    out.onshore = onshore.map(([a, b]) => b ? Math.round(a / b * 100) : null);   // % of daylight hours with onshore wind > 15 km/h
    for (const L of LEVELS) {
      if (!(s.levels || []).includes(L)) continue;
      out[L] = perMonth(good[L], monthsWithData);
      for (const d of good[L]) townDays[L].add(d);
    }
    out.anyone = !(s.levels || []).length ? null : perMonth(new Set([...good.beginner, ...good.intermediate]), monthsWithData);
    spots[s.id] = out;
  }
  const surf = { spots, years: climate.years, rules };
  for (const L of LEVELS) surf[L] = Object.keys(spots).length ? perMonth(townDays[L], monthsWithData) : null;   // no break for a level: 0 days
  // "someone can surf": days good for at least one level at any spot. Days good for both = beginner + intermediate − anyone.
  surf.anyone = Object.keys(spots).length ? perMonth(new Set([...townDays.beginner, ...townDays.intermediate]), monthsWithData) : null;
  climate.sea = seaByMonth.map(a => r1(mean(a)));
  return { climate, surf };
}
// % of daylight hours with clean wind (light, or offshore/cross inside the level's limits), mornings (to noon) and afternoons
function cleanWind(W, light, s, rules) {
  const out = {};
  for (const L of LEVELS) {
    const c = { am: [...Array(12)].map(() => [0, 0]), pm: [...Array(12)].map(() => [0, 0]) };
    W.hourly.time.forEach((t, i) => {
      const sp = W.hourly.wind_speed_10m[i], dir = W.hourly.wind_direction_10m[i];
      if (sp == null || dir == null) return;
      const [lo, hi] = light.get(t.slice(0, 10)) || [8, 17], hr = +t.slice(11, 13);
      if (hr < lo || hr > hi) return;
      const x = c[hr < 12 ? 'am' : 'pm'][month(t)];
      x[1]++; if (windOK(sp, dir, s.facing, rules[L])) x[0]++;
    });
    out[L] = { am: c.am.map(([a, b]) => b ? Math.round(a / b * 100) : null), pm: c.pm.map(([a, b]) => b ? Math.round(a / b * 100) : null) };
  }
  return out;
}
// average good days per calendar month, over the month-years that had data
function perMonth(days, monthsWithData) {
  return [...Array(12)].map((_, m) => {
    const yms = [...monthsWithData].filter(k => month(k + '-') === m);
    if (!yms.length) return null;
    return r1([...days].filter(d => month(d) === m).length / yms.length);
  });
}

async function computeAll(places, rules) {
  const out = [];
  for (const p of places) {
    const c = computeTown(p, rules);
    if (!c) { log(`skip ${p.town}: nothing cached yet`); continue; }
    out.push({ country: p.country, town: p.town, region: p.region, lat: p.lat, lon: p.lon, spots: p.spots, research: p.research || {}, ...c });
    const yr = L => c.surf[L] ? Math.round(c.surf[L].reduce((a, b) => a + (b || 0), 0)) : '–';
    const sea = c.climate.sea.filter(v => v != null);
    log(`${p.town.padEnd(28)} someone ${String(yr('anyone')).padStart(3)} d/yr · beginner ${String(yr('beginner')).padStart(3)} d/yr · intermediate ${String(yr('intermediate')).padStart(3)} d/yr · sea ${sea.length ? Math.min(...sea) + '–' + Math.max(...sea) + ' °C' : '–'}`);
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'move-data.json'), JSON.stringify({ computed_at: new Date().toISOString(), places: out }, null, 1));
  log(`\nwrote agents/out/move-data.json (${out.length} towns)`);
  return out;
}

async function pushAll(computed) {
  for (let i = 0; i < computed.length; i += 15) {
    const n = await rpc('move_agent_put', { p_places: computed.slice(i, i + 15) });
    log(`pushed ${i + n} of ${computed.length}`);
  }
}

/* ---------- main: only when run directly (agents/seasons-model.mjs imports the model above) ---------- */
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const cmd = process.argv[2];
  if (!['fetch', 'compute', 'push', 'all'].includes(cmd)) die('usage: node agents/move-data.mjs fetch | compute | push | all');
  let { places, rules } = await loadPlaces();
  if (process.env.ONLY) places = places.filter(p => p.town.toLowerCase().includes(process.env.ONLY.toLowerCase()));   // ONLY=<part of a town name> node …
  log(`${places.length} towns, ${places.reduce((a, p) => a + p.spots.length, 0)} surf spots`);
  const unrated = places.flatMap(p => p.spots.filter(s => !s.difficulty).map(s => `${p.town}: ${s.name}`));
  if (unrated.length) (cmd === 'fetch' ? log : die)(`rate these breaks in seasons/catalogue/surf-difficulty.json first: ${unrated.join(', ')}`);
  if (cmd === 'fetch' || cmd === 'all') { const done = await fetchAll(places); if (!done && cmd === 'all') log('computing with what is cached so far'); }
  if (cmd === 'compute' || cmd === 'push' || cmd === 'all') {
    const computed = await computeAll(places, rules);
    if (cmd !== 'compute') {
      try { await pushAll(computed); }
      catch (e) { log(`\nnot pushed: ${e.message}\nRun move-schema.sql in Supabase first, then: node agents/move-data.mjs push`); }
    }
  }
}
