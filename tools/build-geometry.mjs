// Builds ../geometry.js from tools/geometry.source.js.
//
//   node tools/build-geometry.mjs
//
// 1. Simplifies every prefecture outline without opening gaps between neighbours:
//    borders shared by two prefectures are split at junctions and simplified once,
//    so both sides end up with exactly the same points.
// 2. Moves remote islands into inset boxes (as on Japanese school maps) so the
//    four main islands can fill the screen:
//      - Okinawa Prefecture + Amami Islands (Kagoshima, south of 29°N)
//      - Ogasawara (Bonin) and Volcano Islands (Tokyo)
//      - Minami-Torishima (Tokyo)
// 3. Precomputes a label anchor (a point well inside each prefecture's main landmass).
//
// Map units: x = (lon - 122) * 32, y = Mercator distance south of 46°N * 32.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(here, 'geometry.source.js'), 'utf8') + ';this.geo=geo;this.coast=coast;', ctx);
const { geo, coast } = ctx;

const EPS = 0.12;        // simplification tolerance in map units (~1/8 of a pixel at overview scale)
const MIN_AREA = 0.02;   // drop islets smaller than this (map units²) – invisible even when zoomed in

const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI;
const toLonLat = (x, y) => [x / 32 + 122, (2 * Math.atan(Math.exp((merc(46) - y / 32) * Math.PI / 180)) - Math.PI / 2) * 180 / Math.PI];

const parse = d => d.split('M').filter(Boolean).map(s => {
  const pts = s.replace(/Z$/, '').split('L').map(p => p.split(',').map(Number));
  if (pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) pts.pop();
  return pts;
});
const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
const centroid = r => { let x = 0, y = 0; for (const p of r) { x += p[0]; y += p[1]; } return [x / r.length, y / r.length]; };
const key = p => p[0] + ',' + p[1];

// ---- 1. topology-aware simplification -------------------------------------------------
const rings = {};            // id -> [{pts, area}]
const owners = new Map();    // vertex key -> Set of prefecture ids
for (let id = 1; id <= 47; id++) {
  rings[id] = parse(geo[id][0]).map(pts => ({ pts, area: Math.abs(area(pts)) }));
  for (const r of rings[id]) for (const p of r.pts) {
    const k = key(p);
    if (!owners.has(k)) owners.set(k, new Set());
    owners.get(k).add(id);
  }
}
const ownerSig = p => [...owners.get(key(p))].sort((a, b) => a - b).join('|');

function dp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let max = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const d = len ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / len : Math.hypot(px - ax, py - ay);
      if (d > max) { max = d; idx = i; }
    }
    if (max > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// Simplify a chain the same way regardless of which neighbour walks it, and in which direction.
const chainCache = new Map();
function simplifyChain(chain) {
  const fwd = key(chain[0]) + '>' + key(chain.at(-1));
  const rev = key(chain.at(-1)) + '>' + key(chain[0]);
  const canonicalForward = fwd <= rev;
  const canon = canonicalForward ? chain : chain.slice().reverse();
  const cacheKey = canon.map(key).join(';');
  let out = chainCache.get(cacheKey);
  if (!out) { out = dp(canon, EPS); chainCache.set(cacheKey, out); }
  return canonicalForward ? out : out.slice().reverse();
}
function simplifyRing(pts) {
  const n = pts.length;
  const sig = pts.map(ownerSig);
  const fixed = [];
  for (let i = 0; i < n; i++) {
    const shared = sig[i].includes('|');
    if (shared && (sig[i] !== sig[(i - 1 + n) % n] || sig[i] !== sig[(i + 1) % n] || sig[i].split('|').length > 2)) fixed.push(i);
  }
  if (fixed.length < 2) {
    // Coastline-only (or nearly) ring: anchor on the first point and the point farthest from it.
    let far = 0, best = -1;
    for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > best) { best = d; far = i; } }
    const set = new Set([...fixed, 0, far]);
    fixed.length = 0; fixed.push(...[...set].sort((a, b) => a - b));
  }
  const out = [];
  for (let f = 0; f < fixed.length; f++) {
    const a = fixed[f], b = fixed[(f + 1) % fixed.length];
    const chain = [];
    for (let i = a; ; i = (i + 1) % n) { chain.push(pts[i]); if (i === b && chain.length > 1) break; }
    const s = simplifyChain(chain);
    out.push(...s.slice(0, -1));
  }
  return out.length >= 3 ? out : pts;
}

// ---- 2. insets ----------------------------------------------------------------------
function insetOf(id, r) {
  const [lon, lat] = toLonLat(...centroid(r.pts));
  // Okinawa, Amami and Ogasawara fit the map at their true positions. Only
  // Minami-Torishima, 1,900 km out at 154°E, is moved into an inset box.
  if (id === 13 && lat < 28.5 && lon > 150) return 'minamitori';
  return null;
}

