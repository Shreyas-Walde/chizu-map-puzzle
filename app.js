'use strict';
(() => {
  // ====================================================================================
  // Helpers
  // ====================================================================================
  const $ = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.append(n);
    return n;
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plain = s => s.replace(/\|/g, '');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => performance.now();
  const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const STRIP = matchMedia('(max-width: 760px) and (orientation: portrait)'); // same query as style.css
  const fmtTime = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  /**
   * Kanji with furigana. "北|海|道" + "ほっ|かい|どう" puts one reading over each kanji group.
   * Drawn with plain inline-blocks rather than <ruby> so the reading sits inside the text box in
   * every browser (Safari clips <rt> in overflow:hidden boxes and spreads kanji apart).
   */
  function ruby(jp, rd) {
    let js = jp.split('|'), rs = rd.split('|');
    if (js.length !== rs.length) { js = [plain(jp)]; rs = [plain(rd)]; }
    const groups = js.map((k, i) => {
      const r = k === rs[i] ? '' : rs[i]; // a group already written in kana (な in 主な島) needs no reading
      return `<span class="g"><span class="r" aria-hidden="true">${esc(r)}</span><span class="k">${esc(k)}</span></span>`;
    }).join('');
    return `<span class="fg" lang="ja">${groups}</span>`;
  }
  const rubyOf = item => ruby(item.jp, item.rd);

  // ====================================================================================
  // Geometry
  // ====================================================================================
  const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI;
  // Same rule as tools/build-geometry.mjs uses to move Minami-Torishima into its inset box.
  const insetFor = (pref, lon, lat) => (pref === 13 && lat < 28.5 && lon > 150 ? 'minamitori' : null);
  function project(lon, lat, inset = null) {
    let x = (lon - 122) * 32, y = (merc(46) - merc(lat)) * 32;
    if (inset) { x += GEO.insets[inset].dx; y += GEO.insets[inset].dy; }
    return [x, y];
  }
  const parseRings = d => d.split('Z').filter(s => s.length > 1).map(s => s.slice(1).split('L').map(p => p.split(',').map(Number)));
  function boxOfRings(rings) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return [x0, y0, x1 - x0, y1 - y0];
  }
  function unionBox(boxes) {
    const x0 = Math.min(...boxes.map(b => b[0])), y0 = Math.min(...boxes.map(b => b[1]));
    const x1 = Math.max(...boxes.map(b => b[0] + b[2])), y1 = Math.max(...boxes.map(b => b[1] + b[3]));
    return [x0, y0, x1 - x0, y1 - y0];
  }
  function inPoly(pts, x, y) {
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
      const t = l ? clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0;
      m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return m;
  }
  /** A point comfortably inside a ring (approximate pole of inaccessibility). */
  function poleOf(pts) {
    const [bx, by, bw, bh] = boxOfRings([pts]);
    let best = null, bestD = -1, cx = bx + bw / 2, cy = by + bh / 2, w = bw, h = bh;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i <= 16; i++) for (let j = 0; j <= 16; j++) {
        const x = cx - w / 2 + w * i / 16, y = cy - h / 2 + h * j / 16;
        if (!inPoly(pts, x, y)) continue;
        const d = edgeDist(pts, x, y);
        if (d > bestD) { bestD = d; best = [x, y]; }
      }
      if (!best) return [cx, cy];
      [cx, cy] = best; w /= 5; h /= 5;
    }
    return best;
  }

  // ====================================================================================
  // Items: everything that can be a piece, for each mode
  // ====================================================================================
  const prefGeo = id => GEO.prefs[id];
  const ITEMS = { pref: [], region: [], island: [] };
  const BY_KEY = new Map();
  function addItem(mode, item) {
    item.mode = mode;
    const rings = parseRings(item.d);
    item.box = boxOfRings(rings);
    item.focus = item.focus || item.box;
    item.path = new Path2D(item.d);
    item.area = item.box[2] * item.box[3];
    ITEMS[mode].push(item);
    BY_KEY.set(item.key, item);
  }

  for (const p of PREFECTURES) {
    const g = prefGeo(p.id);
    addItem('pref', {
      key: 'p' + p.id, kind: 'pref', ref: p, jp: p.jp, rd: p.rd, en: p.en, color: p.color,
      // Rounds and hints frame the whole prefecture (Okinawa's Sakishima, Kagoshima's Amami),
      // except Tokyo: its Izu and Ogasawara islands reach 1,000 km south of the city.
      d: g.d, pieceD: g.main, pieceBox: g.mainBox, focus: p.id === 13 ? g.mainBox : undefined, anchor: g.anchor,
      rounds: ['all', 'r' + p.region],
    });
  }

  const REGION_LABEL_AT = [1, 5, 11, 20, 29, 34, 39, 43]; // prefecture whose centre carries the region name
  REGIONS.forEach((r, i) => {
    const members = PREFECTURES.filter(p => p.region === i);
    const onMain = members.filter(p => p.id !== 47); // the piece shows Kyushu only; Okinawa is far to the south-west
    addItem('region', {
      key: 'r' + i, kind: 'region', ref: r, index: i, jp: r.jp, rd: r.rd, en: r.en, color: r.color, members,
      d: members.map(p => prefGeo(p.id).d).join(''),
      pieceD: onMain.map(p => prefGeo(p.id).main).join(''),
      pieceBox: unionBox(onMain.map(p => prefGeo(p.id).mainBox)),
      focus: unionBox(members.map(p => prefGeo(p.id).mainBox)),
      anchor: prefGeo(REGION_LABEL_AT[i]).anchor,
      rounds: ['all'],
    });
  });

  const MAIN_MEMBERS = { hokkaido: [1], honshu: range(2, 35), shikoku: range(36, 39), kyushu: range(40, 46), ryukyu: [47] };
  const MAIN_LABEL_AT = { hokkaido: 1, honshu: 20, shikoku: 39, kyushu: 43, ryukyu: 47 };
  function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }
  for (const [k, m] of Object.entries(MAIN_ISLANDS)) {
    const ids = MAIN_MEMBERS[k];
    const d = k === 'ryukyu' ? prefGeo(47).d : ids.map(id => prefGeo(id).main).join('');
    addItem('island', {
      key: 'i-' + k, kind: 'main', ref: m, jp: m.jp, rd: m.rd, en: m.en, color: m.color, prefs: ids,
      d, pieceD: d, pieceBox: boxOfRings(parseRings(d)), anchor: prefGeo(MAIN_LABEL_AT[k]).anchor,
      rounds: ['main'],
    });
  }
  ISLANDS.forEach((isl, n) => {
    const inset = insetFor(isl.pref, isl.lon, isl.lat);
    const pt = project(isl.lon, isl.lat, inset);
    const rings = parseRings(prefGeo(isl.pref).d);
    let ring = rings.find(r => inPoly(r, pt[0], pt[1]));
    if (!ring) ring = rings.reduce((a, b) => (edgeDist(a, ...pt) < edgeDist(b, ...pt) ? a : b));
    const d = 'M' + ring.map(p => p.join(',')).join('L') + 'Z';
    const box = boxOfRings([ring]);
    isl.inside = inPoly(ring, pt[0], pt[1]);
    addItem('island', {
      key: 'i' + n, kind: 'small', ref: isl, jp: isl.jp, rd: isl.rd, en: isl.en,
      color: PREFECTURES[isl.pref - 1].color, d, pieceD: d, pieceBox: box,
      focus: [box[0] - 6, box[1] - 6, box[2] + 12, box[3] + 12],
      anchor: isl.inside ? pt : poleOf(ring), marker: true,
      rounds: ['more'],
    });
  });

  const ALL_JAPAN = { jp: '全|国', rd: 'ぜん|こく' };
  const ROUNDS = {
    pref: [{ id: 'all', ...ALL_JAPAN, en: 'All Japan' }, ...REGIONS.map((r, i) => ({ id: 'r' + i, jp: r.jp, rd: r.rd, en: r.en }))],
    region: [{ id: 'all', ...ALL_JAPAN, en: 'All 8 regions' }],
    island: [{ id: 'main', jp: '主|な|島', rd: 'おも|な|しま', en: 'Main islands' }, { id: 'more', jp: '島|々', rd: 'しま|じま', en: 'More islands' }],
  };
  const MODE_NAMES = { pref: 'prefectures', region: 'regions', island: 'islands' };

  // ====================================================================================
  // State (saved in localStorage)
  // ====================================================================================
  const STORE = 'chizu-puzzle:v1';
  const defaults = () => ({
    mode: 'pref',
    round: { pref: 'all', region: 'all', island: 'main' },
    settings: { furigana: 'full', pieces: 'shape', names: true, speak: true },
    placed: { pref: [], region: [], island: [] },
    stats: {},
    seenWelcome: false,
  });
  let state = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && typeof saved === 'object') {
      const d = defaults();
      state = {
        ...d, ...saved,
        round: { ...d.round, ...(saved.round || {}) },
        settings: { ...d.settings, ...(saved.settings || {}) },
        placed: { ...d.placed, ...(saved.placed || {}) },
        stats: saved.stats && typeof saved.stats === 'object' ? saved.stats : {},
      };
    }
  } catch { /* corrupt or unavailable storage: start fresh */ }
  if (!ITEMS[state.mode]) state.mode = 'pref';
  for (const m in ROUNDS) if (!ROUNDS[m].some(r => r.id === state.round[m])) state.round[m] = ROUNDS[m][0].id;
  if (!['full', 'noen', 'kanji'].includes(state.settings.furigana)) state.settings.furigana = 'full';
  if (!['shape', 'name'].includes(state.settings.pieces)) state.settings.pieces = 'shape';
  const placed = {};
  for (const m in ITEMS) {
    const valid = new Set(ITEMS[m].map(i => i.key));
    placed[m] = new Set((Array.isArray(state.placed[m]) ? state.placed[m] : []).filter(k => valid.has(k)));
  }
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 150);
  }
  function saveNow() {
    clearTimeout(saveTimer);
    for (const m in placed) state.placed[m] = [...placed[m]];
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode or full */ }
  }

  const mode = () => state.mode;
  const roundId = () => state.round[mode()];
  const roundInfo = () => ROUNDS[mode()].find(r => r.id === roundId());
  const roundItems = (m = mode(), r = state.round[m]) => ITEMS[m].filter(i => i.rounds.includes(r));
  const remaining = () => roundItems().filter(i => !placed[mode()].has(i.key));
  const isPlaced = item => placed[item.mode].has(item.key);
  function stats(m = mode(), r = roundId()) {
    const k = m + ':' + r;
    const s = state.stats[k];
    if (!s || typeof s !== 'object') state.stats[k] = freshStats(null);
    else if (!Array.isArray(s.missed)) s.missed = [];
    return state.stats[k];
  }
  function freshStats(best) { return { t: 0, miss: 0, hints: 0, missed: [], running: false, review: false, best }; }

  // ====================================================================================
  // Map: build the SVG layers
  // ====================================================================================
  const svg = $('map');
  const board = svg.parentElement;
  svgEl('path', { class: 'coast', d: GEO.coast }, svg);
  const gFrames = svgEl('g', { class: 'frames' }, svg);
  for (const k in GEO.insets) {
    const [x, y, w, h] = GEO.insets[k].frame;
    svgEl('rect', { class: 'frame', x, y, width: w, height: h, rx: 3 }, gFrames);
  }
  const gBase = svgEl('g', { class: 'base' }, svg);
  for (const p of PREFECTURES) svgEl('path', { d: prefGeo(p.id).d, 'fill-rule': 'evenodd' }, gBase);
  const gTargets = svgEl('g', { class: 'targets' }, svg);
  svgEl('path', { class: 'borders', d: GEO.regionBorders }, svg);
  const gMarkers = svgEl('g', { class: 'markers' }, svg);
  const gFx = svgEl('g', { class: 'fx' }, svg);
  const hoverPath = svgEl('path', { class: 'hover', 'fill-rule': 'evenodd', visibility: 'hidden' }, gFx);
  const gSeas = svgEl('g', { class: 'seas' }, svg);
  const gNames = svgEl('g', { class: 'names' }, svg);
  const targetNodes = new Map();

  function renderTargets() {
    gTargets.replaceChildren();
    targetNodes.clear();
    for (const item of ITEMS[mode()]) {
      const n = svgEl('path', { class: 'target', d: item.d, 'fill-rule': 'evenodd', role: 'button' }, gTargets);
      n.dataset.key = item.key;
      n.style.setProperty('--c', item.color);
      targetNodes.set(item.key, n);
    }
  }

  function refreshMap() {
    const inRound = new Set(roundItems().map(i => i.key));
    let blank = 0;
    for (const item of ITEMS[mode()]) {
      const n = targetNodes.get(item.key);
      const done = isPlaced(item);
      n.classList.toggle('placed', done);
      n.classList.toggle('out', !inRound.has(item.key) && !done);
      if (inRound.has(item.key) || done) n.setAttribute('tabindex', '0'); else n.removeAttribute('tabindex');
      n.setAttribute('aria-label', done ? `${item.en}, ${plain(item.jp)} (${plain(item.rd)})` : `Empty outline ${++blank}`);
    }
    // Small islands are tiny: ring the ones still to place so they can be found and hit.
    gMarkers.replaceChildren();
    for (const item of roundItems()) {
      if (item.marker && !isPlaced(item)) {
        const c = svgEl('circle', { cx: item.anchor[0], cy: item.anchor[1], r: 10 / cam.s }, gMarkers);
        c.dataset.key = item.key;
      }
    }
    scheduleLabels();
  }

  // ====================================================================================
  // Camera
  // ====================================================================================
  const cam = { x: 0, y: 0, s: 1, fitted: true };
  let W = 1, H = 1, tween = 0;
  const fitScale = (box, pad = 16) => Math.min((W - 2 * pad) / box[2], (H - 2 * pad) / box[3]);
  const minS = () => fitScale(GEO.bounds, 8) * 0.75;
  const maxS = () => fitScale(GEO.bounds, 8) * 24;
  function measure() { W = Math.max(1, board.clientWidth); H = Math.max(1, board.clientHeight); } // the SVG fills the board
  function applyCam() {
    cam.s = clamp(cam.s, minS(), maxS());
    const [bx, by, bw, bh] = GEO.bounds;
    cam.x = clamp(cam.x, bx, bx + bw);
    cam.y = clamp(cam.y, by, by + bh);
    svg.setAttribute('viewBox', `${cam.x - W / 2 / cam.s} ${cam.y - H / 2 / cam.s} ${W / cam.s} ${H / cam.s}`);
    if (cam.s !== labelScale) scheduleLabels();
    $('zoomIn').disabled = cam.s >= maxS() * 0.999;
    $('zoomOut').disabled = cam.s <= minS() * 1.001;
  }
  function cancelTween() { if (tween) cancelAnimationFrame(tween); tween = 0; }
  function animateTo(x, y, s, animate = true) {
    cancelTween();
    s = clamp(s, minS(), maxS());
    if (!animate || reduceMotion.matches) { cam.x = x; cam.y = y; cam.s = s; applyCam(); return; }
    const from = { x: cam.x, y: cam.y, s: cam.s }, t0 = now(), dur = 450;
    const step = t => {
      const k = clamp((t - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
      cam.s = from.s * Math.pow(s / from.s, e);
      cam.x = from.x + (x - from.x) * e;
      cam.y = from.y + (y - from.y) * e;
      applyCam();
      tween = k < 1 ? requestAnimationFrame(step) : 0;
    };
    tween = requestAnimationFrame(step);
  }
  function fitBox(box, animate = true, pad = 16) {
    animateTo(box[0] + box[2] / 2, box[1] + box[3] / 2, fitScale(box, pad), animate);
  }
  function roundBox() {
    if (roundId() === 'all' || mode() === 'island') return GEO.bounds;
    return unionBox(roundItems().map(i => i.focus));
  }
  function fitRound(animate = true) {
    fitBox(roundBox(), animate, STRIP.matches ? 10 : 18);
    cam.fitted = true;
  }
  function svgRect() { return svg.getBoundingClientRect(); }
  function toMap(cx, cy) {
    const r = svgRect();
    return [cam.x + (cx - r.left - r.width / 2) / cam.s, cam.y + (cy - r.top - r.height / 2) / cam.s];
  }
  function zoomAt(factor, cx, cy, animate = false) {
    const r = svgRect();
    if (cx === undefined) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const [mx, my] = toMap(cx, cy);
    const s = clamp(cam.s * factor, minS(), maxS());
    const ox = (cx - r.left - r.width / 2) / s, oy = (cy - r.top - r.height / 2) / s;
    animateTo(mx - ox, my - oy, s, animate);
    cam.fitted = false;
  }

  // ====================================================================================
  // Labels on the map (names, seas, inset captions). Laid out in screen pixels whenever
  // the zoom changes; panning only moves the viewBox.
  // ====================================================================================
  const measureCtx = document.createElement('canvas').getContext('2d');
  const JPFONT = getComputedStyle(document.documentElement).getPropertyValue('--jp') || 'sans-serif';
  const widthCache = new Map();
  function textWidth(text, px, weight = 700) {
    const k = weight + '|' + px + '|' + text;
    if (!widthCache.has(k)) { measureCtx.font = `${weight} ${px}px ${JPFONT}`; widthCache.set(k, measureCtx.measureText(text).width); }
    return widthCache.get(k);
  }
  let labelScale = 0, labelFrame = 0, lastPlacedKey = null;
  function scheduleLabels() {
    if (!labelFrame) labelFrame = requestAnimationFrame(() => { labelFrame = 0; drawLabels(); });
  }
  function drawLabels() {
    labelScale = cam.s;
    const s = cam.s, showRd = true; // once a piece is placed the map always shows its reading, at every Japanese level
    for (const c of gMarkers.children) c.setAttribute('r', 10 / s);

    // Seas and inset captions
    const seaFrag = document.createDocumentFragment();
    const fitAll = fitScale(GEO.bounds, 8);
    for (const [jp, rd, en, lon, lat, minZoom] of SEAS) {
      if (s < fitAll * minZoom) continue;
      const [x, y] = project(lon, lat);
      const t1 = svgEl('text', { x, y: y - 2 / s, 'font-size': 8 / s, 'stroke-width': 2.5 / s }, seaFrag); t1.textContent = rd;
      const t2 = svgEl('text', { x, y: y + 11 / s, 'font-size': 13 / s, 'stroke-width': 3 / s }, seaFrag); t2.textContent = jp;
      const t3 = svgEl('text', { class: 'en', x, y: y + 23 / s, 'font-size': 9.5 / s, 'stroke-width': 2.5 / s }, seaFrag); t3.textContent = en;
    }
    for (const k in GEO.insets) {
      const [fx, fy] = GEO.insets[k].frame;
      const [jp, rd, en] = INSET_NAMES[k];
      const x = fx + 5 / s;
      const big = k !== 'minamitori';
      const t1 = svgEl('text', { class: 'cap', x, y: fy + 9 / s, 'font-size': 7 / s, 'stroke-width': 2 / s }, seaFrag); t1.textContent = rd;
      const t2 = svgEl('text', { class: 'cap', x, y: fy + 21 / s, 'font-size': 11 / s, 'stroke-width': 2.5 / s }, seaFrag); t2.textContent = jp;
      if (big) { const t3 = svgEl('text', { class: 'cap en', x, y: fy + 32 / s, 'font-size': 9 / s, 'stroke-width': 2 / s }, seaFrag); t3.textContent = en; }
    }
    gSeas.replaceChildren(seaFrag);

    // Names of placed items
    const frag = document.createDocumentFragment();
    if (state.settings.names) {
      const m = mode();
      const items = ITEMS[m].filter(isPlaced).sort((a, b) => (b.key === lastPlacedKey) - (a.key === lastPlacedKey) || b.area - a.area);
      const kjPx = m === 'region' ? 16 : m === 'island' ? 13 : 13.5, rdPx = m === 'region' ? 9.5 : 8.5;
      const occupied = [];
      for (const item of items) {
        const [ax, ay] = item.anchor;
        const kj = plain(item.jp), rd = plain(item.rd);
        const w = Math.max(textWidth(kj, kjPx), showRd ? textWidth(rd, rdPx, 500) : 0) + 6;
        const h = kjPx + (showRd ? rdPx + 2 : 0) + 2;
        const sizePx = Math.max(item.box[2], item.box[3]) * s;
        const cands = item.marker || sizePx < 14
          ? [[w / 2 + 9, 0], [-w / 2 - 9, 0], [0, -h / 2 - 9], [0, h / 2 + 9]]
          : [[0, 0], [0, -h * 0.55], [0, h * 0.55], [w * 0.4, 0], [-w * 0.4, 0]];
        let spot = null;
        for (const [dx, dy] of cands) {
          const cx = ax * s + dx, cy = ay * s + dy;
          if (occupied.every(o => Math.abs(cx - o.x) >= (w + o.w) / 2 || Math.abs(cy - o.y) >= (h + o.h) / 2)) { spot = [cx, cy]; break; }
        }
        if (!spot) continue;
        occupied.push({ x: spot[0], y: spot[1], w, h });
        const cx = spot[0] / s, top = spot[1] / s - h / 2 / s;
        const g = svgEl('g', { lang: 'ja' }, frag);
        if (showRd) {
          const r = svgEl('text', { class: 'rd', x: cx, y: top + (rdPx * 0.95) / s, 'font-size': rdPx / s, 'stroke-width': 2.4 / s }, g);
          r.textContent = rd;
        }
        const t = svgEl('text', { class: 'kj', x: cx, y: top + (h - 3) / s, 'font-size': kjPx / s, 'stroke-width': 3 / s }, g);
        t.textContent = kj;
      }
    }
    gNames.replaceChildren(frag);
  }

  // ====================================================================================
  // Hit testing
  // ====================================================================================
  const hitCtx = document.createElement('canvas').getContext('2d');
  hitCtx.lineJoin = 'round';
  function inBox(box, x, y, pad) { return x >= box[0] - pad && x <= box[0] + box[2] + pad && y >= box[1] - pad && y <= box[1] + box[3] + pad; }
  /** Is map point (x, y) on this item, allowing tolPx screen pixels of slack? */
  function hits(item, x, y, tolPx) {
    const tol = tolPx / cam.s;
    if (item.marker && Math.hypot(x - item.anchor[0], y - item.anchor[1]) * cam.s <= 10 + tolPx) return true;
    if (!inBox(item.box, x, y, tol)) return false;
    if (hitCtx.isPointInPath(item.path, x, y, 'evenodd')) return true;
    if (tolPx <= 0) return false;
    hitCtx.lineWidth = 2 * tol;
    return hitCtx.isPointInStroke(item.path, x, y);
  }
  /** The most specific item of the current mode at a point (smallest wins), or null for sea. */
  function itemAt(x, y, tolPx = 0) {
    let best = null;
    for (const item of ITEMS[mode()]) if (hits(item, x, y, 0) && (!best || item.area < best.area)) best = item;
    if (best || !tolPx) return best;
    for (const item of ITEMS[mode()]) if (hits(item, x, y, tolPx) && (!best || item.area < best.area)) best = item;
    return best;
  }

  // ====================================================================================
  // Tray of pieces
  // ====================================================================================
  const piecesEl = $('pieces');
  const orders = {};
  let selected = null;
  function shuffled(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function trayItems() {
    const k = mode() + ':' + roundId();
    const items = roundItems();
    if (!orders[k] || orders[k].length !== items.length) orders[k] = shuffled(items.map(i => i.key));
    return orders[k].map(key => BY_KEY.get(key)).filter(i => !isPlaced(i));
  }
  function pieceArt(item) {
    let [x, y, w, h] = item.pieceBox;
    // Prefecture pieces keep a hint of real size: small prefectures look small.
    const side = Math.max(w, h, item.kind === 'pref' ? 64 : 0);
    const cx = x + w / 2, cy = y + h / 2, half = side / 2 * 1.06;
    return `<svg viewBox="${cx - half} ${cy - half} ${half * 2} ${half * 2}" aria-hidden="true" focusable="false"><path d="${item.pieceD}" fill-rule="evenodd"/></svg>`;
  }
  function renderTray() {
    const q = fold($('search').value.trim());
    const items = trayItems();
    const shown = q ? items.filter(i => [i.en, plain(i.jp), plain(i.rd)].some(t => fold(t).includes(q))) : items;
    const keepX = piecesEl.scrollLeft, keepY = piecesEl.scrollTop;
    piecesEl.replaceChildren();
    piecesEl.classList.toggle('names-only', state.settings.pieces === 'name');
    for (const item of shown) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'piece';
      b.dataset.key = item.key;
      b.style.setProperty('--c', item.color);
      b.setAttribute('aria-pressed', String(item.key === selected));
      b.setAttribute('aria-label', `${item.en}, ${plain(item.jp)}, ${plain(item.rd)}`);
      b.innerHTML = `<span class="art">${state.settings.pieces === 'shape' ? pieceArt(item) : ''}</span><span class="name">${rubyOf(item)}</span><span class="en">${esc(item.en)}</span>`;
      piecesEl.append(b);
    }
    if (!items.length) {
      const st = stats();
      const next = nextRound();
      piecesEl.innerHTML = `<div class="empty"><b>${ruby('完|成', 'かん|せい')}! ${esc(roundInfo().en)} complete</b>` +
        (st.best ? `<span>Best time ${fmtTime(st.best.t)}</span>` : '') +
        `<div class="row"><button type="button" data-act="again">Play again</button>` +
        (next ? `<button type="button" class="primary" data-act="next">Next: ${ruby(next.jp, next.rd)}</button>` : '') + '</div></div>';
    } else if (!shown.length) {
      piecesEl.innerHTML = '<div class="empty">No piece matches your search.</div>';
    }
    piecesEl.scrollLeft = keepX; piecesEl.scrollTop = keepY;
    const left = items.length;
    $('left').textContent = left ? `${left} left` : '';
    $('leftMobile').textContent = left ? `${left} left` : 'Complete';
    $('trayTitle').textContent = mode() === 'pref' ? 'Prefectures' : mode() === 'region' ? 'Regions' : 'Islands';
    $('hintBtn').disabled = !left;
    $('shuffleBtn').disabled = left < 2;
  }
  piecesEl.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) { act.dataset.act === 'again' ? playAgain() : goNext(); return; }
    const b = e.target.closest('.piece');
    if (!b || now() < suppressClickUntil) return;
    select(selected === b.dataset.key ? null : b.dataset.key);
  });
  function select(key, quiet = false) {
    selected = key;
    for (const b of piecesEl.querySelectorAll('.piece')) b.setAttribute('aria-pressed', String(b.dataset.key === key));
    if (key && !quiet) {
      const item = BY_KEY.get(key);
      hideInfo();
      toast(`${STRIP.matches || matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} where ${rubyOf(item)} goes`);
      startClock();
    }
  }

  // ====================================================================================
  // Dragging pieces
  // ====================================================================================
  let pending = null, drag = null, suppressClickUntil = 0;
  piecesEl.addEventListener('pointerdown', e => {
    const b = e.target.closest('.piece');
    if (!b || drag || pending || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection; click still fires
    pending = { key: b.dataset.key, btn: b, id: e.pointerId, x0: e.clientX, y0: e.clientY, type: e.pointerType };
  });
  window.addEventListener('pointermove', e => {
    if (pending && e.pointerId === pending.id) {
      const dx = e.clientX - pending.x0, dy = e.clientY - pending.y0;
      let go;
      if (pending.type === 'mouse') go = Math.hypot(dx, dy) > 4;
      // On touch the tray scrolls along one axis; dragging starts along the other.
      else if (STRIP.matches) go = Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx);
      else go = Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy);
      if (go) startDrag(e);
      else if (Math.hypot(dx, dy) > 24) pending = null;
    }
    if (drag && e.pointerId === drag.id) moveDrag(e.clientX, e.clientY);
  }, { passive: true });
  function endPointer(e) {
    if (pending && e.pointerId === pending.id) pending = null;
    if (drag && e.pointerId === drag.id) endDrag(e.type === 'pointerup');
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  function startDrag(e) {
    const item = BY_KEY.get(pending.key);
    const btn = pending.btn;
    const type = pending.type;
    pending = null;
    if (!item) return;
    cancelTween();
    try { btn.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    btn.classList.add('held');
    document.body.classList.add('dragging');
    hideInfo();
    select(item.key, true);
    startClock();
    // The ghost shows the piece at the map's current scale, so it can be lined up with its outline.
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.style.setProperty('--c', item.color);
    let ax = 0, ay = 0;
    if (state.settings.pieces === 'shape') {
      const [bx, by, bw, bh] = item.pieceBox;
      const long = Math.max(bw, bh);
      const k = clamp(cam.s, 44 / long, Math.min(280, Math.min(innerWidth, innerHeight) * 0.6) / long);
      const w = bw * k, h = bh * k;
      ax = clamp((item.anchor[0] - bx) * k, 0, w);
      ay = clamp((item.anchor[1] - by) * k, 0, h);
      ghost.style.width = w + 'px'; ghost.style.height = h + 'px';
      ghost.innerHTML = `<svg viewBox="${bx} ${by} ${bw} ${bh}" aria-hidden="true"><path d="${item.pieceD}" fill-rule="evenodd"/></svg>`;
    }
    const label = document.createElement('div');
    label.className = 'ghost-label';
    label.style.left = ax + 'px';
    label.innerHTML = `${rubyOf(item)}<span class="en">${esc(item.en)}</span>`;
    const dot = document.createElement('div');
    dot.className = 'ghost-dot';
    dot.style.left = ax + 'px'; dot.style.top = ay + 'px';
    ghost.append(label, dot);
    document.body.append(ghost);
    drag = { item, btn, id: e.pointerId, type, ghost, ax, ay, px: 0, py: 0, armed: false, over: null, raf: 0 };
    moveDrag(e.clientX, e.clientY);
    drag.raf = requestAnimationFrame(dragLoop);
  }
  // Touch: hold the drop point above the finger so the finger doesn't hide it.
  const fingerLift = () => (drag && drag.type !== 'mouse' && drag.type !== 'pen' ? 56 : 0);
  function moveDrag(cx, cy) {
    drag.px = cx; drag.py = cy - fingerLift();
    drag.ghost.style.transform = `translate(${drag.px - drag.ax}px, ${drag.py - drag.ay}px)`;
    updateHover();
  }
  function overMap() {
    const r = svgRect();
    return drag.px >= r.left && drag.px <= r.right && drag.py >= r.top && drag.py <= r.bottom;
  }
  function updateHover() {
    let item = null;
    if (overMap()) item = itemAt(...toMap(drag.px, drag.py));
    if (item !== drag.over) {
      drag.over = item;
      if (item) { hoverPath.setAttribute('d', item.d); hoverPath.setAttribute('visibility', 'visible'); }
      else hoverPath.setAttribute('visibility', 'hidden');
    }
  }
  function dragLoop() {
    if (!drag) return;
    const r = svgRect(), m = Math.min(44, r.width / 6, r.height / 6);
    if (overMap()) {
      if (!drag.armed && drag.px > r.left + m * 1.5 && drag.px < r.right - m * 1.5 && drag.py > r.top + m * 1.5 && drag.py < r.bottom - m * 1.5) drag.armed = true;
      if (drag.armed) {
        let vx = 0, vy = 0;
        if (drag.px < r.left + m) vx = -(r.left + m - drag.px) / m;
        else if (drag.px > r.right - m) vx = (drag.px - r.right + m) / m;
        if (drag.py < r.top + m) vy = -(r.top + m - drag.py) / m;
        else if (drag.py > r.bottom - m) vy = (drag.py - r.bottom + m) / m;
        if (vx || vy) { cam.x += vx * 9 / cam.s; cam.y += vy * 9 / cam.s; cam.fitted = false; applyCam(); updateHover(); }
      }
    }
    drag.raf = requestAnimationFrame(dragLoop);
  }
  function endDrag(drop) {
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.btn.classList.remove('held');
    document.body.classList.remove('dragging');
    hoverPath.setAttribute('visibility', 'hidden');
    suppressClickUntil = now() + 400;
    const r = svgRect();
    if (drop && d.px >= r.left && d.px <= r.right && d.py >= r.top && d.py <= r.bottom) attempt(d.item, toMap(d.px, d.py), d.type, false);
    else select(null, true);
  }
  function cancelDrag() { if (drag) endDrag(false); }

  // ====================================================================================
  // Placing
  // ====================================================================================
  const CORRECT = ruby('正|解', 'せい|かい');
  const WRONG = 'ちがいます';
  function attempt(item, [x, y], type, keepSelected = true) {
    if (!item || isPlaced(item)) return;
    startClock();
    const tol = type === 'mouse' || type === 'pen' ? 8 : 14;
    if (hits(item, x, y, tol)) { place(item); return; }
    const other = itemAt(x, y, 6);
    miss(item, other, keepSelected);
  }
  function attemptOn(item, target) { // keyboard: choose a focused outline
    if (!item || isPlaced(item)) return;
    startClock();
    if (item === target) place(item); else miss(item, target);
  }
  function miss(item, other, keepSelected = true) {
    const st = stats();
    st.miss++;
    if (!st.missed.includes(item.key)) st.missed.push(item.key);
    save();
    updateStats();
    if (other) {
      const flash = svgEl('path', { class: 'wrong', d: other.d, 'fill-rule': 'evenodd' }, gFx);
      setTimeout(() => flash.remove(), 1700);
    }
    const what = other ? `that’s ${rubyOf(other)} <span class="en">${esc(other.en)}</span>` : `that’s the sea, ${ruby('海', 'うみ')}`;
    toast(`<span lang="ja">${WRONG}</span> — ${what}. Try again!`, 'bad', 2600);
    select(keepSelected ? item.key : null, true);
    hideInfo();
    if (navigator.vibrate && matchMedia('(pointer: coarse)').matches) navigator.vibrate(60);
  }
  function place(item) {
    placed[item.mode].add(item.key);
    lastPlacedKey = item.key;
    selected = null;
    save();
    const n = targetNodes.get(item.key);
    if (n) { n.classList.remove('pop'); void n.getBBox(); n.classList.add('pop'); }
    refreshMap();
    renderTray();
    renderRounds();
    updateStats();
    toast('');
    showInfo(item, true);
    if (state.settings.speak) speak(plain(item.rd));
    if (!remaining().length) finishRound();
  }

  // ====================================================================================
  // Map pointer input: pan, pinch, tap
  // ====================================================================================
  const touches = new Map();
  let gesture = null;
  svg.addEventListener('pointerdown', e => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    cancelTween();
    try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 1) gesture = { x0: e.clientX, y0: e.clientY, t0: now(), moved: false, multi: false, type: e.pointerType };
    else if (gesture) gesture.multi = true;
  });
  svg.addEventListener('pointermove', e => {
    const p = touches.get(e.pointerId);
    if (!p || !gesture) return;
    if (touches.size === 1) {
      if (!gesture.moved && Math.hypot(e.clientX - gesture.x0, e.clientY - gesture.y0) < (gesture.type === 'mouse' ? 4 : 9)) return;
      gesture.moved = true;
      svg.classList.add('panning');
      cam.x -= (e.clientX - p.x) / cam.s; cam.y -= (e.clientY - p.y) / cam.s;
      p.x = e.clientX; p.y = e.clientY;
      cam.fitted = false;
      applyCam();
    } else if (touches.size === 2) {
      const other = [...touches.values()].find(t => t !== p);
      const r = svgRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const m0 = [(p.x + other.x) / 2, (p.y + other.y) / 2], d0 = Math.hypot(p.x - other.x, p.y - other.y);
      p.x = e.clientX; p.y = e.clientY;
      const m1 = [(p.x + other.x) / 2, (p.y + other.y) / 2], d1 = Math.hypot(p.x - other.x, p.y - other.y);
      const mx = cam.x + (m0[0] - cx) / cam.s, my = cam.y + (m0[1] - cy) / cam.s;
      cam.s = clamp(cam.s * d1 / Math.max(d0, 1), minS(), maxS());
      cam.x = mx - (m1[0] - cx) / cam.s; cam.y = my - (m1[1] - cy) / cam.s;
      gesture.moved = true;
      cam.fitted = false;
      applyCam();
    }
  });
  function endMapPointer(e) {
    if (!touches.has(e.pointerId)) return;
    touches.delete(e.pointerId);
    const g = gesture;
    if (e.type === 'pointerup' && g && !touches.size && !g.moved && !g.multi && now() - g.t0 < 800) mapTap(e.clientX, e.clientY, e.pointerType);
    if (!touches.size) { gesture = null; svg.classList.remove('panning'); }
  }
  svg.addEventListener('pointerup', endMapPointer);
  svg.addEventListener('pointercancel', endMapPointer);
  svg.addEventListener('lostpointercapture', endMapPointer);
  function mapTap(cx, cy, type) {
    const pt = toMap(cx, cy);
    if (selected) { attempt(BY_KEY.get(selected), pt, type); return; }
    const item = itemAt(...pt, type === 'mouse' ? 0 : 6);
    if (item && isPlaced(item)) showInfo(item);
    else if (item) toast('Pick a piece first, then drop it here.');
    else hideInfo();
  }
  svg.addEventListener('dblclick', e => { if (!selected) zoomAt(2, e.clientX, e.clientY, true); });
  svg.addEventListener('wheel', e => {
    e.preventDefault();
    cancelTween();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    // Mouse wheels scroll in big whole steps; trackpads in small ones. Wheels and pinches zoom, trackpad swipes pan.
    const wheel = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || e.metaKey || wheel) zoomAt(Math.exp(clamp(-dy * (e.ctrlKey ? 0.01 : 0.0022), -0.5, 0.5)), e.clientX, e.clientY);
    else { cam.x += dx / cam.s; cam.y += dy / cam.s; cam.fitted = false; applyCam(); }
  }, { passive: false });
  // Keep iOS Safari from zooming the whole page when pinching the map.
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => { if (e.target.closest && e.target.closest('#map')) e.preventDefault(); });

  // Keyboard: tab to an outline, Enter to drop the selected piece there.
  gTargets.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const item = BY_KEY.get(e.target.dataset.key);
    if (!item) return;
    e.preventDefault();
    if (selected) attemptOn(BY_KEY.get(selected), item);
    else if (isPlaced(item)) showInfo(item);
    else toast('Choose a piece first (Tab to the pieces, then Enter).');
  });
  gTargets.addEventListener('focusin', e => {
    const item = BY_KEY.get(e.target.dataset && e.target.dataset.key);
    if (!item) return;
    const [x, y] = item.anchor, vw = W / cam.s, vh = H / cam.s;
    if (Math.abs(x - cam.x) > vw * 0.4 || Math.abs(y - cam.y) > vh * 0.4) animateTo(x, y, cam.s);
  });
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (drag) cancelDrag(); else if (selected) { select(null); toast(''); } else hideInfo();
      return;
    }
    if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = 80 / cam.s;
    const k = e.key;
    if (k === '+' || k === '=') zoomAt(1.5, undefined, undefined, true);
    else if (k === '-' || k === '_') zoomAt(1 / 1.5, undefined, undefined, true);
    else if (k === '0') fitRound();
    else if (k === 'h' || k === 'H') hint();
    else if (k.startsWith('Arrow') && !e.target.closest('.piece, .rounds, .modes')) {
      e.preventDefault();
      animateTo(cam.x + (k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0), cam.y + (k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0), cam.s);
      cam.fitted = false;
    } else return;
  });

  $('zoomIn').onclick = () => zoomAt(1.6, undefined, undefined, true);
  $('zoomOut').onclick = () => zoomAt(1 / 1.6, undefined, undefined, true);
  $('zoomFit').onclick = () => fitRound();

  // ====================================================================================
  // Hint, shuffle, search
  // ====================================================================================
  function hint() {
    let item = selected && BY_KEY.get(selected);
    if (!item || isPlaced(item)) item = trayItems()[0];
    if (!item) return;
    select(item.key, true);
    startClock();
    const st = stats();
    st.hints++;
    if (!st.missed.includes(item.key)) st.missed.push(item.key);
    save();
    updateStats();
    // Make sure the outline is on screen and big enough to notice.
    const f = item.focus;
    const visible = inBox([cam.x - W / 2 / cam.s, cam.y - H / 2 / cam.s, W / cam.s, H / cam.s], f[0] + f[2] / 2, f[1] + f[3] / 2, -20 / cam.s);
    const want = Math.min(W, H) * 0.22 / Math.max(f[2], f[3], 1);
    if (!visible || cam.s < want) animateTo(f[0] + f[2] / 2, f[1] + f[3] / 2, Math.max(cam.s, Math.min(want, fitScale(f, 40))));
    hideInfo();
    for (const old of gFx.querySelectorAll('.hint')) old.remove();
    const h = svgEl('path', { class: 'hint', d: item.d, 'fill-rule': 'evenodd' }, gFx);
    setTimeout(() => h.remove(), 3000);
    toast(`Hint: ${rubyOf(item)} is flashing on the map`, '', 2600);
  }
  $('hintBtn').onclick = hint;
  $('shuffleBtn').onclick = () => { delete orders[mode() + ':' + roundId()]; renderTray(); piecesEl.scrollTo(0, 0); };
  $('search').addEventListener('input', renderTray);

  // ====================================================================================
  // Rounds, modes, clock, results
  // ====================================================================================
  const roundsEl = $('rounds');
  function renderRounds() {
    const list = ROUNDS[mode()];
    roundsEl.hidden = list.length < 2;
    roundsEl.replaceChildren();
    for (const r of list) {
      const items = roundItems(mode(), r.id);
      const n = items.filter(isPlaced).length;
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(r.id === roundId()));
      b.dataset.round = r.id;
      b.className = n === items.length ? 'done' : '';
      const best = state.stats[mode() + ':' + r.id] && state.stats[mode() + ':' + r.id].best;
      b.title = `${r.en}: ${n} of ${items.length} placed` + (best ? ` · best ${fmtTime(best.t)}` : '');
      b.innerHTML = `<span class="jp">${ruby(r.jp, r.rd)}</span><span class="count">${n}/${items.length}</span>`;
      roundsEl.append(b);
    }
    const cur = roundsEl.querySelector('[aria-selected="true"]');
    if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  roundsEl.addEventListener('click', e => {
    const b = e.target.closest('button[data-round]');
    if (b && b.dataset.round !== roundId()) setRound(b.dataset.round);
  });
  function setRound(id, animate = true) {
    state.round[mode()] = id;
    select(null, true);
    $('search').value = '';
    save();
    renderRounds();
    refreshMap();
    renderTray();
    updateStats();
    fitRound(animate);
    piecesEl.scrollTo(0, 0);
  }
  function setMode(m, animate = true) {
    if (!ITEMS[m]) return;
    cancelDrag();
    state.mode = m;
    document.body.classList.remove('mode-pref', 'mode-region', 'mode-island');
    document.body.classList.add('mode-' + m);
    for (const b of document.querySelectorAll('.modes button')) b.setAttribute('aria-selected', String(b.dataset.mode === m));
    hideInfo();
    lastPlacedKey = null;
    renderTargets();
    setRound(state.round[m], animate);
  }
  for (const b of document.querySelectorAll('.modes button')) b.addEventListener('click', () => { if (b.dataset.mode !== mode()) setMode(b.dataset.mode); });

  function nextRound() {
    const list = ROUNDS[mode()], i = list.findIndex(r => r.id === roundId());
    for (let j = i + 1; j < list.length; j++) if (roundItems(mode(), list[j].id).some(it => !isPlaced(it))) return list[j];
    return null;
  }
  function startClock() { const st = stats(); if (!st.running && remaining().length) { st.running = true; save(); } }
  let lastTick = now();
  setInterval(() => {
    const t = now(), dt = Math.min(t - lastTick, 2000);
    lastTick = t;
    const st = stats();
    if (st.running && !document.hidden && !document.querySelector('dialog[open]') && remaining().length) st.t += dt;
    updateStats();
  }, 250);
  setInterval(saveNow, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); lastTick = now(); });
  addEventListener('pagehide', saveNow);
  function updateStats() {
    const items = roundItems(), n = items.filter(isPlaced).length, st = stats();
    $('progress').textContent = `${n}/${items.length}`;
    $('misses').lastChild.textContent = st.miss;
    $('clock').textContent = fmtTime(st.t);
  }

  function finishRound() {
    const st = stats();
    st.running = false;
    const total = roundItems().length;
    const result = { t: st.t, miss: st.miss, hints: st.hints };
    let isBest = false;
    if (!st.review && (!st.best || result.t < st.best.t)) { st.best = { t: result.t, miss: result.miss }; isBest = true; }
    save();
    renderRounds();
    const r = roundInfo();
    const acc = Math.round(100 * total / (total + st.miss));
    const missed = st.missed.map(k => BY_KEY.get(k)).filter(Boolean);
    const next = nextRound();
    $('resultsBody').innerHTML =
      `<div class="dlg-head"><span></span><button class="icon close" value="close" aria-label="Close">×</button></div>` +
      `<div class="result-title">${ruby('完|成', 'かん|せい')}!<small>${esc(r.en)}${st.review ? ' (practice)' : ''} · ${ruby(r.jp, r.rd)}</small></div>` +
      `<div class="scores"><div class="score"><b>${fmtTime(result.t)}</b><span>time</span></div>` +
      `<div class="score"><b>${result.miss}</b><span>mistakes</span></div>` +
      `<div class="score"><b>${result.hints}</b><span>hints</span></div>` +
      `<div class="score"><b>${acc}%</b><span>accuracy</span></div></div>` +
      (st.best && !st.review ? `<p class="best ${isBest ? 'new' : ''}">${isBest ? '★ New best time!' : 'Best time ' + fmtTime(st.best.t)}</p>` : '') +
      (missed.length ? `<div class="missed"><h3>To practise (${missed.length})</h3><div class="chips">${missed.map(i => `<span class="chip">${rubyOf(i)} <span class="en">${esc(i.en)}</span></span>`).join('')}</div></div>` :
        '<p class="best new">Perfect round: no mistakes, no hints.</p>') +
      `<div class="result-actions">` +
      (missed.length ? `<button type="button" data-act="practice" class="primary">Practise these ${missed.length}</button>` : '') +
      `<button type="button" data-act="again">Play again</button>` +
      (next ? `<button type="button" data-act="next" ${missed.length ? '' : 'class="primary"'}>Next: ${ruby(next.jp, next.rd)}</button>` : '') +
      `</div>`;
    setTimeout(() => { if (!remaining().length && !$('results').open) $('results').showModal(); }, 900);
  }
  $('resultsBody').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    $('results').close();
    if (b.dataset.act === 'practice') practiceMissed();
    else if (b.dataset.act === 'again') playAgain();
    else goNext();
  });
  function resetRoundItems(keys, review) {
    for (const k of keys) placed[mode()].delete(k);
    const st = stats();
    state.stats[mode() + ':' + roundId()] = { ...freshStats(st.best), review };
    delete orders[mode() + ':' + roundId()];
    lastPlacedKey = null;
    hideInfo();
    save();
    setRound(roundId());
  }
  function playAgain() { resetRoundItems(roundItems().map(i => i.key), false); }
  function practiceMissed() { resetRoundItems(stats().missed.slice(), true); }
  function goNext() { const n = nextRound(); if (n) setRound(n.id); }

  // ====================================================================================
  // Info card
  // ====================================================================================
  const info = $('info');
  const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 8.8a4.5 4.5 0 0 1 0 6.4M18.3 6a8.4 8.4 0 0 1 0 12"/></svg>';
  function showInfo(item, justPlaced = false) {
    const say = plain(item.rd);
    const title = (justPlaced ? `<span class="badge">${CORRECT}!</span>` : '') + `<span class="big">${rubyOf(item)}</span>`;
    let sub = esc(item.en), body = '', note = '';
    const fact = (kJp, kRd, kEn, value) => `<div class="fact"><span class="k">${ruby(kJp, kRd)} ${kEn}</span><span class="v">${value}</span></div>`;
    if (item.kind === 'pref') {
      const p = item.ref, r = REGIONS[p.region], isl = MAIN_ISLANDS[p.island];
      const office = p.id === 1 ? ['道|庁', 'どう|ちょう'] : p.id === 13 ? ['都|庁', 'と|ちょう'] : p.id === 26 || p.id === 27 ? ['府|庁', 'ふ|ちょう'] : ['県|庁', 'けん|ちょう'];
      sub = esc(p.en) + (p.id === 13 ? ' Metropolis' : p.id === 1 ? '' : ' Prefecture');
      body = `<div class="facts">` +
        fact('地|方', 'ち|ほう', 'Region', `${ruby(r.jp, r.rd)}<span class="en">${esc(r.en)}</span>`) +
        fact('島', 'しま', 'Island', `${ruby(isl.jp, isl.rd)}<span class="en">${esc(isl.en)}</span>`) +
        fact(office[0] + '|所|在|地', office[1] + '|しょ|ざい|ち', 'Capital', `${ruby(p.capJp, p.capRd)}<span class="en">${esc(p.capEn)}</span>`) +
        `</div>`;
      const islands = ISLANDS.filter(i => i.pref === p.id);
      if (islands.length) body += `<div class="note">Islands: <span class="chips">${islands.map(i => `<span class="chip">${ruby(i.jp, i.rd)} <span class="en">${esc(i.en)}</span></span>`).join('')}</span></div>`;
      if (PREF_NOTES[p.id]) note = PREF_NOTES[p.id];
    } else if (item.kind === 'region') {
      sub = esc(item.en) + ' region';
      body = `<div class="note">${item.members.length} prefecture${item.members.length > 1 ? 's' : ''}: <span class="chips">${item.members.map(p => `<span class="chip">${ruby(p.jp, p.rd)} <span class="en">${esc(p.en)}</span></span>`).join('')}</span></div>`;
    } else if (item.kind === 'main') {
      const prefs = item.prefs.map(id => PREFECTURES[id - 1]);
      body = item.prefs.length > 12
        ? `<div class="note">Japan’s largest island, home to ${prefs.length} of the 47 prefectures, including ${ruby('東|京|都', 'とう|きょう|と')}.</div>`
        : `<div class="note">${prefs.length === 1 ? 'Prefecture' : 'Prefectures'}: <span class="chips">${prefs.map(p => `<span class="chip">${ruby(p.jp, p.rd)} <span class="en">${esc(p.en)}</span></span>`).join('')}</span></div>`;
      if (item.key === 'i-ryukyu') note = 'The Ryukyu Islands make up Okinawa Prefecture. The Amami Islands to the north belong to Kagoshima.';
    } else {
      const isl = item.ref, p = PREFECTURES[isl.pref - 1];
      body = `<div class="facts">` + fact('都|道|府|県', 'と|どう|ふ|けん', 'Prefecture', `${ruby(p.jp, p.rd)}<span class="en">${esc(p.en)}</span>`) +
        (isl.area ? fact('面|積', 'めん|せき', 'Area', `${isl.area.toLocaleString('en-US', { minimumFractionDigits: 2 })} km²`) : '') + `</div>`;
      if (isl.note) note = ISLAND_NOTES[isl.note];
    }
    info.innerHTML = `<div class="info-head"><div class="info-title">${title}<span class="sub">${sub}</span></div>` +
      (canSpeak() ? `<button type="button" class="icon" data-say="${esc(say)}" aria-label="Say ${esc(say)}" title="Listen">${SPEAKER}</button>` : '') +
      `<button type="button" class="icon close" aria-label="Close">×</button></div>${body}` + (note ? `<p class="note">${esc(note)}</p>` : '');
    info.hidden = false;
  }
  function hideInfo() { info.hidden = true; }
  info.addEventListener('click', e => {
    const s = e.target.closest('[data-say]');
    if (s) speak(s.dataset.say);
    if (e.target.closest('.close')) hideInfo();
  });
  function showWelcome() {
    info.innerHTML = `<div class="info-head"><div class="info-title welcome"><b><span lang="ja">ようこそ</span>! Welcome</b>` +
      `<p>Drag each piece onto its place on the map${STRIP.matches ? ' (pull it up out of the strip)' : ''}, or tap a piece and then tap the map. ` +
      `Try a single region first using the buttons above the map.</p></div><button type="button" class="icon close" aria-label="Close">×</button></div>`;
    info.hidden = false;
    state.seenWelcome = true;
    save();
  }

  // ====================================================================================
  // Toast
  // ====================================================================================
  const toastEl = $('toast');
  let toastTimer = 0;
  function toast(html, kind = '', ms = 2200) {
    clearTimeout(toastTimer);
    if (!html) { toastEl.classList.remove('show'); return; }
    toastEl.innerHTML = html;
    toastEl.className = 'show ' + kind;
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
  }

  // ====================================================================================
  // Speech (Japanese text-to-speech, if the device has a Japanese voice)
  // ====================================================================================
  let jaVoice = null;
  const canSpeak = () => !!jaVoice;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const voices = speechSynthesis.getVoices();
    jaVoice = voices.find(v => /^ja([-_]|$)/i.test(v.lang) && v.localService) || voices.find(v => /^ja([-_]|$)/i.test(v.lang)) || null;
    $('speakRow').hidden = !jaVoice;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener('voiceschanged', pickVoice); }
  else $('speakRow').hidden = true;
  function speak(text) {
    if (!jaVoice) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP'; u.voice = jaVoice; u.rate = 0.9;
    speechSynthesis.speak(u);
  }

  // ====================================================================================
  // Settings & help dialogs
  // ====================================================================================
  const settingsForm = $('settings').querySelector('form');
  function applySettings() {
    const s = state.settings;
    document.body.classList.remove('furi-full', 'furi-noen', 'furi-kanji');
    document.body.classList.add('furi-' + s.furigana);
  }
  function syncSettingsForm() {
    const s = state.settings;
    settingsForm.furigana.value = s.furigana;
    settingsForm.pieces.value = s.pieces;
    settingsForm.names.checked = s.names;
    settingsForm.speak.checked = s.speak;
  }
  $('settingsBtn').onclick = () => { syncSettingsForm(); $('settings').showModal(); };
  settingsForm.addEventListener('change', () => {
    const s = state.settings;
    if (['full', 'noen', 'kanji'].includes(settingsForm.furigana.value)) s.furigana = settingsForm.furigana.value;
    if (['shape', 'name'].includes(settingsForm.pieces.value)) s.pieces = settingsForm.pieces.value;
    s.names = settingsForm.names.checked;
    s.speak = settingsForm.speak.checked;
    save();
    applySettings();
    renderTray();
    scheduleLabels();
  });
  $('resetMode').onclick = () => {
    if (!confirm(`Clear your progress in ${MODE_NAMES[mode()]}? Best times are kept.`)) return;
    placed[mode()].clear();
    for (const r of ROUNDS[mode()]) { const k = mode() + ':' + r.id; state.stats[k] = freshStats(state.stats[k] && state.stats[k].best || null); }
    save();
    $('settings').close();
    setMode(mode());
  };
  $('resetAll').onclick = () => {
    if (!confirm('Clear all progress and best times in every mode?')) return;
    const keep = state.settings;
    state = defaults();
    state.settings = keep;
    state.seenWelcome = true;
    for (const m in placed) placed[m].clear();
    saveNow();
    $('settings').close();
    setMode('pref');
  };
  $('helpBtn').onclick = () => $('help').showModal();
  // Close dialogs by clicking the backdrop
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', e => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
  }

  // ====================================================================================
  // Start
  // ====================================================================================
  applySettings();
  syncSettingsForm();
  measure();
  setMode(state.mode, false);
  if (!state.seenWelcome) showWelcome();
  new ResizeObserver(() => {
    const w = W, h = H;
    measure();
    if (w === W && h === H) return;
    if (cam.fitted) fitRound(false); else applyCam();
    scheduleLabels();
  }).observe(board);
  STRIP.addEventListener('change', () => { cancelDrag(); renderTray(); });

  // Expose a tiny hook for automated tests.
  window.__mapLab = { ITEMS, BY_KEY, cam, hits, itemAt, place: k => place(BY_KEY.get(k)), state: () => state, placed, toMap, setMode, setRound, project };
})();
