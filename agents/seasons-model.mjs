#!/usr/bin/env node
// Climate and the surf model for every Seasons town, from Open-Meteo history. No dependencies.
//
//   node agents/seasons-model.mjs fetch     → download what's missing into agents/out/move-cache/ (shared with the move planner).
//                                            Stops cleanly at Open-Meteo's daily limit: run it again the next day.
//   node agents/seasons-model.mjs compute   → agents/out/seasons-model.json (then run agents/seasons-build.mjs)
//   node agents/seasons-model.mjs all       → fetch, then compute with whatever is cached
//
// The model is the move planner's (agents/move-data.mjs) with its default surf rules; the towns and their breaks come from
// the public catalogue, seasons/catalogue/towns.json. Towns without breaks get climate only.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeTown, fetchAll, withIds, DEFAULT_RULES } from './move-data.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CAT = JSON.parse(readFileSync(join(here, '..', 'seasons', 'catalogue', 'towns.json'), 'utf8'));
const pick = (o, ks) => o ? Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]])) : null;
let towns = CAT.towns;
if (process.env.ONLY) towns = towns.filter(t => t.town.toLowerCase().includes(process.env.ONLY.toLowerCase()));   // ONLY=<part of a town name>
const places = towns.map(t => withIds({ country: t.country, town: t.town, lat: t.lat, lon: t.lon, spots: t.spots || [] }));

const cmd = process.argv[2];
if (!['fetch', 'compute', 'all'].includes(cmd)) { console.error('usage: node agents/seasons-model.mjs fetch | compute | all'); process.exit(1); }
console.log(`${places.length} towns, ${places.reduce((a, p) => a + p.spots.length, 0)} surf breaks`);
const unrated = places.flatMap(p => p.spots.filter(s => !s.difficulty).map(s => `${p.town}: ${s.name}`));
if (unrated.length && cmd !== 'fetch') { console.error(`rate these breaks in seasons/catalogue/surf-difficulty.json first: ${unrated.join(', ')}`); process.exit(1); }
if (cmd !== 'compute') await fetchAll(places);
if (cmd !== 'fetch') {
  const FILE = join(here, 'out', 'seasons-model.json');
  let prev = { towns: {} }; try { prev = JSON.parse(readFileSync(FILE, 'utf8')) } catch {}
  const out = { ...prev.towns }, missing = [];
  places.forEach((p, i) => {
    const c = computeTown(p, DEFAULT_RULES);
    if (!c) { missing.push(p.town); return; }
    const s = c.surf;
    out[towns[i].id] = {
      climate: pick(c.climate, ['tmax', 'sea', 'sun', 'rain', 'rain_days', 'years', 'sea_years', 'model']),
      wind: c.climate.wind ? pick(c.climate.wind, ['bands', 'rose']) : null,
      surf: s.beginner || s.intermediate ? { years: s.years, rules: s.rules, beginner: s.beginner || Array(12).fill(0), intermediate: s.intermediate || Array(12).fill(0),
        spots: Object.fromEntries(Object.entries(s.spots).map(([k, v]) => [k, pick(v, ['size', 'wind'])])) } : null,
      difficulty: Object.fromEntries(p.spots.map(x => [x.id, { d: x.difficulty, levels: x.levels }])),
    };
  });
  writeFileSync(FILE, JSON.stringify({ built: new Date().toISOString(), towns: out }));
  console.log(`seasons-model: ${places.length - missing.length} towns computed → agents/out/seasons-model.json` + (missing.length ? `; not fetched yet: ${missing.join(', ')}` : ''));
}
