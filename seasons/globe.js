// The night globe behind Seasons: land drawn as a field of dots on a canvas, shaded like a sphere, with a soft rim of light.
// d3-geo and the Natural Earth land outline (world-atlas, 110m) are used once, to find which dots fall on land.
// A view hands it a scene: town dots (colour, strength, opacity), routes (great-circle arcs lifted off the surface),
// numbered stops (HTML pins that follow the globe) and a camera request. Only a change of scene.camKey moves the camera,
// so redrawing while you paint months doesn't.

const D3 = 'https://cdn.jsdelivr.net/npm/d3-geo@3/+esm';
const TOPO = 'https://cdn.jsdelivr.net/npm/topojson-client@3/+esm';
const LAND = 'https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json';
const RAD = Math.PI / 180, STEP = 1.05;                  // degrees between land dots
// two looks: night (warm light on black, glows add up) and day (ink on paper, glows are soft tints)
// Night is a cyanotype (chalk on Prussian blue), Day a pilot chart on paper; the plan's route is brass in both
const NIGHT = { land: [222, 232, 238], route: [230, 176, 76], hi: [255, 214, 140], comet: [255, 238, 205], pin: [240, 186, 90], oth: [222, 232, 238], comp: 'lighter', stars: true, core: true,
  rim: ['rgba(110,170,230,.22)', 'rgba(110,170,230,.07)', 'rgba(110,170,230,0)'], body: ['#1e3d61', '#122841', '#0a1727'],
  edge: ['rgba(200,225,245,.45)', 'rgba(200,225,245,.06)', 'rgba(200,225,245,.16)'], landA: [.1, .62], other: .3, hover: 'rgba(255,255,255,.85)', pinA: 1,
  grat: 'rgba(170,205,235,.07)', trop: 'rgba(170,205,235,.17)', ring: [170, 205, 235] };
const DAY = { land: [27, 36, 51], route: [157, 93, 3], hi: [157, 93, 3], comet: [157, 93, 3], pin: [157, 93, 3], oth: [27, 36, 51], comp: 'source-over', stars: false, core: false,
  rim: ['rgba(120,96,50,.13)', 'rgba(120,96,50,.05)', 'rgba(120,96,50,0)'], body: ['#fbf7ec', '#f2ead7', '#e2d6bb'],
  edge: ['rgba(255,255,255,.9)', 'rgba(27,36,51,.1)', 'rgba(27,36,51,.28)'], landA: [.1, .52], other: .34, hover: 'rgba(27,36,51,.8)', pinA: .4,
  grat: 'rgba(27,36,51,.075)', trop: 'rgba(27,36,51,.2)', ring: [27, 36, 51] };
let TH = NIGHT;
export function setGlobeTheme(day) { TH = day ? DAY : NIGHT }

let cv, ctx, pinsEl, W = 0, H = 0, DPR = 1, land = null, landT = 0, stars = [];
let cam = { lon: -40, lat: 8, s: 1 }, pos = { x: .5, y: .5, r: .36 }, anim = null;
let scene = { dots: [], routes: [], stops: [] }, routeGeo = [], pins = [], pinKey = '', camKey = null, routeKey = '', routeT = 0;
let spin = false, held = 0, drag = null, hit = [], hover = null, handlers = {}, last = performance.now();

export async function initGlobe(canvas, pinLayer) {
  cv = canvas; pinsEl = pinLayer; ctx = cv.getContext('2d');
  new ResizeObserver(resizeGlobe).observe(cv.parentElement); resizeGlobe();
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  stars = Array.from({ length: 170 }, () => [rnd(), rnd(), rnd() * .5 + .2, rnd() * .9 + .3]);
  pointer();
  requestAnimationFrame(loop);
  landDots().then(d => { land = d; landT = performance.now() }, e => console.warn('land', e));
}

