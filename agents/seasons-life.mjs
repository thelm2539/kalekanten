#!/usr/bin/env node
// What daily life looks like around each Seasons town, from OpenStreetMap (Overpass). No dependencies.
//
//   node agents/seasons-life.mjs   → agents/out/seasons-life.json   (then run agents/seasons-build.mjs)
//
// The towns come from the public catalogue, seasons/catalogue/towns.json.
//
// Per town, within 4 km: places to eat (with their street), supermarkets and markets (with names), small food shops, pharmacies,
// holiday lets (apartments, guest houses, cabins, hostels, hotels) and the names of neighbourhoods. Within 25–30 km: trailheads,
// named peaks, nature reserves, parks and hiking routes. And the town's airport, found by its IATA code.
// Each town is cached as soon as it arrives, so a rerun only asks for the ones still missing; delete a town's key to refresh it.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const CAT = JSON.parse(readFileSync(join(here, '..', 'seasons', 'catalogue', 'towns.json'), 'utf8'));
const FILE = join(here, 'out', 'seasons-life.json');
let cache = {}; try { cache = JSON.parse(readFileSync(FILE, 'utf8')) } catch {}
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const EAT = /^(cafe|restaurant|fast_food|bar|pub|ice_cream|food_court)$/;
const r5 = v => Math.round(v * 1e5) / 1e5;

function query(lat, lon, iata) {
  const a = r => `(around:${r},${lat},${lon})`;
  return `[out:json][timeout:90];(
    nwr["amenity"~"^(cafe|restaurant|fast_food|bar|pub|ice_cream|food_court|marketplace|pharmacy)$"]${a(4000)};
    nwr["shop"~"^(supermarket|convenience|greengrocer|butcher|bakery|deli|chemist|seafood)$"]${a(4000)};
    nwr["tourism"~"^(apartment|guest_house|chalet|hostel|hotel|motel)$"]${a(4000)};
    node["place"~"^(suburb|neighbourhood|quarter|village|hamlet|locality)$"]["name"]${a(5000)};
    node["highway"="trailhead"]${a(25000)};
    node["natural"~"^(peak|volcano)$"]["name"]${a(25000)};
    nwr["leisure"="nature_reserve"]["name"]${a(25000)};
    nwr["boundary"~"^(national_park|protected_area)$"]["name"]${a(30000)};
    relation["route"="hiking"]["name"]${a(20000)};
    ${iata ? `nwr["aeroway"="aerodrome"]["iata"="${iata}"]${a(450000)};` : ''}
  );out center tags qt;`;
}
const nm = tg => tg['name:en'] || tg['name:latin'] || tg.name || '';
function shape(els) {
  const o = { e: [], g: [], s: [], p: [], a: [], n: [], h: [], air: null };
  for (const el of els) {
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon, tg = el.tags || {};
    if (lat == null) continue;
    const x = r5(lon), y = r5(lat);
    if (tg.aeroway === 'aerodrome') o.air = [x, y, nm(tg)];
    else if (EAT.test(tg.amenity || '')) o.e.push([x, y, tg['addr:street'] || '']);
    else if (tg.shop === 'supermarket' || tg.amenity === 'marketplace') o.g.push([x, y, nm(tg), tg.shop === 'supermarket' ? 'super' : 'market']);
    else if (tg.amenity === 'pharmacy' || tg.shop === 'chemist') o.p.push([x, y]);
    else if (tg.shop) o.s.push([x, y]);
    else if (tg.tourism) o.a.push([x, y, tg.tourism]);
    else if (tg.place) o.n.push([x, y, nm(tg), tg.place]);
    else if (tg.highway === 'trailhead') o.h.push([x, y, nm(tg), 'trailhead']);
    else if (tg.natural) o.h.push([x, y, nm(tg), 'peak', tg.ele ? Math.round(parseFloat(tg.ele)) || null : null]);
    else if (tg.route === 'hiking') o.h.push([x, y, nm(tg), 'route']);
    else if (tg.leisure || tg.boundary) o.h.push([x, y, nm(tg), tg.boundary === 'national_park' ? 'park' : 'reserve']);
  }
  return o;
}
async function fetchTown(q, i) {
  const res = await fetch(OVERPASS[i % OVERPASS.length], { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'seasons-design-mock' }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  if (j.remark && /timed out|runtime error/i.test(j.remark)) throw new Error(j.remark.slice(0, 80));
  return shape(j.elements || []);
}

let n = 0, todo = 0;
for (const p of CAT.towns) {
  const id = p.id;
  if (cache[id]) continue;
  todo++;
  const iata = (p.life?.airports || [])[0]?.iata;
  const q = query(p.lat, p.lon, iata);
  for (let i = 0; i < 4 && !cache[id]; i++) {
    try {
      const o = await fetchTown(q, i);
      cache[id] = o; writeFileSync(FILE, JSON.stringify(cache)); n++;
      console.log(`${p.town}: ${o.e.length} eat, ${o.g.length} groceries, ${o.a.length} lets, ${o.n.length} names, ${o.h.length} outdoors, airport ${o.air ? 'found' : 'missing'}`);
    } catch (e) { console.warn(`${p.town} (try ${i + 1}): ${e.message}`); await new Promise(r => setTimeout(r, 5000 * (i + 1))) }
  }
  await new Promise(r => setTimeout(r, 1500));
}
console.log(`seasons-life: ${n} of ${todo} towns fetched → agents/out/seasons-life.json`);
