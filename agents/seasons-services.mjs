#!/usr/bin/env node
// Everyday services for Seasons towns that don't have them yet: the nearest hospital and international school, how many schools
// are within 10 km, the population, and drive times to the airport, hospital and school. No dependencies.
//
//   node agents/seasons-life.mjs       first: it finds each town's airport and counts what's within 3 km
//   node agents/seasons-services.mjs   → fills in life.* in seasons/catalogue/towns.json (then run agents/seasons-build.mjs)
//
// Sources: OpenStreetMap through Overpass (hospitals within 30 km, international schools within 40 km, schools within 10 km), the OSRM demo router (drive times, at most one request a second),
// Wikidata (population). A town is skipped once its life.services_at is set; delete that to redo it.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const FILE = join(here, '..', 'seasons', 'catalogue', 'towns.json');
const CAT = JSON.parse(readFileSync(FILE, 'utf8'));
let LIFE = {}; try { LIFE = JSON.parse(readFileSync(join(here, 'out', 'seasons-life.json'), 'utf8')) } catch {}
const UA = { 'User-Agent': 'seasons-catalogue/1.0' };
// the main server, which answers these small queries in seconds; a mirror when it's busy
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const INTL = 'International|American|British|Bilingual|Bilingüe|Bilíngue|Internacional|Internationale|Deutsche Schule|Lycée Français|Anglo|English School';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dist = (a, b) => { const R = 6371000, la = a[1] * Math.PI / 180, lb = b[1] * Math.PI / 180, dl = (b[0] - a[0]) * Math.PI / 180, dp = lb - la;
  return 2 * R * Math.asin(Math.sqrt(Math.sin(dp / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2)) };
const nm = tg => tg['name:en'] || tg.name || '';

async function overpass(q) {
  for (let k = 0; k < 5; k++) {
    try {
      const r = await fetch(OVERPASS[k % 3], { method: 'POST', body: new URLSearchParams({ data: q }), headers: UA, signal: AbortSignal.timeout(120000) });
      if (r.status === 429) { console.warn('  overpass: too many requests, pausing'); await sleep(30000); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.remark && /timed out|runtime error/i.test(j.remark)) throw new Error(j.remark.slice(0, 60));
      return j.elements || [];
    } catch (e) { console.warn(`  overpass (try ${k + 1}): ${e.message}`); await sleep(8000 * (k + 1)) }
  }
  return null;
}
let lastRoute = 0;
async function drive(from, to) {                           // [lon, lat] → { min, km } by road, or null
  await sleep(Math.max(0, 1100 - (Date.now() - lastRoute))); lastRoute = Date.now();
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?overview=false`, { headers: UA, signal: AbortSignal.timeout(30000) });
    const j = await r.json(), rt = j.routes?.[0];
    return rt ? { min: Math.round(rt.duration / 60), km: Math.round(rt.distance / 100) / 10 } : null;
  } catch { return null }
}
async function population(q) {
  if (!q) return null;
  try {
    const r = await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${q}.json`, { headers: UA }); const j = await r.json();
    const cl = (j.entities?.[q]?.claims?.P1082 || []).filter(c => c.mainsnak?.datavalue);
    const best = cl.sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred') || String(b.qualifiers?.P585?.[0]?.datavalue?.value?.time || '').localeCompare(String(a.qualifiers?.P585?.[0]?.datavalue?.value?.time || '')))[0];
    if (!best) return null;
    return { value: Math.round(+best.mainsnak.datavalue.value.amount), year: String(best.qualifiers?.P585?.[0]?.datavalue?.value?.time || '').slice(1, 5) || null, from: 'Wikidata ' + q };
  } catch { return null }
}

let n = 0;
for (const t of CAT.towns) {
  const life = t.life ||= {};
  if (life.services_at || life.hospital !== undefined && life.airports?.[0]?.drive_min != null) continue;   // researched already
  const c = [t.lon, t.lat], L = LIFE[t.id];
  if (!L) { console.warn(`${t.town}: no OpenStreetMap layer yet (run agents/seasons-life.mjs)`); continue; }
  // three small queries rather than one big one: the public servers turn big ones away when they're busy
  const at = `${t.lat},${t.lon}`, els = [];
  let ok = true;
  for (const q of [`nwr["amenity"="hospital"]["name"](around:30000,${at});out center tags qt;`,
                   `nwr["amenity"="school"]["name"~"${INTL}",i](around:40000,${at});out center tags qt;`,
                   `nwr["amenity"="school"](around:10000,${at});out count;`]) {
    const e = await overpass(`[out:json][timeout:50];${q}`);
    if (!e) { ok = false; break; }
    els.push(...e); await sleep(1200);
  }
  if (!ok) { console.warn(`${t.town}: Overpass didn't answer; try again later`); continue; }
  const pts = (els || []).filter(e => e.type !== 'count').map(e => ({ p: [e.lon ?? e.center?.lon, e.lat ?? e.center?.lat], tg: e.tags || {} })).filter(e => e.p[0] != null);
  const near = list => list.map(e => ({ ...e, d: dist(c, e.p) })).sort((a, b) => a.d - b.d);
  const hosp = near(pts.filter(e => e.tg.amenity === 'hospital'))[0];
  const intl = near(pts.filter(e => e.tg.amenity === 'school' && new RegExp(INTL, 'i').test(e.tg.name || '')));
  const cnt = els.find(e => e.type === 'count');
  // counts within 3 km, from the OpenStreetMap layer
  const in3 = arr => (arr || []).filter(p => dist(c, p) < 3000).length;
  Object.assign(life, { food_drink: in3(L.e), supermarkets: (L.g || []).filter(g => g[3] === 'super' && dist(c, g) < 3000).length,
    markets: (L.g || []).filter(g => g[3] === 'market' && dist(c, g) < 3000).length, pharmacies: in3(L.p), schools_10km: cnt ? +cnt.tags.total : null });
  if (hosp) { const r = await drive(c, hosp.p); life.hospital = { name: nm(hosp.tg), km: r?.km ?? Math.round(hosp.d / 100) / 10, drive_min: r?.min ?? null } }
  else life.hospital = null;
  if (intl[0]) { const r = await drive(c, intl[0].p); life.intl_school = { name: nm(intl[0].tg), km: r?.km ?? Math.round(intl[0].d / 100) / 10, drive_min: r?.min ?? null, count_40km: intl.length } }
  else life.intl_school = null;
  const air = life.airports?.[0];
  if (air && L.air) { const r = await drive(c, [L.air[0], L.air[1]]); Object.assign(air, { name: air.name || L.air[2] || air.iata, drive_min: r?.min ?? null, road_km: r?.km ?? null }) }
  if (!life.population?.value) life.population = await population(life.wikidata) || life.population || null;
  life.services_at = new Date().toISOString();
  life.source = 'OpenStreetMap (Overpass): shops and places to eat within 3 km, schools within 10 km, hospitals within 30 km and international schools within 40 km; drive times from the OSRM demo router; population from Wikidata where the town is linked';
  writeFileSync(FILE, JSON.stringify(CAT, null, 1)); n++;
  console.log(`${t.town}: hospital ${life.hospital ? life.hospital.drive_min + ' min' : 'none'}, intl school ${life.intl_school ? life.intl_school.drive_min + ' min' : 'none'}, airport ${air?.drive_min ?? '–'} min, pop ${life.population?.value ?? '–'}`);
  await sleep(1500);
}
console.log(`seasons-services: ${n} towns filled in`);