async function landDots() {
  const [{ geoEquirectangular, geoPath }, { feature }, topo] = await Promise.all([import(D3), import(TOPO), fetch(LAND).then(r => r.json())]);
  const w = 2160, h = 1080, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  const pr = geoEquirectangular().scale(w / (2 * Math.PI)).translate([w / 2, h / 2]);
  g.fillStyle = '#fff'; g.beginPath(); geoPath(pr, g)(feature(topo, topo.objects.land)); g.fill();
  const px = g.getImageData(0, 0, w, h).data, out = [];
  let row = 0;
  for (let lat = -82; lat <= 84; lat += STEP, row++) {
    const n = Math.max(1, Math.round(360 * Math.cos(lat * RAD) / STEP));
    for (let i = 0; i < n; i++) {
      const lon = -180 + (i + (row % 2 ? .5 : 0)) * 360 / n;
      const x = Math.floor((lon + 180) / 360 * w) % w, y = Math.floor((90 - lat) / 180 * h);
      if (px[(y * w + x) * 4 + 3] > 120) out.push(Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lon * RAD), Math.cos(lon * RAD));
    }
  }
  return new Float32Array(out);
}

export function resizeGlobe() {
  if (!cv) return;
  const r = cv.parentElement.getBoundingClientRect();
  DPR = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}

/* ---------- projection ---------- */
let sl0 = 0, cl0 = 1, sp0 = 0, cp0 = 1, GX = 0, GY = 0, GR = 1;
function setView() {
  sl0 = Math.sin(cam.lon * RAD); cl0 = Math.cos(cam.lon * RAD); sp0 = Math.sin(cam.lat * RAD); cp0 = Math.cos(cam.lat * RAD);
  GX = pos.x * W; GY = pos.y * H; GR = pos.r * Math.min(H, W * .8) * cam.s;
}
const P = { x: 0, y: 0, z: 0 };
function proj(sf, cf, sl, cl, a = 0) {               // orthographic, centred on the camera; a = height above the surface, in radii
  const sd = sl * cl0 - cl * sl0, cd = cl * cl0 + sl * sl0, k = 1 + a;
  P.x = cf * sd * k; P.y = (cp0 * sf - sp0 * cf * cd) * k; P.z = (sp0 * sf + cp0 * cf * cd) * k;
  return P;
}
const trig = (lon, lat) => [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lon * RAD), Math.cos(lon * RAD)];
const vec = ([lon, lat]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const ll = ([x, y, z]) => [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
function slerp(a, b, t) {
  const A = vec(a), B = vec(b), d = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
  if (d < 1e-6) return a;
  const s1 = Math.sin((1 - t) * d) / Math.sin(d), s2 = Math.sin(t * d) / Math.sin(d);
  return ll([A[0] * s1 + B[0] * s2, A[1] * s1 + B[1] * s2, A[2] * s1 + B[2] * s2]);
}
const angle = (a, b) => { const A = vec(a), B = vec(b); return Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))) };
// the chart's graticule: parallels and meridians every 15°, and the two tropics
const GRAT = [], TROP = [];
for (let lat = -75; lat <= 75; lat += 15) { const l = []; for (let lon = -180; lon <= 180; lon += 3) l.push(trig(lon, lat)); GRAT.push(l) }
for (let lon = -180; lon < 180; lon += 15) { const l = []; for (let lat = -80; lat <= 80; lat += 2.5) l.push(trig(lon, lat)); GRAT.push(l) }
for (const lat of [-23.44, 23.44]) { const l = []; for (let lon = -180; lon <= 180; lon += 2) l.push(trig(lon, lat)); TROP.push(l) }
function polys(ls) {
  const path = new Path2D();
  for (const l of ls) { let pen = false; for (const t of l) { const p = proj(t[0], t[1], t[2], t[3]); if (p.z <= 0) { pen = false; continue }
    const x = GX + GR * p.x, y = GY - GR * p.y; pen ? path.lineTo(x, y) : path.moveTo(x, y); pen = true } }
  return path;
}

