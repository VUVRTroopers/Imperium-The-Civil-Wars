/* Deterministic map builder: rasterises coastlines, grows provinces and sea zones,
   derives adjacency, label anchors, distance fields and relief. Pure integer/IEEE maths only,
   so every browser produces the identical board. */
(function (root) {
  'use strict';
  const G = root.IMP_GEO;

  function buildMap(onProgress) {
    const W = G.W, H = G.H, N = W * H;
    const prog = onProgress || function () {};
    const px = (lon, lat) => [(lon - G.LON0) / (G.LON1 - G.LON0) * W, (G.LAT1 - lat) / (G.LAT1 - G.LAT0) * H];
    const toLonLat = (x, y) => [G.LON0 + x / W * (G.LON1 - G.LON0), G.LAT1 - y / H * (G.LAT1 - G.LAT0)];

    // ---------- land mask ----------
    const land = new Uint8Array(N).fill(1);
    function fillPoly(poly, val) {
      const P = poly.map(p => px(p[0], p[1]));
      const n = P.length;
      let minY = Infinity, maxY = -Infinity;
      for (const p of P) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
      const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(H - 1, Math.ceil(maxY));
      const xs = [];
      for (let y = y0; y <= y1; y++) {
        const cy = y + 0.5; xs.length = 0;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const a = P[i], b = P[j];
          if ((a[1] > cy) !== (b[1] > cy)) xs.push(a[0] + (cy - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = Math.max(0, Math.ceil(xs[k] - 0.5)), xb = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
          for (let x = xa; x <= xb; x++) land[y * W + x] = val;
        }
      }
    }
    for (const w of G.waters) fillPoly(w, 0);
    for (const isl of G.islands) fillPoly(isl, 1);
    prog(0.1);

    // ---------- value noise (hash based, deterministic) ----------
    function hash(ix, iy) {
      let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h = h ^ (h >>> 16);
      return (h >>> 0) / 4294967296;
    }
    function vnoise(x, y) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
    function fbm(x, y) { return 0.55 * vnoise(x, y) + 0.3 * vnoise(x * 2.03 + 17, y * 2.03 + 9) + 0.15 * vnoise(x * 4.1 + 31, y * 4.1 + 5); }

    // ---------- regions ----------
    const regions = [];
    const byId = {};
    G.lands.forEach(l => { const r = { idx: regions.length + 1, id: l.id, name: l.name, type: 'land', kind: l.kind || (l.house ? 'capital' : 'normal'), house: l.house || null, seeds: l.seeds }; regions.push(r); byId[r.id] = r; });
    G.seas.forEach(s => { const r = { idx: regions.length + 1, id: s.id, name: s.name, type: 'sea', kind: 'sea', seeds: s.seeds }; regions.push(r); byId[r.id] = r; });
    const WILD = 255;
    const ids = new Uint8Array(N); // 0 = none

    // ---------- Dial's algorithm multi-source growth ----------
    const dist = new Int32Array(N).fill(0x3fffffff);
    const NB = 64; const buckets = []; for (let i = 0; i < NB; i++) buckets.push([]);
    let pending = 0;
    function push(i, d, id) { if (d < dist[i]) { dist[i] = d; ids[i] = id; buckets[d % NB].push(i); pending++; } }
    function snap(lon, lat, wantLand) {
      const p = px(lon, lat); const x0 = Math.round(p[0]), y0 = Math.round(p[1]);
      for (let r = 0; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (!!land[y * W + x] === wantLand) return [x, y];
      }
      return null;
    }
    function seedRegion(lon, lat, id, wantLand) {
      const s = snap(lon, lat, wantLand); if (!s) return;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = s[0] + dx, y = s[1] + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = y * W + x; if (!!land[i] === wantLand) push(i, 0, id);
      }
    }
    regions.forEach(r => r.seeds.forEach(s => seedRegion(s[0], s[1], r.idx, r.type === 'land')));
    G.wild.forEach(s => seedRegion(s[0], s[1], WILD, true));
    const stepCost = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) stepCost[y * W + x] = Math.round(7 + 9 * fbm(x / 22, y / 22));
    const dirs = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [-1, 1, 14], [1, -1, 14], [-1, -1, 14]];
    let d = 0;
    while (pending > 0) {
      const b = buckets[d % NB];
      while (b.length) {
        const i = b.pop(); pending--;
        if (dist[i] !== d) continue;
        const x = i % W, y = (i / W) | 0, cls = land[i], id = ids[i];
        for (let k = 0; k < 8; k++) {
          const nx = x + dirs[k][0], ny = y + dirs[k][1];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx; if (land[j] !== cls) continue;
          const nd = d + ((dirs[k][2] * stepCost[j]) / 10 | 0);
          if (nd < dist[j]) push(j, nd, id);
        }
      }
      d++;
    }
    prog(0.45);

    // ---------- adjacency ----------
    const R = regions.length;
    const pair = new Map();
    function touch(a, b) {
      if (a === b || a === 0 || b === 0 || a === WILD || b === WILD) return;
      const k = a < b ? a * 256 + b : b * 256 + a; pair.set(k, (pair.get(k) || 0) + 1);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x + 1 < W) touch(ids[i], ids[i + 1]);
      if (y + 1 < H) touch(ids[i], ids[i + W]);
    }
    regions.forEach(r => { r.adj = []; r.area = 0; });
    for (let i = 0; i < N; i++) { const v = ids[i]; if (v && v !== WILD) regions[v - 1].area++; }
    const links = [];
    pair.forEach((cnt, k) => {
      const a = regions[(k >> 8) - 1], b = regions[(k & 255) - 1];
      const need = (a.type === 'land' && b.type === 'land') ? 4 : 3;
      if (cnt >= need) links.push([a, b]);
    });
    (G.extraLinks || [['thracia', 'bithynia']]).forEach(l => links.push([byId[l[0]], byId[l[1]]]));
    links.forEach(([a, b]) => { if (!a.adj.includes(b.id)) a.adj.push(b.id); if (!b.adj.includes(a.id)) b.adj.push(a.id); });
    regions.forEach(r => {
      r.landAdj = r.adj.filter(i => byId[i].type === 'land');
      r.seaAdj = r.adj.filter(i => byId[i].type === 'sea');
      r.coastal = r.type === 'land' && r.seaAdj.length > 0;
    });
    prog(0.55);

    // ---------- chamfer distance transform ----------
    function chamfer(isSeed) {
      const D = new Float32Array(N);
      for (let i = 0; i < N; i++) D[i] = isSeed(i) ? 0 : 1e6;
      const A = 1, B = 1.4142;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x; let v = D[i];
        if (x > 0 && D[i - 1] + A < v) v = D[i - 1] + A;
        if (y > 0) {
          if (D[i - W] + A < v) v = D[i - W] + A;
          if (x > 0 && D[i - W - 1] + B < v) v = D[i - W - 1] + B;
          if (x + 1 < W && D[i - W + 1] + B < v) v = D[i - W + 1] + B;
        }
        D[i] = v;
      }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x; let v = D[i];
        if (x + 1 < W && D[i + 1] + A < v) v = D[i + 1] + A;
        if (y + 1 < H) {
          if (D[i + W] + A < v) v = D[i + W] + A;
          if (x + 1 < W && D[i + W + 1] + B < v) v = D[i + W + 1] + B;
          if (x > 0 && D[i + W - 1] + B < v) v = D[i + W - 1] + B;
        }
        D[i] = v;
      }
      return D;
    }
    function nbDiff(i, test) {
      const x = i % W, y = (i / W) | 0;
      return (x > 0 && test(i, i - 1)) || (x + 1 < W && test(i, i + 1)) || (y > 0 && test(i, i - W)) || (y + 1 < H && test(i, i + W));
    }
    const provB = chamfer(i => nbDiff(i, (a, b) => ids[a] !== ids[b] && land[a] === land[b]));
    const coastB = chamfer(i => nbDiff(i, (a, b) => land[a] !== land[b]));
    const inner = chamfer(i => { const x = i % W, y = (i / W) | 0; return x === 0 || y === 0 || x === W - 1 || y === H - 1 || nbDiff(i, (a, b) => ids[a] !== ids[b] || land[a] !== land[b]); });
    prog(0.75);

    // anchors (pole of inaccessibility)
    const best = new Float32Array(R + 1).fill(-1), bestI = new Int32Array(R + 1);
    for (let i = 0; i < N; i++) { const v = ids[i]; if (!v || v === WILD) continue; if (inner[i] > best[v]) { best[v] = inner[i]; bestI[v] = i; } }
    regions.forEach(r => { const i = bestI[r.idx]; r.anchor = [i % W + 0.5, ((i / W) | 0) + 0.5]; r.radius = best[r.idx]; r.lonlat = toLonLat(r.anchor[0], r.anchor[1]); });

    // ---------- relief ----------
    const height = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (!land[i]) continue;
      const x = i % W, y = (i / W) | 0;
      const n = fbm(x / 30, y / 30);
      height[i] = 0.05 + Math.min(1, coastB[i] / 18) * 0.07 + n * 0.1;
    }
    const degPx = W / ((G.LON1 - G.LON0) * G.KX); // px per (lat) degree
    G.ridges.forEach(([pts, w, h]) => {
      const P = pts.map(p => px(p[0], p[1]));
      const wp = w * degPx;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      P.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
      const m = wp * 2.2;
      for (let y = Math.max(0, Math.floor(y0 - m)); y <= Math.min(H - 1, Math.ceil(y1 + m)); y++)
        for (let x = Math.max(0, Math.floor(x0 - m)); x <= Math.min(W - 1, Math.ceil(x1 + m)); x++) {
          const i = y * W + x; if (!land[i]) continue;
          let dm = Infinity;
          if (P.length === 1) dm = Math.hypot(x - P[0][0], y - P[0][1]);
          else for (let k = 0; k + 1 < P.length; k++) {
            const a = P[k], b = P[k + 1], vx = b[0] - a[0], vy = b[1] - a[1];
            let t = ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy); t = t < 0 ? 0 : t > 1 ? 1 : t;
            const dd = Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t); if (dd < dm) dm = dd;
          }
          const q = dm / wp; if (q > 2.2) continue;
          const rug = 0.55 + 0.45 * fbm(x / 7, y / 7);
          const v = 0.1 + h * Math.exp(-q * q * 1.6) * rug;
          if (v > height[i]) height[i] = Math.min(1, v);
        }
    });
    prog(0.88);

    // rivers
    const river = new Uint8Array(N);
    G.rivers.forEach(pts => {
      const P = pts.map(p => px(p[0], p[1]));
      for (let k = 0; k + 1 < P.length; k++) {
        const a = P[k], b = P[k + 1]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s <= len * 2; s++) {
          const t = s / (len * 2); const wob = (fbm((a[0] + t * (b[0] - a[0])) / 6, (a[1] + t * (b[1] - a[1])) / 6) - 0.5) * 3;
          const cx = a[0] + t * (b[0] - a[0]) + wob * (b[1] - a[1]) / len, cy = a[1] + t * (b[1] - a[1]) - wob * (b[0] - a[0]) / len;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            const x = Math.round(cx) + dx, y = Math.round(cy) + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const i = y * W + x; if (!land[i]) continue;
            const dd = Math.hypot(x - cx, y - cy); const v = Math.max(0, 1 - dd / 1.6) * 255;
            if (v > river[i]) river[i] = v;
          }
        }
      }
    });

    // ---------- pack textures ----------
    const field = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) {
      field[i * 4] = Math.min(255, provB[i] * 16);
      const sd = land[i] ? coastB[i] : -coastB[i];
      field[i * 4 + 1] = Math.max(0, Math.min(255, 128 + sd * 4));
      field[i * 4 + 2] = land[i] ? Math.max(1, Math.round(height[i] * 255)) : 0;
      field[i * 4 + 3] = river[i];
    }
    prog(1);
    return { W, H, ids, land, regions, byId, field, WILD, px, toLonLat, inner };
  }

  root.IMP_buildMap = buildMap;
})(typeof window !== 'undefined' ? window : globalThis);
