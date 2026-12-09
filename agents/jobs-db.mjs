#!/usr/bin/env node
// Tiny client the job agents use to talk to Supabase. No dependencies.
//
//   node agents/jobs-db.mjs profile            → prints {prefs, base_cv, facts, known:[{url,title,company,status}]}
//   node agents/jobs-db.mjs add <file.json>    → adds an array of job proposals, prints how many were new
//   node agents/jobs-db.mjs list <status,…>    → prints jobs in those stages (proposed, approved, preparing, ready)
//   node agents/jobs-db.mjs update <id> <file.json>
//                                              → applies a patch {apply_info?, questions?, status?, packet?, event?}
//
// Needs agents/.env containing one line:  KK_AGENT_TOKEN=kk_agent_…
// (make it in jobs.html → profile → agent access). The project URL and the public
// publishable key come from config.js, same as the website.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const die = m => { console.error('jobs-db: ' + m); process.exit(1); };

const cfg = readFileSync(join(here, '..', 'config.js'), 'utf8');
const pick = name => (cfg.match(new RegExp(`window\\.${name}\\s*=\\s*['"]([^'"]+)['"]`)) || [])[1];
const URL_ = pick('SUPABASE_URL'), KEY = pick('SUPABASE_KEY');
if (!URL_ || !KEY) die('could not read SUPABASE_URL / SUPABASE_KEY from config.js');

let env = '';
try { env = readFileSync(join(here, '.env'), 'utf8'); } catch { die('agents/.env is missing. Make a token in jobs.html → profile → agent access.'); }
const TOKEN = (env.match(/^\s*KK_AGENT_TOKEN\s*=\s*(\S+)/m) || [])[1];
if (!TOKEN) die('agents/.env has no KK_AGENT_TOKEN= line');

async function rpc(fn, body) {
  let r;
  try { r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: TOKEN, ...body }),
  }); } catch (e) { die(`${fn}: can't reach Supabase (${e.cause?.code || e.message}). Offline?`); }
  const text = await r.text();
  if (!r.ok) die(`${fn} failed (${r.status}): ${text}`);
  return text ? JSON.parse(text) : null;   // functions returning void come back as an empty 204
}

const [cmd, file] = process.argv.slice(2);
if (cmd === 'profile') {
  console.log(JSON.stringify(await rpc('agent_get_profile', {}), null, 2));
} else if (cmd === 'add') {
  if (!file) die('usage: add <file.json>');
  let jobs;
  try { jobs = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { die('could not read ' + file + ': ' + e.message); }
  if (!Array.isArray(jobs)) die(file + ' must contain a JSON array');
  const bad = jobs.filter(j => !/^https?:\/\//i.test(j.url || '') || !j.title || !j.company);
  if (bad.length) die(`${bad.length} job(s) missing url/title/company: ${bad.map(j => j.title || j.url).join(', ')}`);
  const added = await rpc('agent_add_jobs', { p_jobs: jobs });
  console.log(`added ${added} of ${jobs.length} (${jobs.length - added} already known)`);
} else if (cmd === 'list') {
  if (!file) die('usage: list proposed,approved,…');
  console.log(JSON.stringify(await rpc('agent_list_jobs', { p_status: file.split(',').map(s => s.trim()) }), null, 2));
} else if (cmd === 'update') {
  const [, id, pfile] = process.argv.slice(2);
  if (!id || !pfile) die('usage: update <job id> <patch.json>');
  let patch;
  try { patch = JSON.parse(readFileSync(pfile, 'utf8')); } catch (e) { die('could not read ' + pfile + ': ' + e.message); }
  console.log('status now: ' + await rpc('agent_update_job', { p_id: id, p_patch: patch }));
} else if (cmd === 'apply-poll' || cmd === 'search-poll') {          // button requests: see apply-watch.mjs
  console.log(JSON.stringify(await rpc(`agent_${cmd.split('-')[0]}_poll`, {})));
} else if (cmd === 'apply-report' || cmd === 'search-report') {
  if (!file) die(`usage: ${cmd} <json>`);
  await rpc(`agent_${cmd.split('-')[0]}_report`, { p_run: JSON.parse(file) });
} else {
  die('usage: node agents/jobs-db.mjs profile | add <file.json> | list <statuses> | update <id> <patch.json> | apply-poll | apply-report <json> | search-poll | search-report <json>');
}