const out = {};
const insetPts = { minamitori: [] };
const mainPts = [];
for (let id = 1; id <= 47; id++) {
  const largest = rings[id].reduce((a, b) => (a.area > b.area ? a : b));
  out[id] = [];
  for (const r of rings[id]) {
    if (r.area < MIN_AREA && r !== largest) continue;
    const pts = simplifyRing(r.pts);
    const inset = insetOf(id, r);
    out[id].push({ pts, inset, main: r === largest });
    (inset ? insetPts[inset] : mainPts).push(...pts);
  }
}
const bbox = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; };
const main = bbox(mainPts);
const PAD = 9;
// Frame of each inset = content bbox + padding (+12 on top for the caption), placed
// in the bottom-right corner of the map, in the open Pacific.
const FRAME_W = { minamitori: 30 };
const insets = {};
for (const name of Object.keys(insetPts)) {
  const [x0, y0, x1, y1] = bbox(insetPts[name]);
  const w = Math.max(FRAME_W[name] || 0, x1 - x0 + 2 * PAD), h = y1 - y0 + 2 * PAD + 12;
  const fx = main[2] - w, fy = main[3] - h;
  // content is centred horizontally in the frame, PAD+12 from its top
  const dx = fx + (w - (x1 - x0)) / 2 - x0, dy = fy + PAD + 12 - y0;
  insets[name] = { dx: +dx.toFixed(2), dy: +dy.toFixed(2), frame: [fx, fy, w, h].map(v => +v.toFixed(2)) };
}
for (const list of Object.values(out)) for (const r of list) if (r.inset) {
  const { dx, dy } = insets[r.inset];
  r.pts = r.pts.map(([x, y]) => [x + dx, y + dy]);
}

// ---- 3. label anchors (pole of inaccessibility, coarse grid + refine) ---------------
function inside(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function edgeDist(pts, x, y) {
  let m = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return m;
}
function anchor(pts) {
  const [x0, y0, x1, y1] = bbox(pts);
  let best = null, bestD = -1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0;
  for (let pass = 0; pass < 4; pass++) {
    const N = 24;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = cx - w / 2 + w * i / N, y = cy - h / 2 + h * j / N;
      if (!inside(pts, x, y)) continue;
      const d = edgeDist(pts, x, y);
      if (d > bestD) { bestD = d; best = [x, y]; }
    }
    if (!best) { best = pts[0]; break; }
    [cx, cy] = best; w /= 6; h /= 6;
  }
  return best.map(v => +v.toFixed(2));
}

// ---- output ---------------------------------------------------------------------------
const fmt = v => String(Math.round(v * 100) / 100);
const toD = list => list.map(r => 'M' + r.pts.map(([x, y]) => fmt(x) + ',' + fmt(y)).join('L') + 'Z').join('');
const prefs = {};
let totalPts = 0, origPts = 0;
for (let id = 1; id <= 47; id++) {
  const list = out[id];
  const m = list.find(r => r.main);
  totalPts += list.reduce((s, r) => s + r.pts.length, 0);
  origPts += rings[id].reduce((s, r) => s + r.pts.length, 0);
  const [mx0, my0, mx1, my1] = bbox(m.pts);
  prefs[id] = { d: toD(list), main: toD([m]), mainBox: [mx0, my0, mx1 - mx0, my1 - my0].map(v => +v.toFixed(2)), anchor: anchor(m.pts) };
}
// Borders between the eight regions (drawn thicker on the map). Shared edges are identical
// after simplification, so an edge owned by two prefectures in different regions is a region border.
const REGION = id => id === 1 ? 0 : id <= 7 ? 1 : id <= 14 ? 2 : id <= 23 ? 3 : id <= 30 ? 4 : id <= 35 ? 5 : id <= 39 ? 6 : 7;
const ekey = (a, b) => { const ka = key(a), kb = key(b); return ka < kb ? ka + '/' + kb : kb + '/' + ka; };
const edgeOwners = new Map();
for (let id = 1; id <= 47; id++) for (const r of out[id]) for (let i = 0; i < r.pts.length; i++) {
  const k = ekey(r.pts[i], r.pts[(i + 1) % r.pts.length]);
  if (!edgeOwners.has(k)) edgeOwners.set(k, new Set());
  edgeOwners.get(k).add(id);
}
const borderLines = [];
for (let id = 1; id <= 47; id++) for (const r of out[id]) {
  let run = [];
  for (let i = 0; i < r.pts.length; i++) {
    const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length];
    const owners = [...edgeOwners.get(ekey(a, b))];
    const emit = owners.some(q => q !== id && REGION(q) !== REGION(id) && id < q);
    if (emit) { if (!run.length) run.push(a); run.push(b); }
    else if (run.length) { borderLines.push(run); run = []; }
  }
  if (run.length) borderLines.push(run);
}
const regionBorders = borderLines.map(l => 'M' + l.map(([x, y]) => fmt(x) + ',' + fmt(y)).join('L')).join('');

const all = bbox([...mainPts, ...Object.values(insets).flatMap(i => [[i.frame[0], i.frame[1]], [i.frame[0] + i.frame[2], i.frame[1] + i.frame[3]]])]);
const bounds = [all[0], all[1], all[2] - all[0], all[3] - all[1]].map(v => +v.toFixed(2));

const js = '// Generated by tools/build-geometry.mjs from tools/geometry.source.js. Do not edit by hand.\n' +
  '// Boundaries: Geospatial Information Authority of Japan, Global Map Japan (via dataofjapan/land). Neighbouring coasts: Natural Earth.\n' +
  'const GEO=' + JSON.stringify({ bounds, insets, coast, regionBorders, prefs }) + ';\n';
fs.writeFileSync(path.join(here, '..', 'geometry.js'), js);
console.log(`points ${origPts} -> ${totalPts}; geometry.js ${(js.length / 1024).toFixed(0)} KB; bounds ${bounds}; main ${main.map(v => v.toFixed(1))}`);
console.log('insets', JSON.stringify(insets), 'region border lines', borderLines.length);
