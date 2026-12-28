// The close-up behind Seasons: one town on a real map, so you can see how big it is, where the coast and the hills are,
// where the centre is, where you'd rent, where people eat and shop. The globe dives in, this map fades up over it. (The month's wind is in the panel beside it.)
//   map        OpenFreeMap vector tiles (OpenMapTiles schema, © OpenStreetMap contributors), drawn in the page's palette
//   terrain    Terrarium elevation tiles from the AWS open data registry (Mapzen), lifted 1.3 times
//   centre     rings at a 5, 10 and 15 minute walk round the place where cafés and restaurants are densest
//   eat        places to eat as a table-and-chairs mark, gathered into one mark with a count where they crowd together
//   life       small food shops (OpenStreetMap points fetched when the data is built); supermarkets and markets come as basket markers
//   areas      where holiday lets cluster, a numbered house as in the page below the map

const ML_VER = '6.23.0', ML_URL = `https://cdn.jsdelivr.net/npm/maplibre-gl@${ML_VER}/dist/maplibre-gl.mjs`, ML_CSS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${ML_VER}/dist/maplibre-gl.css`;
const DEM = 'seadem://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';   // read through flat(), below
const OMT = 'https://tiles.openfreemap.org/planet', GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const DIR16 = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');
const RAD = Math.PI / 180;
export const WALK = 65;                                  // metres of straight line a minute on foot: 80 m a minute, and streets are not straight

let ml = null, map = null, host = null, ready = null, look = { day: false, eat: '#8f5e9e', ink: '#eef2f0' };
let town = null, marks = [], spotMk = [], orbitOn = false, orbitT = 0;
// the marks the page shares with the map: a table and chairs for eating out, a house for a rental, a basket for groceries (24-unit grid, stroked)
export const GLYPH = {
  eat: 'M6.5 9.5h11M12 9.5v9M9.5 18.5h5M3.5 6v12.5M3.5 13.5h4M7.5 13.5v5M20.5 6v12.5M20.5 13.5h-4M16.5 13.5v5',
  house: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5.5h4V20',
  basket: 'M3 10h18l-2.2 9.5H5.2zM7.5 10l3-5.5M16.5 10l-3-5.5M9 13.5v3M12 13.5v3M15 13.5v3',
};
const eatId = () => 'eat-' + (look.day ? 'd' : 'n');
// a round badge in the eating-out colour with the table and chairs drawn in paper, for the map's symbol layers
function eatBadge(day) {
  const R = 2, px = 22, n = px * R, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'); g.scale(n / 24, n / 24);
  g.beginPath(); g.arc(12, 12, 10.8, 0, 2 * Math.PI); g.fillStyle = look.eat; g.fill(); g.lineWidth = 1.4; g.strokeStyle = day ? '#fbf8ef' : '#0b1828'; g.stroke();
  g.translate(12, 12.3); g.scale(.62, .62); g.translate(-12, -12);
  g.strokeStyle = day ? '#fbf8ef' : '#f4f0f6'; g.lineWidth = 2.5; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(new Path2D(GLYPH.eat));
  return { width: n, height: n, data: new Uint8Array(g.getImageData(0, 0, n, n).data.buffer) };
}

export const circle = (lon, lat, m, n = 96) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * 2 * Math.PI;
  return [lon + Math.sin(a) * m / (111320 * Math.cos(lat * RAD)), lat + Math.cos(a) * m / 111320] });

function style() {
  const d = look.day, ink = look.ink;
  // Day is a chart on paper (tinted shallows, buff land, navy ink); Night the same chart as a cyanotype
  const C = d ? { bg: '#efe8d6', water: '#bcd2d8', land: '#f2ebda', wood: '#dedcc2', grass: '#e6e2c9', res: '#e9dfc8', sand: '#efe1bf',
                  road: '#fbf8ef', casing: '#d2c6aa', minor: '#f6f1e5', bld: '#dcd0b6', label: '#1b2433', halo: '#f2ebda', shade: '#4a4636' }
              : { bg: '#0b1828', water: '#09131f', land: '#10223a', wood: '#12283f', grass: '#132a42', res: '#152b47', sand: '#1a3049',
                  road: '#3b5679', casing: '#1c3251', minor: '#2a4466', bld: '#1f3756', label: '#dfe8ee', halo: '#0b1828', shade: '#020812' };
  const L = [{ id: 'bg', type: 'background', paint: { 'background-color': C.bg } },
    { id: 'shade', type: 'hillshade', source: 'dem2', paint: { 'hillshade-shadow-color': C.shade, 'hillshade-highlight-color': d ? '#ffffff' : '#3b5679', 'hillshade-exaggeration': d ? .35 : .5, 'hillshade-accent-color': C.shade } },
    { id: 'wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest']]], paint: { 'fill-color': C.wood, 'fill-opacity': .8 } },
    { id: 'grass', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland', 'scrub']]], paint: { 'fill-color': C.grass, 'fill-opacity': .6 } },
    { id: 'sand', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'sand'], paint: { 'fill-color': C.sand } },
    { id: 'res', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'retail']]], paint: { 'fill-color': C.res, 'fill-opacity': .9 } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': C.water } },
    { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': C.water, 'line-width': 1.2 } },
    { id: 'minor', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track']]], paint: { 'line-color': C.minor, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, .5, 15, 2.2] } },
    { id: 'casing', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk', 'motorway']]], paint: { 'line-color': C.casing, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 7] } },
    { id: 'major', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk', 'motorway']]], paint: { 'line-color': C.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, .7, 15, 4.5] } },
    { id: 'aero', type: 'fill', source: 'omt', 'source-layer': 'aeroway', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': C.casing, 'fill-opacity': .6 } },
    { id: 'runway', type: 'line', source: 'omt', 'source-layer': 'aeroway', filter: ['in', ['get', 'class'], ['literal', ['runway', 'taxiway']]], paint: { 'line-color': C.casing, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 9] } },
    { id: 'bld', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-extrusion-color': C.bld, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 4], 'fill-extrusion-opacity': .9 } },
    // where you'd rent: a soft patch and a dashed edge
    { id: 'area-f', type: 'fill', source: 'areas', paint: { 'fill-color': ink, 'fill-opacity': d ? .07 : .08 } },
    { id: 'area-l', type: 'line', source: 'areas', paint: { 'line-color': ink, 'line-opacity': .55, 'line-width': 1.1, 'line-dasharray': [3, 2] } },
    // the centre: three thin rings, fading outward, and the faintest wash inside the first
    { id: 'ctr-f', type: 'fill', source: 'ctrf', paint: { 'fill-color': ink, 'fill-opacity': d ? .05 : .06 } },
    { id: 'ctr-l', type: 'line', source: 'ctr', paint: { 'line-color': ink, 'line-opacity': ['get', 'o'], 'line-width': ['get', 'w'] } },
    { id: 'shop', type: 'circle', source: 'life', filter: ['==', ['get', 'k'], 's'],
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': ink, 'circle-stroke-opacity': .6, 'circle-stroke-width': 1, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 1.3, 15, 3.2] } },
    { id: 'eat-1', type: 'symbol', source: 'eat', filter: ['!', ['has', 'point_count']],
      layout: { 'icon-image': eatId(), 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, .55, 16, .8], 'icon-allow-overlap': true } },
    { id: 'eat-c', type: 'symbol', source: 'eat', filter: ['has', 'point_count'],
      layout: { 'icon-image': eatId(), 'icon-size': ['interpolate', ['linear'], ['get', 'point_count'], 2, .85, 30, 1.1, 150, 1.3], 'icon-allow-overlap': true, 'text-allow-overlap': true,
        'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 10.5, 'text-anchor': 'left', 'text-offset': [1.1, 0] },
      paint: { 'text-color': C.label, 'text-halo-color': C.halo, 'text-halo-width': 1.6 } },
    { id: 'places', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: ['in', ['get', 'class'], ['literal', ['town', 'village', 'suburb', 'neighbourhood', 'hamlet', 'city']]],
      layout: { 'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['match', ['get', 'class'], ['town', 'city'], 13, 11], 'text-letter-spacing': .04, 'text-max-width': 8 },
      paint: { 'text-color': C.label, 'text-halo-color': C.halo, 'text-halo-width': 1.4, 'text-opacity': .75 } }];
  return {
    version: 8, glyphs: GLYPHS,
    sources: {
      life: { type: 'geojson', data: lifeData() },
      eat: { type: 'geojson', data: eatData(), cluster: true, clusterRadius: 34, clusterMaxZoom: 16 },
      omt: { type: 'vector', url: OMT, attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors' },
      dem: { type: 'raster-dem', tiles: [DEM], encoding: 'terrarium', tileSize: 256, maxzoom: 12, attribution: 'Terrain: Mapzen, AWS open data' },
      dem2: { type: 'raster-dem', tiles: [DEM], encoding: 'terrarium', tileSize: 256, maxzoom: 12 },
      areas: { type: 'geojson', data: areaData() }, ctr: { type: 'geojson', data: ctrData() }, ctrf: { type: 'geojson', data: ctrFill() },
    },
    terrain: { source: 'dem', exaggeration: 1.3 },
    sky: { 'sky-color': C.bg, 'horizon-color': C.bg, 'fog-color': C.bg, 'sky-horizon-blend': .6, 'horizon-fog-blend': .7, 'fog-ground-blend': .55, 'atmosphere-blend': 0 },
    layers: L,
  };
}
const FC = features => ({ type: 'FeatureCollection', features });
const pts = k => (town?.poi || []).filter(q => q[2] === k).map(([lon, lat]) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lon, lat] } }));
const eatData = () => FC(pts('e'));
const lifeData = () => FC((town?.poi || []).filter(q => q[2] === 's').map(([lon, lat, k]) => ({ type: 'Feature', properties: { k }, geometry: { type: 'Point', coordinates: [lon, lat] } })));
const areaData = () => FC((town?.areas || []).map(a => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(a.lon, a.lat, a.r, 64)] } })));
const RINGS = [5, 10, 15];
const ctrData = () => !town ? FC([]) : FC(RINGS.map((mn, i) => ({ type: 'Feature', properties: { o: [.7, .45, .25][i], w: [1.3, 1, 1][i] }, geometry: { type: 'LineString', coordinates: circle(town.centre.lon, town.centre.lat, mn * WALK) } })));
const ctrFill = () => !town ? FC([]) : FC([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(town.centre.lon, town.centre.lat, RINGS[0] * WALK)] } }]);

async function lib() {
  if (ml) return;
  if (!document.querySelector('link[data-ml]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ML_CSS; l.dataset.ml = '1'; document.head.appendChild(l) }
  ml = await import(ML_URL);
  ml.addProtocol('seadem', flat);
}
// The elevation tiles carry the depth of the sea floor too, which would sink the sea and leave a wall along every coast.
// Everything below sea level is set to sea level (terrarium: metres = R·256 + G + B/256 − 32768, so R < 128 is below zero).
async function flat(params, ctl) {
  const res = await fetch(params.url.replace('seadem://', 'https://'), { signal: ctl.signal });
  if (!res.ok) throw new Error('elevation tile ' + res.status);
  const bmp = await createImageBitmap(await res.blob()), cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const im = g.getImageData(0, 0, bmp.width, bmp.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i] < 128) { d[i] = 128; d[i + 1] = 0; d[i + 2] = 0 }
  g.putImageData(im, 0, 0);
  return { data: await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer() };
}

// the camera sits out over the sea and looks inland, so the town is in front of you and its hills stand behind it
const bearingFor = t => { const f = t.spots[0]?.facing; return f == null ? -20 : ((f + 165) % 360 + 540) % 360 - 180 };
// frame the centre's 15 minute ring, the rental areas and the surf spots within 3.5 km
function frame(t, pad, b) {
  const c = t.centre, pts = [...circle(c.lon, c.lat, RINGS[2] * WALK + 250, 8)];
  for (const a of t.areas || []) pts.push(...circle(a.lon, a.lat, a.r + 150, 8));
  for (const s of t.spots) if (Math.hypot((s.lon - c.lon) * Math.cos(c.lat * RAD), s.lat - c.lat) * 111320 < 3500) pts.push([s.lon, s.lat]);
  const bb = [[Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1]))], [Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))]];
  const cam = map.cameraForBounds(bb, { padding: pad, bearing: b }) || { center: [c.lon, c.lat], zoom: 13.4 };
  return { center: cam.center, zoom: Math.max(12.4, Math.min(15.4, cam.zoom - .2)) };
}

export async function openPlace(el, t, o) {
  host = el; town = t;
  if (!ready) ready = (async () => {
    await lib();
    map = new ml.Map({ container: el, style: style(), center: [t.lon, t.lat], zoom: 9, pitch: 0, maxPitch: 72, attributionControl: { compact: true },
      scrollZoom: false, dragRotate: true, touchPitch: true, fadeDuration: 200 });
    el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');   // credits fold into the ⓘ; they're in the footer too
    if (!map.isStyleLoaded()) await new Promise(r => map.once('style.load', r));   // tiles keep arriving while it flies in
    ['mousedown', 'touchstart', 'wheel'].forEach(e => map.on(e, () => { orbitOn = false }));
    map.on('rotate', faceSpots);
    map.on('move', declutterSoon);
    map.on('styleimagemissing', e => { if (/^eat-[dn]$/.test(e.id) && !map.hasImage(e.id)) map.addImage(e.id, eatBadge(e.id === 'eat-d'), { pixelRatio: 2 }) });
  })();
  await ready;
  for (const [id, f] of [['life', lifeData], ['eat', eatData], ['areas', areaData], ['ctr', ctrData], ['ctrf', ctrFill]]) map.getSource(id)?.setData(f());
  draw(o);
  map.resize();
  const b = bearingFor(t), f = frame(t, o.pad, b);
  orbitOn = false;
  if (o.jump) map.jumpTo({ center: f.center, zoom: f.zoom - 3.2, pitch: 0, bearing: b - 40, padding: o.pad });
  map.flyTo({ center: f.center, zoom: f.zoom, pitch: 52, bearing: b, padding: o.pad, duration: o.jump ? 3200 : 4400, curve: 1.5, essential: true });
  map.once('moveend', () => { if (town === t) { orbitOn = true; orbit(b) } });
}
export const warmPlace = () => { lib().catch(() => {}) };   // fetch the map library ahead of the first close-up
export function updatePlace(o) { if (map) draw(o) }
export function closePlace() { orbitOn = false }
export function setPlaceLook(l) {
  look = { ...look, ...l };
  if (map) map.setStyle(style(), { diff: false });
}
export function zoomPlace(d) { if (map) { orbitOn = false; map.easeTo({ zoom: map.getZoom() + d, duration: 500 }) } }

function orbit(b) {                                     // a slow sway either side of the view, until you take the map
  const t0 = performance.now();
  const step = now => { if (!orbitOn || !map) return; map.setBearing(b + 12 * Math.sin((now - t0) / 9000)); orbitT = requestAnimationFrame(step) };
  cancelAnimationFrame(orbitT); orbitT = requestAnimationFrame(step);
}

// the markers: o.marks from the page ({ lon, lat, cls, html, tip, anchor }), and the surf spots with the way each beach faces
function draw(o) {
  [...marks, ...spotMk].forEach(m => m.remove()); marks = []; spotMk = [];
  for (const k of o.marks || []) {
    const el = document.createElement('div'); el.className = 'mk ' + (k.cls || ''); el.innerHTML = k.html;
    if (k.tip) el.dataset.tip = k.tip;
    marks.push(new ml.Marker({ element: el, anchor: k.anchor || 'center', offset: k.offset || [0, 0] }).setLngLat([k.lon, k.lat]).addTo(map));
  }
  // the rings' minutes, on the side of the centre nearest the camera
  const c = town.centre, deg = (bearingFor(town) + 180 + 30) * RAD, k = 111320;
  for (const mn of RINGS) {
    const el = document.createElement('div'); el.className = 'mk rlab'; el.textContent = mn === RINGS[2] ? `${mn} min walk` : `${mn} min`;
    const m = mn * WALK, ll = [c.lon + Math.sin(deg) * m / (k * Math.cos(c.lat * RAD)), c.lat + Math.cos(deg) * m / k];
    marks.push(new ml.Marker({ element: el }).setLngLat(ll).addTo(map));
  }
  for (const s of town.spots) {
    const el = document.createElement('div'); el.className = 'spm';
    el.innerHTML = `<span class="fc"><svg width="22" height="22" viewBox="0 0 22 22"><circle cx="11" cy="11" r="4" fill="currentColor"/><path d="M11 1.5 14 6.5H8z" fill="currentColor"/></svg></span><span class="sl"><b>${s.name}</b><small>${o.spotSub(s)}</small></span>`;
    el.dataset.facing = s.facing;
    spotMk.push(new ml.Marker({ element: el, anchor: 'left', offset: [-11, 0] }).setLngLat([s.lon, s.lat]).addTo(map));
  }
  faceSpots(); declutter();
}
// labels give way in order of importance: the centre, then the surf breaks, then the rental areas, then the rings' minutes.
// A label that would sit on one already placed fades out (its mark stays, and the tooltip still names it).
let dcT = 0;
function declutterSoon() { if (!dcT) dcT = setTimeout(() => { dcT = 0; declutter() }, 90) }
function declutter() {
  if (!host) return;
  const q = sel => [...host.querySelectorAll(sel)], placed = [], pad = 3;
  const hit = (a, b) => a.left < b.right + pad && b.left < a.right + pad && a.top < b.bottom + pad && b.top < a.bottom + pad;
  const clear = r => !placed.some(p => hit(r, p));
  for (const el of [...q('.mk.ctr span'), ...q('.spm .sl'), ...q('.mk.ar span'), ...q('.mk.rlab')]) {
    el.classList.remove('hl'); const spot = el.parentElement.classList.contains('spm');
    const pe = el.parentElement; if (spot) pe.classList.remove('flip', 'below');
    let r = el.getBoundingClientRect();
    for (const side of spot ? ['flip', 'below'] : []) {     // a surf break tries its label on the other side, then underneath, before it gives way
      if (clear(r)) break;
      pe.classList.remove('flip', 'below'); pe.classList.add(side); r = el.getBoundingClientRect();
    }
    if (spot && !clear(r)) pe.classList.remove('flip', 'below');
    if (clear(r)) placed.push(r); else el.classList.add('hl');
  }
}
function faceSpots() {
  const b = map.getBearing();
  for (const m of spotMk) { const el = m.getElement(), f = +el.dataset.facing; el.querySelector('.fc svg').style.transform = `rotate(${f - b}deg)` }
}

export const dirName = deg => DIR16[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