// centre and scale that frame a set of points: their mean direction, and their spread from it
function frame(pts) {
  if (!pts.length) return { lon: cam.lon, lat: cam.lat, s: 1 };
  const v = pts.map(vec), m = [0, 1, 2].map(i => v.reduce((s, x) => s + x[i], 0) / v.length), c = ll(m);
  const spread = Math.max(...pts.map(p => angle(p, c)));
  return { lon: c[0], lat: Math.max(-50, Math.min(50, c[1])), s: Math.max(1, Math.min(1.3, .55 / Math.sin(Math.min(80 * RAD, spread + 7 * RAD)))) };
}

/* ---------- scene ---------- */
export function setScene(sc) {
  scene = sc; handlers = { tip: sc.tip, dot: sc.onDot, stop: sc.onStop };
  spin = !!sc.spin;
  routeGeo = (sc.routes || []).map(r => ({ k: r.k, segs: r.pts.slice(1).map((b, i) => {
    const a = r.pts[i], d = angle(a, b), h = Math.min(.3, .05 + d * .32), n = 72;
    return Array.from({ length: n + 1 }, (_, j) => { const t = j / n, p = slerp(a, b, t); return [...trig(p[0], p[1]), h * Math.sin(Math.PI * t)] });
  }) }));
  const rk = JSON.stringify((sc.routes || []).map(r => [r.k, r.pts]));
  if (rk !== routeKey) { routeKey = rk; routeT = performance.now() }      // a new route draws itself in
  const key = JSON.stringify((sc.stops || []).map(s => [s.id, s.n, s.label, s.sub, s.cur, s.side, s.dim, s.ghost]));
  if (key !== pinKey) {
    pinKey = key; pinsEl.innerHTML = '';
    pins = (sc.stops || []).map(s => {
      const el = document.createElement('div');
      el.className = `pin ${s.side === 'l' ? 'l' : ''} ${s.cur ? 'cur' : ''} ${s.dim ? 'dim' : ''} ${s.ghost ? 'ghost' : ''}`;
      el.innerHTML = `<span class="pn">${s.n}</span>${s.label ? `<span class="pl"><b>${s.label}</b>${s.sub ? `<small>${s.sub}</small>` : ''}</span>` : ''}`;
      if (s.tip) el.dataset.tip = s.tip;
      if (handlers.stop) el.onclick = e => { e.stopPropagation(); handlers.stop(s) };
      pinsEl.appendChild(el);
      return { s, el, pl: el.querySelector('.pl'), t: trig(s.lon, s.lat), sd: s.side === 'l' ? 'l' : 'r', dy: 0 };
    });
  }
  if (sc.camKey !== camKey) {
    camKey = sc.camKey;
    const f = sc.focus ? { lon: sc.focus[0], lat: sc.focus[1], s: sc.focusScale || 1.5 } : sc.center ? { lon: sc.center[0], lat: sc.center[1], s: sc.scale || 1 } : frame(sc.fit || []);
    if (sc.scale && !sc.focus) f.s = sc.scale;
    anim = { a: { ...cam }, pa: { ...pos }, b: f, pb: { ...pos, ...(sc.pos || {}) }, t0: performance.now(), dur: sc.instant ? 1 : 1700 };
    held = 0;
  } else if (sc.pos && !anim) pos = { ...pos, ...sc.pos };
}

/* ---------- drawing ---------- */
const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
function loop(now) {
  const dt = Math.min(64, now - last); last = now;
  if (anim) {
    const k = ease(Math.min(1, (now - anim.t0) / anim.dur)), c = slerp([anim.a.lon, anim.a.lat], [anim.b.lon, anim.b.lat], k);
    cam = { lon: c[0], lat: c[1], s: anim.a.s + (anim.b.s - anim.a.s) * k };
    pos = { x: anim.pa.x + (anim.pb.x - anim.pa.x) * k, y: anim.pa.y + (anim.pb.y - anim.pa.y) * k, r: anim.pa.r + (anim.pb.r - anim.pa.r) * k };
    if (k >= 1) anim = null;
  } else if (spin && !drag && now - held > 2500) cam.lon += dt * .0042;
  if (W && H) draw(now);
  requestAnimationFrame(loop);
}

