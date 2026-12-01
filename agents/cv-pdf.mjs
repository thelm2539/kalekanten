#!/usr/bin/env node
// Turn a tailored plain-text CV (packet.cv_text) into a clean one/two-page PDF.
//   node agents/cv-pdf.mjs <ready.json> <company> <out.pdf>
// Uses headless Chrome to print. Output belongs in agents/private/ (git-ignored).
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [src, company, out] = process.argv.slice(2);
if (!src || !company || !out) { console.error('usage: cv-pdf.mjs <ready.json> <company> <out.pdf>'); process.exit(1); }
const job = JSON.parse(readFileSync(src, 'utf8')).find(j => j.company.toLowerCase() === company.toLowerCase());
if (!job?.packet?.cv_text) { console.error('no packet.cv_text for ' + company); process.exit(1); }

const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const link = s => esc(s).replace(/(https?:\/\/\S+|[\w.+-]+@[\w-]+\.[\w.]+|linkedin\.com\/\S+)/g, m => `<span class="u">${m}</span>`);
const DATE = /^[A-Z]+ \d{4} - (PRESENT|[A-Z]+ \d{4})$/;
const lines = job.packet.cv_text.split('\n').map(l => l.trim()).filter(Boolean);

let html = `<h1>${esc(lines[0])}</h1><div class="contact">${link(lines[1])}</div><p class="sum">${esc(lines[2])}</p>`;
let section = '';
for (let i = 3; i < lines.length; i++) {
  const l = lines[i], next = lines[i + 1] || '';
  if (/^[A-Z][A-Z &]+$/.test(l) && l.length < 40) { section = l; html += `<h2>${esc(l)}</h2>`; continue; }
  if (section === 'EXPERIENCE') {
    const inline = l.match(/^(.*?) - ([A-Z]+ \d{4} - (?:PRESENT|[A-Z]+ \d{4}))$/);
    if (inline) { html += `<div class="role sub"><div><b>${esc(inline[1])}</b></div><span>${esc(inline[2])}</span></div>`; continue; }
    if (DATE.test(next)) {
      const [org, rest] = l.split(/,(.+)/);
      html += `<div class="role"><div><b>${esc(org.trim())}</b>${rest ? ',' + esc(rest) : ''}</div><span>${esc(next)}</span></div>`; i++; continue;
    }
    html += `<div class="b">${esc(l)}</div>`; continue;
  }
  html += `<p>${link(l)}</p>`;
}

const page = `<!doctype html><meta charset="utf-8"><style>
@page{size:A4;margin:14mm 15mm}
body{font:9.6pt/1.38 "Helvetica Neue",Helvetica,Arial,sans-serif;color:#1a1a1a;margin:0}
h1{font-size:20pt;letter-spacing:1.5px;margin:0 0 2px;font-weight:700}
.contact{color:#444;margin-bottom:8px}.u{color:#1a1a1a}
.sum{margin:0 0 4px}
h2{font-size:10pt;letter-spacing:1.2px;border-bottom:1px solid #999;padding-bottom:2px;margin:11px 0 5px}
.role{display:flex;justify-content:space-between;gap:12px;margin:8px 0 2px;break-after:avoid}
.role span{color:#555;font-size:8.6pt;white-space:nowrap}
.role.sub{margin-top:5px}
.b{padding-left:13px;text-indent:-9px;margin:1.5px 0}.b:before{content:"\\2022\\00a0\\00a0"}
p{margin:2px 0 3px}
</style>${html}`;
const tmp = join(tmpdir(), `cv-${Date.now()}.html`);
writeFileSync(tmp, page);
import { existsSync } from 'node:fs';
const BROWSER = ['/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
if (!BROWSER) { console.error('need Brave or Chrome in /Applications to print the PDF'); process.exit(1); }
execFileSync(BROWSER,
  ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${out}`, 'file://' + tmp], { stdio: 'ignore' });
console.log('wrote ' + out);