function draw(now) {
  setView();
  const c = ctx; c.setTransform(DPR, 0, 0, DPR, 0, 0); c.clearRect(0, 0, W, H);
  // a few faint stars, kept off the globe
  if (TH.stars) for (const [x, y, r, a] of stars) {
    const sx = x * W, sy = y * H; if (Math.hypot(sx - GX, sy - GY) < GR * 1.08) continue;
    c.fillStyle = `rgba(${TH.land},${a * .22})`; c.fillRect(sx, sy, r * 1.6, r * 1.6);
  }
  // rim of light, then the body of the sphere
  let g = c.createRadialGradient(GX, GY, GR * .94, GX, GY, GR * 1.28);
  g.addColorStop(0, TH.rim[0]); g.addColorStop(.22, TH.rim[1]); g.addColorStop(1, TH.rim[2]);
  c.fillStyle = g; c.beginPath(); c.arc(GX, GY, GR * 1.28, 0, 7); c.fill();
  g = c.createRadialGradient(GX - GR * .38, GY - GR * .42, GR * .05, GX, GY, GR * 1.02);
  g.addColorStop(0, TH.body[0]); g.addColorStop(.55, TH.body[1]); g.addColorStop(1, TH.body[2]);
  c.fillStyle = g; c.beginPath(); c.arc(GX, GY, GR, 0, 7); c.fill();
  g = c.createLinearGradient(GX - GR, GY - GR, GX + GR, GY + GR);
  g.addColorStop(0, TH.edge[0]); g.addColorStop(.5, TH.edge[1]); g.addColorStop(1, TH.edge[2]);
  c.strokeStyle = g; c.lineWidth = 1.2; c.beginPath(); c.arc(GX, GY, GR, 0, 7); c.stroke();
  // graticule and tropics on the sphere, a compass ring around it
  if (TH.grat) {
    c.lineWidth = 1; c.strokeStyle = TH.grat; c.stroke(polys(GRAT));
    c.setLineDash([3, 4]); c.strokeStyle = TH.trop; c.stroke(polys(TROP)); c.setLineDash([]);
    const R1 = GR * 1.07; c.strokeStyle = `rgba(${TH.ring},.26)`; c.beginPath(); c.arc(GX, GY, R1, 0, 7);
    for (let a = 0; a < 360; a += 5) {
      const L = a % 90 === 0 ? 12 : a % 30 === 0 ? 8 : a % 15 === 0 ? 5 : 3, sx = Math.sin(a * RAD), sy = -Math.cos(a * RAD);
      c.moveTo(GX + sx * R1, GY + sy * R1); c.lineTo(GX + sx * (R1 + L), GY + sy * (R1 + L));
    }
    c.stroke();
    if (GY - R1 > 80) {                                       // north: a small solid wedge on the ring, when it clears the top bar
      c.fillStyle = `rgba(${TH.ring},.5)`; c.beginPath();
      c.moveTo(GX, GY - R1 - 15); c.lineTo(GX - 3.5, GY - R1 - 4); c.lineTo(GX + 3.5, GY - R1 - 4); c.closePath(); c.fill();
    }
  }

  // land: dots shaded by a light from the upper left, smaller towards the edge
  if (land) {
    const B = 9, paths = Array.from({ length: B }, () => new Path2D()), base = Math.max(.75, GR * STEP * RAD * .27);
    const Lx = -.42, Ly = .52, Lz = .74;
    for (let i = 0; i < land.length; i += 4) {
      const p = proj(land[i], land[i + 1], land[i + 2], land[i + 3]);
      if (p.z <= .02) continue;
      const b = Math.max(0, p.x * Lx + p.y * Ly + p.z * Lz) * .75 + p.z * .25, k = Math.min(B - 1, Math.floor(b * B));
      const x = GX + GR * p.x, y = GY - GR * p.y, r = base * (.5 + .5 * Math.sqrt(p.z));
      if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
      paths[k].moveTo(x + r, y); paths[k].arc(x, y, r, 0, 6.2832);
    }
    const fade = Math.min(1, (now - landT) / 900);
    paths.forEach((p, k) => { c.fillStyle = `rgba(${TH.land},${(TH.landA[0] + TH.landA[1] * ((k + .5) / B) ** 1.25) * fade})`; c.fill(p) });
  }

  c.globalCompositeOperation = TH.comp;
  // routes: the other plans faint and dashed, the active one as a glowing arc with a light travelling along it
  for (const r of routeGeo) {
    const act = r.k === 'active', n = r.segs.length, pr = ease(Math.min(1, Math.max(0, (now - routeT - 250) / (600 + 420 * n)))) * n;
    r.segs.forEach((seg, i) => {
      const f = Math.min(1, Math.max(0, pr - i)); if (f <= 0) return;              // drawn leg by leg, like a pen on the chart
      const xy = (f >= 1 ? seg : seg.slice(0, Math.max(2, Math.ceil(f * (seg.length - 1)) + 1))).map(q => { const p = proj(q[0], q[1], q[2], q[3], q[4]); return [GX + GR * p.x, GY - GR * p.y, p.z < 0 && p.x * p.x + p.y * p.y < 1] });
      const path = new Path2D(); let pen = false;
      for (const [x, y, hid] of xy) { if (hid) { pen = false; continue } pen ? path.lineTo(x, y) : path.moveTo(x, y); pen = true }
      if (act) {
        c.setLineDash([]);
        c.strokeStyle = `rgba(${TH.route},.07)`; c.lineWidth = 7; c.stroke(path);
        c.strokeStyle = `rgba(${TH.route},.22)`; c.lineWidth = 2.6; c.stroke(path);
        c.strokeStyle = `rgba(${TH.hi},.78)`; c.lineWidth = 1.1; c.stroke(path);
        if (f < 1) { const [hx, hy, hh] = xy[xy.length - 1]; if (!hh) glow(hx, hy, 10, TH.comet, .8 * TH.pinA); return }
        const ph = ((now / 2600) - i * .3) % 1, head = ph < 0 ? ph + 1 : ph, hi = Math.floor(head * (xy.length - 1));
        for (let j = Math.max(1, hi - 16); j <= hi; j++) {            // the travelling light and its tail
          const [x0, y0, h0] = xy[j - 1], [x1, y1, h1] = xy[j]; if (h0 || h1) continue;
          c.strokeStyle = `rgba(${TH.comet},${.9 * (1 - (hi - j) / 16)})`; c.lineWidth = 2.2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        }
        const [hx, hy, hh] = xy[hi]; if (!hh) glow(hx, hy, 9, TH.comet, .55 * TH.pinA);
      } else {
        c.setLineDash([2, 5]); c.strokeStyle = `rgba(${TH.oth},${TH.other})`; c.lineWidth = 1; c.stroke(path);
      }
    });
  }
  c.setLineDash([]);

  // towns: a coloured core whose size and halo grow with the measure; towns over the spend target fade
  hit = [];
  for (const d of scene.dots || []) {
    const t = d._t || (d._t = trig(d.lon, d.lat)), p = proj(...t);
    if (p.z <= .05) continue;
    const x = GX + GR * p.x, y = GY - GR * p.y, gv = d.g ?? .5, o = (d.o ?? 1) * Math.min(1, p.z * 2.2), rgb = hex(d.c);
    if (d.ring) {
      c.globalCompositeOperation = 'source-over';
      c.strokeStyle = `rgba(${rgb},${.55 * o})`; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 2.6 + gv * 2, 0, 7); c.stroke();
      c.globalCompositeOperation = TH.comp;
    } else {
      glow(x, y, 7 + gv * 17, rgb, (.18 + .32 * gv) * o);
      c.fillStyle = `rgba(${rgb},${o})`; c.beginPath(); c.arc(x, y, 1.8 + gv * 2.6, 0, 7); c.fill();
      if (TH.core) { c.fillStyle = `rgba(255,255,255,${.35 * o * gv})`; c.beginPath(); c.arc(x, y, .9 + gv, 0, 7); c.fill() }
    }
    if (hover === d.id) { c.strokeStyle = TH.hover; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 6 + gv * 3, 0, 7); c.stroke() }
    hit.push({ id: d.id, x, y });
  }
  // stops: a warm halo under each pin, pulsing for the current one; labels take the first side and height that is free
  const vis = [], placed = [];
  for (const p of pins) {
    const q = proj(...p.t), x = GX + GR * q.x, y = GY - GR * q.y, on = q.z > .04;
    p.el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    p.el.style.opacity = on ? (p.s.dim ? .45 : 1) * Math.min(1, q.z * 3) : 0;
    p.el.style.pointerEvents = on ? 'auto' : 'none';
    if (!on) continue;
    vis.push({ p, x, y }); placed.push({ x: x - 14, y: y - 14, w: 28, h: 28 });
    if (p.s.ghost) continue;
    glow(x, y, p.s.cur ? 30 : 18, TH.pin, (p.s.dim ? .12 : .3) * TH.pinA);
    if (p.s.cur) { const k = (now % 1800) / 1800; c.strokeStyle = `rgba(${TH.pin},${.5 * (1 - k)})`; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 12 + k * 18, 0, 7); c.stroke() }
  }
  vis.sort((a, b) => (b.p.s.cur ? 1 : 0) - (a.p.s.cur ? 1 : 0));
  const clash = b => placed.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  for (const { p, x, y } of vis) {
    if (!p.pl) continue;
    if (!p.w) { p.w = p.pl.offsetWidth; p.h = p.pl.offsetHeight }
    const gap = p.s.cur ? 24 : 19, prefs = p.s.side === 'l' ? ['l', 'r'] : ['r', 'l'];
    let best = null;
    for (const dy of [0, -24, 24, -46, 46]) { for (const sd of prefs) {
      const box = { x: sd === 'r' ? x + gap : x - gap - p.w, y: y - p.h / 2 + dy, w: p.w, h: p.h };
      if (!clash(box)) { best = { sd, dy, box }; break } } if (best) break }
    best = best || { sd: prefs[0], dy: 0, box: { x: prefs[0] === 'r' ? x + gap : x - gap - p.w, y: y - p.h / 2, w: p.w, h: p.h } };
    placed.push(best.box);
    if (p.sd !== best.sd) { p.el.classList.toggle('l', best.sd === 'l'); p.sd = best.sd }
    if (p.dy !== best.dy) { p.pl.style.marginTop = best.dy + 'px'; p.dy = best.dy }
  }
  c.globalCompositeOperation = 'source-over';
}
function glow(x, y, r, rgb, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(.35, `rgba(${rgb},${a * .35})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
}
const hexCache = {};
function hex(h) { return hexCache[h] || (hexCache[h] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(',')) }

/* ---------- pointer: drag to turn the globe, hover and click the towns ---------- */
function pointer() {
  const near = (x, y) => { let best = null, bd = 13; for (const h of hit) { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h.id } } return best };
  const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] };
  cv.addEventListener('pointerdown', e => { const [x, y] = at(e); drag = { x, y, lon: cam.lon, lat: cam.lat, moved: false }; anim = null; held = performance.now(); cv.setPointerCapture(e.pointerId) });
  cv.addEventListener('pointermove', e => {
    const [x, y] = at(e);
    if (drag) {
      const dx = x - drag.x, dy = y - drag.y; if (Math.hypot(dx, dy) > 4) drag.moved = true;
      cam.lon = drag.lon - dx / GR / RAD; cam.lat = Math.max(-70, Math.min(70, drag.lat + dy / GR / RAD)); held = performance.now();
      delete cv.dataset.tip; cv.style.cursor = 'grabbing'; return;
    }
    hover = near(x, y);
    const t = hover && handlers.tip?.(hover);
    if (t) cv.dataset.tip = t; else delete cv.dataset.tip;
    cv.style.cursor = hover && handlers.dot ? 'pointer' : 'grab';
  });
  cv.addEventListener('pointerup', e => {
    const d = drag; drag = null; cv.style.cursor = 'grab';
    if (d && !d.moved) { const id = near(...at(e)); if (id) handlers.dot?.(id) }
  });
  cv.addEventListener('pointerleave', () => { hover = null; delete cv.dataset.tip });
}
