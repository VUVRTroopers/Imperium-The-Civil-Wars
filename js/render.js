/* Imperium — WebGL board (three.js). Terrain shader, cities, army pieces, fleets, particles,
   camera, picking and the HTML overlay of labels, badges and markers. */
(function (root) {
  'use strict';
  const THREE = root.THREE;
  const IC = root.IMP_ICONS;
  const Bd = {};
  let renderer, scene, camera, map, W, H, ov, canvas;
  let terrainMat, infoTex, infoData, idTex, fieldTex;
  const HS = 24;            // relief height scale (map pixels)
  const PS = 1.45;          // board-piece scale
  const INFO_ROWS = 8;
  let tNow = 0, lastT = 0, running = true, needOverlay = true;
  const R = () => root.IMP_RULES;

  // ------------------------------------------------------------------ geometry helpers
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  function mergeParts(parts) {
    let n = 0;
    const gs = parts.map(p => { const g = p.g.index ? p.g.toNonIndexed() : p.g.clone(); g.applyMatrix4(p.m); n += g.attributes.position.count; return g; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    gs.forEach((g, i) => {
      const cnt = g.attributes.position.count, c = parts[i].c;
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      for (let k = 0; k < cnt; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; }
      o += cnt; g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
  function M4(x, y, z, rx, ry, rz, sx, sy, sz) {
    const m = new THREE.Matrix4();
    m.compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), V3(sx || 1, sy || 1, sz || 1));
    return m;
  }
  const C = s => new THREE.Color(s);
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 12), cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
    cone4: new THREE.ConeGeometry(1, 1, 4), cone: new THREE.ConeGeometry(1, 1, 10), sph: new THREE.SphereGeometry(1, 10, 8), prism: new THREE.CylinderGeometry(1, 1, 1, 3)
  };
  const COL = { gold: C('#d9ad3c'), wood: C('#5a3b22'), skin: C('#d9a57a'), marble: C('#efe7d6'), stucco: C('#e6d7bb'), roof: C('#b4532a'), roof2: C('#9c4524'), stone: C('#b9ab92'), dark: C('#2b2420'), iron: C('#8b8d90'), white: C('#f4efe4') };
  const shade = (c, k) => c.clone().multiplyScalar(k);

  // ------------------------------------------------------------------ init
  Bd.init = function (cv, mp, overlayEl) {
    canvas = cv; map = mp; W = mp.W; H = mp.H; ov = overlayEl;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x071b26, 1);
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x071b26, 1800, 3600);
    camera = new THREE.PerspectiveCamera(34, 1, 4, 6000);
    scene.add(new THREE.HemisphereLight(0xfff4dc, 0x3a4a3a, 0.75));
    const sun = new THREE.DirectionalLight(0xfff1d6, 0.85); sun.position.set(-300, 520, -260); scene.add(sun);
    buildTerrain();
    buildOcean();
    buildParticles();
    buildWatchFort();
    selRing = new THREE.Mesh(new THREE.RingGeometry(5.4, 6.6, 48), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    selRing.rotation.x = -Math.PI / 2; selRing.visible = false; scene.add(selRing);
    buildLabels();
    initControls();
    resize();
    root.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) { lastT = performance.now(); requestAnimationFrame(loop); } });
    Bd.home(true);
    lastT = performance.now();
    requestAnimationFrame(loop);
    return renderer.capabilities.isWebGL2;
  };
  function resize() {
    const w = root.innerWidth, h = root.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); needOverlay = true;
  }

  // ------------------------------------------------------------------ terrain
  function fieldAt(px, py, ch) { // bilinear sample of a field channel (0..255)
    px = Math.max(0, Math.min(W - 1.001, px - 0.5)); py = Math.max(0, Math.min(H - 1.001, py - 0.5));
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0, F = map.field;
    const s = (x, y) => F[(y * W + x) * 4 + ch];
    return (s(x0, y0) * (1 - fx) + s(x0 + 1, y0) * fx) * (1 - fy) + (s(x0, y0 + 1) * (1 - fx) + s(x0 + 1, y0 + 1) * fx) * fy;
  }
  function landAt(px, py) { // 0..1 coast-smoothed land fraction
    const c = (fieldAt(px, py, 1) - 128) / 4; return Math.max(0, Math.min(1, c + 0.5));
  }
  function groundY(px, py) { return fieldAt(px, py, 2) / 255 * HS + 0.8 * landAt(px, py); }
  Bd.groundY = groundY;

  const VERT = `
    uniform vec2 uSize; varying vec2 vMap; varying vec3 vWorld;
    void main(){ vMap = vec2((position.x + uSize.x*0.5)/uSize.x, (position.z + uSize.y*0.5)/uSize.y);
      vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
  const NOISE = `
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
    float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return v; }`;
  const FRAG = `
    precision highp float;
    uniform sampler2D tId; uniform sampler2D tField; uniform sampler2D tInfo;
    uniform vec2 uSize; uniform float uTime; uniform vec3 uLight; uniform float uRows;
    varying vec2 vMap; varying vec3 vWorld;
    ${NOISE}
    vec4 info(float id, float row){ return texture2D(tInfo, vec2((id+0.5)/256.0, (row+0.5)/uRows)); }
    void main(){
      vec2 px = vMap*uSize;
      vec4 f = texture2D(tField, vMap);
      float id = floor(texture2D(tId, vMap).r*255.0+0.5);
      float provD = f.r*255.0/16.0;
      float coast = (f.g*255.0-128.0)/4.0;
      float h = f.b; float river = f.a;
      vec2 e = 1.0/uSize;
      float hx = texture2D(tField, vMap+vec2(e.x,0.0)).b - texture2D(tField, vMap-vec2(e.x,0.0)).b;
      float hy = texture2D(tField, vMap+vec2(0.0,e.y)).b - texture2D(tField, vMap-vec2(0.0,e.y)).b;
      vec3 n = normalize(vec3(-hx*11.0, 1.0, -hy*11.0));
      float landK = smoothstep(-0.45, 0.55, coast);
      vec4 own = info(id,0.0); vec4 hl = info(id,1.0); vec4 fl = info(id,2.0); vec4 lg = info(id,3.0); vec4 ex = info(id,4.0);
      float wild = (id > 254.5 || id < 0.5) ? 1.0 : 0.0;
      float pulse = 0.5 + 0.5*sin(uTime*4.0);
      float nn = fbm(px*0.035);
      // ---- land
      float lat = vMap.y;
      float dry = smoothstep(0.56, 0.80, lat + (nn-0.5)*0.14);
      vec3 grass = mix(vec3(0.40,0.50,0.27), vec3(0.55,0.57,0.32), nn);
      vec3 sand = mix(vec3(0.80,0.69,0.47), vec3(0.87,0.77,0.55), nn);
      vec3 col = mix(grass, sand, dry);
      col = mix(col, vec3(0.50,0.45,0.39), smoothstep(0.30, 0.56, h));
      col = mix(col, vec3(0.93,0.94,0.97), smoothstep(0.62, 0.80, h + (nn-0.5)*0.12));
      col *= 0.90 + 0.18*fbm(px*0.19);
      float diff = clamp(dot(n, normalize(uLight)), 0.0, 1.0);
      col *= 0.48 + 0.68*diff;
      float owned = own.a;
      float band = (1.0 - smoothstep(0.4, 6.0, provD)) * owned;
      col = mix(col, own.rgb, 0.30*owned);
      float stripe = step(0.5, fract((px.x + px.y)*0.16));
      vec3 bandCol = mix(own.rgb*1.05, lg.rgb, lg.a*stripe);
      col = mix(col, bandCol, 0.6*band);
      col = mix(col, vec3(0.19,0.43,0.58), river*0.9);
      if (wild > 0.5) { float g = dot(col, vec3(0.3,0.59,0.11)); col = mix(col, vec3(g)*vec3(0.80,0.76,0.70), 0.78)*0.66; col *= 0.9 + 0.1*step(0.5, fract((px.x - px.y)*0.14)); }
      col = mix(col, vec3(0.85,0.18,0.08), ex.r*(0.18 + 0.16*pulse));
      // ---- sea
      float depth = clamp(-coast/28.0, 0.0, 1.0);
      vec3 deep = vec3(0.045,0.19,0.30);
      vec3 sea = mix(vec3(0.16,0.53,0.58), deep, smoothstep(0.0, 0.9, depth));
      float w = fbm(px*0.045 + vec2(uTime*0.05, uTime*0.03));
      float w2 = fbm(px*0.12 - vec2(uTime*0.08, -uTime*0.05));
      sea *= 0.88 + 0.22*w;
      sea += pow(max(0.0, w2 - 0.56)*2.3, 3.0)*0.4;
      float foamBand = 1.0 - smoothstep(0.0, 3.2, -coast);
      sea = mix(sea, vec3(0.90,0.95,0.94), foamBand*(0.5 + 0.5*sin(-coast*2.2 + uTime*1.7 + w*8.0))*0.5);
      float dash = step(0.45, fract((px.x - px.y)*0.09));
      float sline = (1.0 - smoothstep(0.2, 0.9, provD)) * (1.0 - wild);
      sea = mix(sea, vec3(0.78,0.90,0.96), sline*dash*0.42);
      vec3 c = mix(sea, col, landK);
      // ---- overlays shared by land and sea
      float hb = 1.0 - smoothstep(0.4, 7.0, provD);
      c = mix(c, hl.rgb, hl.a*(0.20 + 0.14*pulse));
      c += hl.rgb*hl.a*hb*(0.30 + 0.25*pulse);
      c = mix(c, own.rgb*1.25 + vec3(0.18), fl.r*0.55*landK);
      c = mix(c, c*0.55, fl.g);
      c *= 1.0 + 0.14*fl.b;
      c += vec3(1.0,0.93,0.75)*fl.a*hb*(0.45+0.2*pulse);
      float line = 1.0 - smoothstep(0.25, 1.05, provD);
      c = mix(c, vec3(0.12,0.09,0.06), line*0.78*landK);
      c *= 1.0 - 0.32*(1.0 - smoothstep(0.0, 1.0, abs(coast)));
      float cl = smoothstep(0.56, 0.86, fbm(px*0.0055 + vec2(uTime*0.006, uTime*0.0025)));
      c *= 1.0 - 0.15*cl;
      vec2 ed = min(vMap, 1.0 - vMap) * uSize;
      c = mix(deep*0.85, c, smoothstep(0.0, 70.0, min(ed.x, ed.y)));
      gl_FragColor = vec4(c, 1.0);
    }`;

  function buildTerrain() {
    const N = W * H;
    const idData = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) idData[i * 4] = map.ids[i];
    idTex = new THREE.DataTexture(idData, W, H, THREE.RGBAFormat); idTex.magFilter = idTex.minFilter = THREE.NearestFilter; idTex.needsUpdate = true;
    fieldTex = new THREE.DataTexture(new Uint8Array(map.field), W, H, THREE.RGBAFormat); fieldTex.magFilter = fieldTex.minFilter = THREE.LinearFilter; fieldTex.needsUpdate = true;
    infoData = new Uint8Array(256 * INFO_ROWS * 4);
    infoTex = new THREE.DataTexture(infoData, 256, INFO_ROWS, THREE.RGBAFormat); infoTex.magFilter = infoTex.minFilter = THREE.NearestFilter; infoTex.needsUpdate = true;
    const sx = Math.round(W / 3), sy = Math.round(H / 3);
    const geo = new THREE.PlaneGeometry(W, H, sx, sy); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + W / 2, z = p.getZ(i) + H / 2; p.setY(i, groundY(x, z)); }
    geo.computeVertexNormals();
    terrainMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { tId: { value: idTex }, tField: { value: fieldTex }, tInfo: { value: infoTex }, uSize: { value: new THREE.Vector2(W, H) }, uTime: { value: 0 }, uLight: { value: V3(-0.55, 0.8, -0.45) }, uRows: { value: INFO_ROWS } }
    });
    const mesh = new THREE.Mesh(geo, terrainMat); scene.add(mesh);
  }
  let oceanMat;
  function buildOcean() {
    oceanMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'precision highp float; uniform float uTime; varying vec2 vP; ' + NOISE + ' void main(){ float w = fbm(vP*0.03 + vec2(uTime*0.04, uTime*0.02)); vec3 c = vec3(0.045,0.19,0.30)*0.85*(0.9+0.2*w); float d = length(vP)/2600.0; c *= 1.0 - 0.55*smoothstep(0.3, 1.0, d); gl_FragColor = vec4(c,1.0); }'
    });
    const g = new THREE.PlaneGeometry(8000, 8000, 1, 1); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, oceanMat); m.position.y = -0.6; scene.add(m);
  }

  // ------------------------------------------------------------------ region info texture
  const hex = s => { const c = C(s); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; };
  function setInfo(idx, row, r, g, b, a) { const o = (row * 256 + idx) * 4; infoData[o] = r; infoData[o + 1] = g; infoData[o + 2] = b; infoData[o + 3] = a; }
  function getInfo(idx, row, ch) { return infoData[(row * 256 + idx) * 4 + ch]; }
  const HL = { move: '#f3f0d8', land: '#bfe3ff', attack: '#ff4a3a', claim: '#ffd25a', capture: '#ffb02e', embark: '#7cc9ff', sail: '#9fd8ff', naval: '#ff5a4a', target: '#ffd25a', spy: '#d59bff', deploy: '#8dffb0', unsettled: '#ffb02e' };
  Bd.HL = HL;
  Bd.setHighlights = function (hmap, dimOthers) {
    for (const r of map.regions) {
      const k = hmap && hmap[r.id];
      if (k) { const c = hex(HL[k] || k); setInfo(r.idx, 1, c[0], c[1], c[2], 200); } else setInfo(r.idx, 1, 0, 0, 0, 0);
      setInfo(r.idx, 2, getInfo(r.idx, 2, 0), dimOthers && !k ? 70 : 0, getInfo(r.idx, 2, 2), getInfo(r.idx, 2, 3));
    }
    infoTex.needsUpdate = true;
  };
  let hoverIdx = 0, selIdx = 0;
  Bd.setHover = function (rid) {
    const idx = rid ? map.byId[rid].idx : 0;
    if (idx === hoverIdx) return;
    if (hoverIdx) setInfo(hoverIdx, 2, getInfo(hoverIdx, 2, 0), getInfo(hoverIdx, 2, 1), 0, getInfo(hoverIdx, 2, 3));
    hoverIdx = idx;
    if (idx) setInfo(idx, 2, getInfo(idx, 2, 0), getInfo(idx, 2, 1), 255, getInfo(idx, 2, 3));
    infoTex.needsUpdate = true;
  };
  Bd.setSelected = function (rid, pieceKey) {
    const idx = rid ? map.byId[rid].idx : 0;
    if (selIdx) setInfo(selIdx, 2, getInfo(selIdx, 2, 0), getInfo(selIdx, 2, 1), getInfo(selIdx, 2, 2), 0);
    selIdx = idx;
    if (idx) setInfo(idx, 2, getInfo(idx, 2, 0), getInfo(idx, 2, 1), getInfo(idx, 2, 2), 255);
    infoTex.needsUpdate = true;
    selPiece = pieceKey || null; selRegion = rid || null;
    placeSelRing();
  };
  const flashes = []; // {idx, t0, dur}
  Bd.flash = function (rid, dur) { const r = map.byId[rid]; if (!r) return; flashes.push({ idx: r.idx, t0: tNow, dur: dur || 1.2 }); };
  function updateFlashes() {
    if (!flashes.length) return;
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i], k = (tNow - f.t0) / f.dur;
      const v = k >= 1 ? 0 : Math.round(255 * Math.sin(Math.min(1, k) * Math.PI) * (1 - k * 0.3));
      setInfo(f.idx, 2, Math.max(0, v), getInfo(f.idx, 2, 1), getInfo(f.idx, 2, 2), getInfo(f.idx, 2, 3));
      if (k >= 1) flashes.splice(i, 1);
    }
    infoTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ pieces
  const pieceMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });
  const geoCache = {};
  function soldier(parts, x, z, rot, coat, shield, helm, bare) {
    parts.push({ g: G.cyl, m: M4(x, 1.2 + 1.3, z, 0, 0, 0, 0.62, 2.6, 0.62), c: coat });
    parts.push({ g: G.sph, m: M4(x, 4.25, z, 0, 0, 0, 0.55, 0.6, 0.55), c: COL.skin });
    if (!bare) parts.push({ g: G.sph, m: M4(x, 4.45, z, 0, 0, 0, 0.6, 0.45, 0.6), c: helm });
    else parts.push({ g: G.sph, m: M4(x, 4.5, z, 0, 0, 0, 0.62, 0.35, 0.62), c: C('#6b4a2e') });
    const sx = x + Math.sin(rot) * 0.75, sz = z + Math.cos(rot) * 0.75;
    parts.push({ g: G.box, m: M4(sx, 2.7, sz, 0, rot, 0, 1.5, 2.1, 0.22), c: shield });
    parts.push({ g: G.cyl6, m: M4(x + Math.cos(rot) * 0.7, 3.6, z - Math.sin(rot) * 0.7, 0, 0, 0, 0.09, 6.2, 0.09), c: COL.wood });
    parts.push({ g: G.cone4, m: M4(x + Math.cos(rot) * 0.7, 6.95, z - Math.sin(rot) * 0.7, 0, 0, 0, 0.22, 0.7, 0.22), c: COL.iron });
  }
  function pieceGeo(kind, color, figs) {
    const key = kind + color + figs;
    if (geoCache[key]) return geoCache[key];
    const own = C(color), dark = shade(own, 0.62), parts = [];
    if (kind === 'fleet') {
      const hull = new THREE.BoxGeometry(11, 1.7, 3.2, 6, 1, 1);
      const p = hull.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), t = Math.abs(x) / 5.5, y = p.getY(i);
        p.setZ(i, p.getZ(i) * (1 - t * t * 0.86)); p.setY(i, y + (y > 0 ? t * t * 1.1 : t * t * 0.9) + (x > 0 ? t * t * 0.4 : 0));
      }
      hull.computeVertexNormals();
      parts.push({ g: hull, m: M4(0, 0.9, 0), c: C('#6e4526') });
      parts.push({ g: G.box, m: M4(0, 1.8, 0, 0, 0, 0, 8.4, 0.25, 2.2), c: C('#8b6038') });
      parts.push({ g: G.box, m: M4(0, 0.95, 1.62, 0, 0, 0, 9.4, 0.35, 0.1), c: own });
      parts.push({ g: G.box, m: M4(0, 0.95, -1.62, 0, 0, 0, 9.4, 0.35, 0.1), c: own });
      parts.push({ g: G.cone4, m: M4(6.2, 0.55, 0, 0, 0, -Math.PI / 2, 0.5, 1.4, 0.5), c: COL.gold });
      parts.push({ g: G.cyl6, m: M4(0.3, 5.8, 0, 0, 0, 0, 0.18, 8.2, 0.18), c: COL.wood });
      parts.push({ g: G.cyl6, m: M4(0.3, 9.0, 0, Math.PI / 2, 0, 0, 0.12, 5.6, 0.12), c: COL.wood });
      parts.push({ g: G.box, m: M4(0.55, 6.4, 0, 0, 0, 0, 0.12, 5.2, 5.2), c: own });
      parts.push({ g: G.box, m: M4(0.6, 6.4, 0, 0, 0, 0, 0.13, 1.1, 5.3), c: COL.gold });
      parts.push({ g: G.box, m: M4(-5.3, 3.1, 0, 0, 0, -0.5, 0.25, 2.8, 0.25), c: COL.wood });
      for (let i = -3; i <= 3; i++) for (const s of [1, -1]) parts.push({ g: G.box, m: M4(i * 1.15, 0.5, s * 2.3, s * 0.55, 0, 0, 0.14, 0.14, 2.6), c: C('#c9a06a') });
    } else if (kind === 'spy') {
      parts.push({ g: G.cyl, m: M4(0, 0.35, 0, 0, 0, 0, 1.7, 0.7, 1.7), c: own });
      parts.push({ g: G.cone, m: M4(0, 2.6, 0, 0, 0, 0, 1.05, 3.8, 1.05), c: C('#24201e') });
      parts.push({ g: G.sph, m: M4(0, 4.4, 0, 0, 0, 0, 0.6, 0.62, 0.6), c: C('#24201e') });
      parts.push({ g: G.box, m: M4(0.75, 2.8, 0.55, 0, 0, 0.7, 0.14, 1.5, 0.12), c: COL.iron });
    } else {
      const foreign = kind === 'foreign', native = kind === 'native';
      parts.push({ g: G.cyl, m: M4(0, 0.6, 0, 0, 0, 0, 3.7, 1.2, 3.7), c: own });
      parts.push({ g: G.cyl, m: M4(0, 0.15, 0, 0, 0, 0, 3.95, 0.3, 3.95), c: native ? C('#5b524a') : COL.gold });
      parts.push({ g: G.cyl6, m: M4(0, 7.6, 0, 0, 0, 0, 0.22, 13, 0.22), c: COL.wood });
      if (kind === 'army') {
        parts.push({ g: G.cyl6, m: M4(0, 12.2, 0, 0, 0, Math.PI / 2, 0.17, 5.6, 0.17), c: COL.gold });
        parts.push({ g: G.box, m: M4(0, 9.9, 0, 0, 0, 0, 5.2, 4.4, 0.16), c: own });
        parts.push({ g: G.box, m: M4(0, 7.55, 0, 0, 0, 0, 5.3, 0.45, 0.2), c: COL.gold });
        parts.push({ g: G.box, m: M4(0, 10.1, 0.1, 0, 0, 0, 1.6, 1.6, 0.12), c: COL.gold });
        parts.push({ g: G.sph, m: M4(0, 14.5, 0, 0, 0, 0, 0.75, 0.75, 0.75), c: COL.gold });
        parts.push({ g: G.box, m: M4(-1.1, 14.7, 0, 0, 0, 0.45, 2.1, 0.42, 0.3), c: COL.gold });
        parts.push({ g: G.box, m: M4(1.1, 14.7, 0, 0, 0, -0.45, 2.1, 0.42, 0.3), c: COL.gold });
        parts.push({ g: G.torus || (G.torus = new THREE.TorusGeometry(1, 0.18, 6, 16)), m: M4(0, 13.3, 0, 0, 0, 0, 0.9, 0.9, 0.9), c: COL.gold });
      } else if (kind === 'watch') {
        parts.push({ g: G.cyl6, m: M4(0, 12.2, 0, 0, 0, Math.PI / 2, 0.17, 5.6, 0.17), c: COL.gold });
        parts.push({ g: G.box, m: M4(0, 9.9, 0, 0, 0, 0, 5.2, 4.4, 0.16), c: C('#5b1d6e') });
        parts.push({ g: G.box, m: M4(0, 9.9, 0.1, 0, 0, 0, 0.6, 3.4, 0.12), c: COL.gold });
        parts.push({ g: G.box, m: M4(0, 10.3, 0.1, 0, 0, 0, 2.6, 0.6, 0.12), c: COL.gold });
        parts.push({ g: G.cone, m: M4(0, 14.6, 0, 0, 0, 0, 0.6, 1.4, 0.6), c: COL.gold });
      } else if (foreign) {
        parts.push({ g: G.cone, m: M4(0, 11.5, 0, Math.PI, 0, 0, 0.9, 4.6, 0.9), c: C('#d8cbb0') });
        parts.push({ g: G.sph, m: M4(0, 14.2, 0, 0, 0, 0, 1.1, 1.0, 1.1), c: C('#e8dfca') });
        parts.push({ g: G.cone, m: M4(-1.3, 15.2, 0, 0, 0, 0.9, 0.35, 1.9, 0.35), c: C('#e8dfca') });
        parts.push({ g: G.cone, m: M4(1.3, 15.2, 0, 0, 0, -0.9, 0.35, 1.9, 0.35), c: C('#e8dfca') });
        parts.push({ g: G.box, m: M4(1.6, 11.6, 0, 0, 0, 0, 3.2, 2.4, 0.12), c: own });
      } else { // natives: rebels / barbarians
        parts.push({ g: G.box, m: M4(1.8, 12.0, 0, 0, 0, -0.12, 3.4, 2.6, 0.12), c: shade(own, 1.25) });
        parts.push({ g: G.cyl6, m: M4(0, 14.4, 0, 0, 0, 0, 0.12, 1.6, 0.12), c: COL.iron });
        parts.push({ g: G.cyl6, m: M4(-0.55, 14.6, 0, 0, 0, 0, 0.1, 1.2, 0.1), c: COL.iron });
        parts.push({ g: G.cyl6, m: M4(0.55, 14.6, 0, 0, 0, 0, 0.1, 1.2, 0.1), c: COL.iron });
        parts.push({ g: G.box, m: M4(0, 14.0, 0, 0, 0, 0, 1.3, 0.14, 0.14), c: COL.iron });
      }
      const n = figs || 1;
      for (let i = 0; i < n; i++) {
        const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.6;
        soldier(parts, Math.cos(a) * 2.35, Math.sin(a) * 2.35, -a + Math.PI / 2, foreign || native ? C('#6d5a44') : dark, own, native ? C('#6d6458') : COL.gold, foreign || native);
      }
    }
    return (geoCache[key] = mergeParts(parts));
  }
  const shadowTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
  })();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const shadowGeo = new THREE.PlaneGeometry(1, 1); shadowGeo.rotateX(-Math.PI / 2);
  function makePiece(kind, color, figs) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(pieceGeo(kind, color, figs), pieceMat); m.scale.setScalar(PS); g.add(m);
    const s = new THREE.Mesh(shadowGeo, shadowMat); s.scale.setScalar(PS * (kind === 'fleet' ? 15 : kind === 'spy' ? 6 : 12)); s.position.y = 0.15; g.add(s);
    g.userData.kind = kind; g.userData.mesh = m;
    return g;
  }

  // ------------------------------------------------------------------ cities
  function rng32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function cityRadius(size) { return 3 + Math.sqrt(size) * 2.3; }
  function cityGeo(r, city, ownerColor) {
    const rand = rng32(r.idx * 7919 + 13);
    const parts = [], size = city.size, rc = cityRadius(size);
    const own = ownerColor ? C(ownerColor) : C('#8a8278');
    const ax = r.anchor[0], az = r.anchor[1];
    const gy = (x, z) => groundY(ax + x, az + z);
    const capital = !!city.capitalOf;
    const n = 3 + size + (capital ? 2 : 0);
    let start = capital ? 2 : 0;
    if (capital) { // temple at the centre
      const y0 = gy(0, 0);
      parts.push({ g: G.box, m: M4(0, y0 + 0.5, 0, 0, 0.3, 0, 6.4, 1.0, 4.2), c: COL.marble });
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
        const lx = -2.6 + i * 1.04, lz = s * 1.6, c = Math.cos(0.3), sn = Math.sin(0.3);
        parts.push({ g: G.cyl6, m: M4(lx * c + lz * sn, y0 + 2.4, -lx * sn + lz * c, 0, 0, 0, 0.26, 2.9, 0.26), c: COL.white });
      }
      parts.push({ g: G.box, m: M4(0, y0 + 4.0, 0, 0, 0.3, 0, 6.4, 0.45, 4.0), c: COL.marble });
      parts.push({ g: G.prism, m: M4(0, y0 + 4.85, 0, 0, 0.3, Math.PI / 2, 1.05, 6.4, 2.3), c: COL.roof });
      parts.push({ g: G.cyl6, m: M4(3.8, y0 + 4.5, 2.4, 0, 0, 0, 0.12, 9, 0.12), c: COL.wood });
      parts.push({ g: G.box, m: M4(4.9, y0 + 7.8, 2.4, 0, 0, 0, 2.2, 1.5, 0.1), c: own });
    }
    for (let i = start; i < n; i++) {
      const rr = rc * Math.sqrt((i + 0.6) / n), a = i * 2.39996 + r.idx;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const w = 1.5 + rand() * 1.3, d = 1.4 + rand() * 1.2, h = 1.1 + rand() * 1.6 * (1.25 - rr / rc * 0.6);
      const y0 = gy(x, z), rot = rand() * Math.PI;
      parts.push({ g: G.box, m: M4(x, y0 + h / 2, z, 0, rot, 0, w, h, d), c: rand() < 0.75 ? COL.stucco : COL.marble });
      parts.push({ g: G.cone4, m: M4(x, y0 + h + 0.45, z, 0, rot + Math.PI / 4, 0, Math.max(w, d) * 0.78, 0.9, Math.max(w, d) * 0.78), c: rand() < 0.5 ? COL.roof : COL.roof2 });
    }
    if (size >= 6) { // walls with towers
      const rw = rc + 1.6, segs = Math.max(10, Math.round(rw * 1.4));
      for (let i = 0; i < segs; i++) {
        const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2, am = (a0 + a1) / 2;
        const x = Math.cos(am) * rw, z = Math.sin(am) * rw, len = 2 * rw * Math.sin(Math.PI / segs) + 0.15;
        parts.push({ g: G.box, m: M4(x, gy(x, z) + 0.75, z, 0, -am + Math.PI / 2, 0, len, 1.5, 0.45), c: COL.stone });
        if (i % 3 === 0) {
          const tx = Math.cos(a0) * rw, tz = Math.sin(a0) * rw, ty = gy(tx, tz);
          parts.push({ g: G.cyl, m: M4(tx, ty + 1.2, tz, 0, 0, 0, 0.75, 2.4, 0.75), c: COL.stone });
          parts.push({ g: G.cone, m: M4(tx, ty + 2.85, tz, 0, 0, 0, 0.85, 0.9, 0.85), c: own });
        }
      }
    }
    return mergeParts(parts);
  }
  const cityMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.02 });
  const cities = {}; // rid -> {mesh, key, born}

  // ------------------------------------------------------------------ Imperial Watch fort at Noricum
  let fort;
  function buildWatchFort() {
    const r = map.byId.noricum; if (!r) return;
    const parts = [], ax = r.anchor[0], az = r.anchor[1];
    const gy = (x, z) => groundY(ax + x, az + z);
    const purple = C('#5b1d6e');
    const rw = 6.5;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, x = Math.cos(a) * rw, z = Math.sin(a) * rw, y = gy(x, z);
      parts.push({ g: G.box, m: M4(x, y + 2, z, 0, 0, 0, 2.6, 4, 2.6), c: COL.stone });
      parts.push({ g: G.cone4, m: M4(x, y + 4.7, z, 0, Math.PI / 4, 0, 2.2, 1.6, 2.2), c: purple });
      const b = i * Math.PI / 2, bx = Math.cos(b) * rw * 0.72, bz = Math.sin(b) * rw * 0.72;
      parts.push({ g: G.box, m: M4(bx, gy(bx, bz) + 1.2, bz, 0, -b + Math.PI / 2, 0, rw * 1.3, 2.4, 0.8), c: COL.stone });
    }
    const y0 = gy(0, 0);
    parts.push({ g: G.box, m: M4(0, y0 + 3.4, 0, 0, 0, 0, 3.4, 6.8, 3.4), c: shade(COL.stone, 1.06) });
    parts.push({ g: G.cone4, m: M4(0, y0 + 7.6, 0, 0, Math.PI / 4, 0, 2.8, 1.8, 2.8), c: purple });
    parts.push({ g: G.cyl6, m: M4(0, y0 + 10.5, 0, 0, 0, 0, 0.14, 6, 0.14), c: COL.wood });
    parts.push({ g: G.box, m: M4(1.4, y0 + 12.3, 0, 0, 0, 0, 2.8, 1.8, 0.1), c: purple });
    fort = new THREE.Mesh(mergeParts(parts), cityMat);
    fort.position.set(ax - W / 2, 0, az - H / 2);
    scene.add(fort);
  }

  // ------------------------------------------------------------------ stacks (sync with state)
  let pieces = {}; // key -> {obj, rid, owner, kind, pos, n, badge}
  let selPiece = null, selRegion = null, selRing;
  let lastS = null, lastView = null;
  const FCOL = () => R().FACTIONS;
  function ownerColor(S, o) { return S.houses[o] ? S.houses[o].color : (FCOL()[o] ? FCOL()[o].color : '#777'); }
  function ownerName(S, o) { return S.houses[o] ? S.houses[o].name : (FCOL()[o] ? FCOL()[o].name : o); }
  Bd.ownerColor = ownerColor; Bd.ownerName = ownerName;
  function spyVisible(S, u, view) {
    if (!view || view.all) return true;
    if (u.owner === view.viewer) return true;
    return Object.values(S.units).some(x => x.owner === view.viewer && x.type === 'SIC' && x.loc === u.loc);
  }
  function groupStacks(S, view) {
    const groups = {};
    for (const k in S.units) {
      const u = S.units[k];
      if (u.ship) continue; // cargo travels with its ship
      const r = map.byId[u.loc]; if (!r) continue;
      let kind, key;
      if (u.type === 'SIC') { if (!spyVisible(S, u, view)) continue; kind = 'spy'; key = u.loc + '|spy|' + u.owner; }
      else if (u.watch) { kind = 'watch'; key = u.loc + '|watch'; }
      else if (R().UNITS[u.type].kind === 'ship') { kind = 'fleet'; key = u.loc + '|fleet|' + u.owner; }
      else if (u.owner === 'rebels' || u.owner === 'barbarians') { kind = 'native'; key = u.loc + '|' + u.owner; }
      else if (R().FOREIGN.includes(u.owner)) { kind = 'foreign'; key = u.loc + '|' + u.owner; }
      else { kind = 'army'; key = u.loc + '|' + u.owner; }
      const g = groups[key] || (groups[key] = { key, rid: u.loc, owner: kind === 'watch' ? 'watch' : u.owner, kind, units: [], cargo: 0, mv: 0 });
      g.units.push(u);
      if (kind === 'fleet') g.cargo += R().cargoOf(S, u).length;
      if (u.mv > 0 && !u.watch && !u.garrison) g.mv++;
    }
    return groups;
  }
  function layout(S, groups) { // assign positions around each region anchor
    const byR = {};
    for (const k in groups) (byR[groups[k].rid] = byR[groups[k].rid] || []).push(groups[k]);
    const order = { watch: 0, army: 1, foreign: 2, native: 3, fleet: 4, spy: 5 };
    for (const rid in byR) {
      const r = map.byId[rid], list = byR[rid].sort((a, b) => order[a.kind] - order[b.kind] || (a.owner < b.owner ? -1 : 1));
      const st = S.regions[rid];
      const hasCity = st && st.city;
      const rad = r.type === 'sea' ? Math.min(20, r.radius * 0.45) : Math.min(Math.max(10, r.radius * 0.55), hasCity ? cityRadius(st.city.size) + 9 : 12);
      const n = list.length;
      list.forEach((g, i) => {
        let a, d;
        if (rid === 'noricum' && g.kind === 'watch') { a = 0; d = 0; }
        else if (!hasCity && rid !== 'noricum' && n === 1) { a = 0; d = 0; }
        else { a = Math.PI * 0.62 + (i - (n - 1) / 2) * Math.min(1.05, 3.6 / n); d = rad; if (rid === 'noricum') d = 13; }
        const ox = r.type === 'sea' && n === 1 ? 0 : Math.cos(a) * d, oz = r.type === 'sea' && n === 1 ? 0 : Math.sin(a) * d;
        g.px = r.anchor[0] + ox; g.pz = r.anchor[1] + oz;
      });
    }
  }
  Bd.sync = function (S, view) {
    lastS = S; lastView = view;
    // region ownership
    for (const r of map.regions) {
      const st = S.regions[r.id];
      if (r.type === 'land' && st.owner && S.houses[st.owner]) {
        const c = hex(S.houses[st.owner].color); setInfo(r.idx, 0, c[0], c[1], c[2], 255);
        const lg = S.houses[st.owner].liege; const lc = lg ? hex(ownerColor(S, lg)) : [0, 0, 0]; setInfo(r.idx, 3, lc[0], lc[1], lc[2], lg ? 255 : 0);
      } else { setInfo(r.idx, 0, 0, 0, 0, 0); setInfo(r.idx, 3, 0, 0, 0, 0); }
      setInfo(r.idx, 4, st.city && st.city.revolt ? 255 : 0, 0, 0, 0);
    }
    infoTex.needsUpdate = true;
    // cities
    const seen = {};
    for (const r of map.regions) {
      const st = S.regions[r.id]; if (!st.city) continue;
      seen[r.id] = true;
      const oc = st.owner ? ownerColor(S, st.owner) : null;
      const key = st.city.size + '|' + oc + '|' + (st.city.capitalOf || '');
      const ex = cities[r.id];
      if (ex && ex.key === key) continue;
      if (ex) { scene.remove(ex.mesh); ex.mesh.geometry.dispose(); }
      const mesh = new THREE.Mesh(cityGeo(r, st.city, oc), cityMat);
      mesh.position.set(r.anchor[0] - W / 2, 0, r.anchor[1] - H / 2);
      scene.add(mesh);
      cities[r.id] = { mesh, key, born: ex ? -10 : tNow };
      if (!ex) mesh.scale.set(1, 0.01, 1);
    }
    for (const rid in cities) if (!seen[rid]) { scene.remove(cities[rid].mesh); cities[rid].mesh.geometry.dispose(); delete cities[rid]; }
    // stacks
    const groups = groupStacks(S, view); layout(S, groups);
    const next = {};
    for (const k in groups) {
      const g = groups[k];
      const color = g.kind === 'watch' ? '#5b1d6e' : ownerColor(S, g.owner);
      const figs = g.kind === 'fleet' || g.kind === 'spy' ? 0 : Math.min(3, Math.max(1, Math.ceil(g.units.length / 3)));
      let p = pieces[k];
      const gk = g.kind + color + figs;
      if (p && p.gk !== gk) { scene.remove(p.obj); p = null; }
      if (!p) { p = { obj: makePiece(g.kind, color, figs), gk, born: tNow }; p.obj.scale.setScalar(0.01); scene.add(p.obj); }
      else delete pieces[k];
      Object.assign(p, { key: k, rid: g.rid, owner: g.owner, kind: g.kind, n: g.units.length, cargo: g.cargo, mv: g.mv, units: g.units.map(u => u.id), types: g.units.map(u => u.type) });
      const y = g.kind === 'fleet' ? 0.2 : groundY(g.px, g.pz);
      p.target = V3(g.px - W / 2, y, g.pz - H / 2);
      if (!p.pos) p.obj.position.copy(p.target);
      p.pos = p.target;
      next[k] = p;
    }
    for (const k in pieces) { const p = pieces[k]; scene.remove(p.obj); if (p.badge) p.badge.remove(); }
    pieces = next;
    for (const k in pieces) if (hiddenKeys[k]) pieces[k].obj.visible = false;
    buildBadges(S, view);
    placeSelRing();
    needOverlay = true;
  };
  Bd.pieces = () => pieces;
  Bd.piecesAt = rid => Object.values(pieces).filter(p => p.rid === rid);
  const hiddenKeys = {};
  function placeSelRing() {
    if (!selRing) return;
    const p = selPiece && pieces[selPiece];
    if (p) { selRing.visible = true; selRing.position.set(p.obj.position.x, p.obj.position.y + 0.3, p.obj.position.z); selRing.scale.setScalar(PS * (p.kind === 'fleet' ? 1.45 : p.kind === 'spy' ? 0.55 : 1)); }
    else if (selRegion && map.byId[selRegion]) { const r = map.byId[selRegion]; selRing.visible = true; selRing.position.set(r.anchor[0] - W / 2, groundY(r.anchor[0], r.anchor[1]) + 0.3, r.anchor[1] - H / 2); selRing.scale.setScalar(1.3); }
    else selRing.visible = false;
  }

  // ------------------------------------------------------------------ overlay (labels, badges, markers, floating text)
  const labels = [];
  function el(cls, html, parent) { const d = document.createElement('div'); d.className = cls; if (html) d.innerHTML = html; (parent || ov).appendChild(d); return d; }
  function buildLabels() {
    const style = document.createElement('style');
    style.textContent = `
      #ov{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:1}
      #ov>div{position:absolute;left:0;top:0;will-change:transform}
      .rl{font:700 12px/1 'Cinzel',serif;color:#2a1c0e;letter-spacing:.07em;white-space:nowrap;text-shadow:0 0 2px #f8f1e2,0 0 5px rgba(248,241,226,.95),0 0 9px rgba(248,241,226,.6);text-align:center;transition:opacity .25s}
      .rl.sea{font:italic 600 12px/1 'Alegreya Sans',sans-serif;color:#d2ecf4;letter-spacing:.16em;text-shadow:0 1px 3px rgba(0,0,0,.75)}
      .rl.wild{color:#e9e1d1;text-shadow:0 1px 3px rgba(0,0,0,.8);font-weight:500}
      .rl .cp{display:inline-flex;align-items:center;gap:2px;margin-top:3px;padding:1px 6px 1px 3px;border-radius:9px;background:rgba(36,25,15,.82);color:#f6d77a;font:800 11px/15px 'Alegreya Sans',sans-serif;letter-spacing:0;text-shadow:none}
      .rl .cp svg{width:12px;height:12px}
      .rl .cp.rev{background:#a5262c;color:#fff}
      .rl .cp.dep{box-shadow:0 0 0 1.5px #8dffb0}
      .sb{pointer-events:auto;cursor:pointer;display:flex;align-items:center;gap:3px;padding:2px 7px 2px 3px;border-radius:12px;background:var(--c);color:#fff;font:800 13px/18px 'Alegreya Sans',sans-serif;box-shadow:0 0 0 1.5px rgba(255,236,190,.9),0 2px 6px rgba(0,0,0,.45);text-shadow:0 1px 1px rgba(0,0,0,.5);transition:opacity .2s, filter .2s}
      .sb svg{width:14px;height:14px}
      .sb .cg{font-size:11px;opacity:.9;display:inline-flex;align-items:center;gap:1px}
      .sb.spent{filter:saturate(.35) brightness(.85)}
      .sb.ready::after{content:"";position:absolute;right:-3px;top:-3px;width:9px;height:9px;border-radius:50%;background:#58e08a;box-shadow:0 0 0 1.5px #fff,0 0 8px #58e08a}
      .sb.sel{box-shadow:0 0 0 2.5px #ffe9a8,0 0 14px rgba(255,233,168,.9)}
      .mk{pointer-events:none;width:30px;height:30px}
      .mk i{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;color:#fff;background:var(--c);box-shadow:0 0 0 2px rgba(255,255,255,.85),0 3px 10px rgba(0,0,0,.45);animation:mkp 1.4s ease-in-out infinite}
      .mk svg{width:17px;height:17px}
      .mk b{position:absolute;top:31px;left:50%;transform:translateX(-50%);color:#fff;font:800 12px/16px 'Alegreya Sans',sans-serif;padding:0 5px;border-radius:8px;background:rgba(20,14,8,.85);white-space:nowrap}
      @keyframes mkp{50%{transform:scale(1.12)}}
      .ft{font:900 20px/1 'Cinzel',serif;white-space:nowrap;text-shadow:0 2px 0 rgba(0,0,0,.35),0 0 10px rgba(0,0,0,.5);pointer-events:none}
    `;
    document.head.appendChild(style);
    for (const r of map.regions) {
      const d = el('rl' + (r.type === 'sea' ? ' sea' : '') + (r.kind === 'fringe' ? ' wild' : ''), '<div class="nm">' + r.name.toUpperCase() + '</div>');
      d.style.textAlign = 'center';
      labels.push({ r, el: d, nm: d.firstChild, cp: null, x: r.anchor[0], z: r.anchor[1] + (r.type === 'sea' ? 0 : 0) });
    }
  }
  function buildBadges(S, view) {
    // city pills
    for (const L of labels) {
      const st = S.regions[L.r.id];
      if (L.r.type !== 'land') continue;
      let html = '';
      if (st.city) {
        const dep = view && view.viewer && R().deployable(S, L.r.id, view.viewer) && st.owner === view.viewer;
        html = '<span class="cp' + (st.city.revolt ? ' rev' : '') + (dep ? ' dep' : '') + '">' + IC.icon(st.city.revolt ? 'fire' : st.city.capitalOf ? 'crown' : 'coin') + st.city.size + '<span style="opacity:.6;font-weight:600">/' + st.city.max + '</span></span>';
      } else if (L.r.id === 'noricum') html = '<span class="cp" style="background:#5b1d6e;color:#f3d98a">' + IC.icon('tower') + 'WATCH</span>';
      if (L.cpHtml !== html) { if (L.cp) L.cp.remove(); L.cp = null; if (html) { L.cp = document.createElement('div'); L.cp.innerHTML = html; L.el.appendChild(L.cp); } L.cpHtml = html; }
    }
    for (const k in pieces) {
      const p = pieces[k];
      const color = p.kind === 'watch' ? '#5b1d6e' : ownerColor(S, p.owner);
      const b = p.badge || (p.badge = el('sb'));
      b.style.setProperty('--c', color);
      let glyph = p.kind === 'fleet' ? 'ship' : p.kind === 'spy' ? 'dagger' : p.kind === 'watch' ? 'tower' : p.kind === 'foreign' ? 'axe' : p.kind === 'native' ? (p.owner === 'rebels' ? 'pitchfork' : 'axe') : 'helmet';
      let html = IC.icon(glyph) + p.n;
      if (p.kind === 'fleet' && p.cargo) html += '<span class="cg">+' + p.cargo + IC.icon('helmet') + '</span>';
      if (p.kind === 'spy') { const lv = Math.max(...p.units.map(id => (S.units[id] || {}).lvl || 1)); html += '<span class="cg">L' + lv + '</span>'; }
      b.innerHTML = html;
      const mine = view && view.active && p.owner === view.active && view.viewer === view.active;
      b.classList.toggle('ready', !!(mine && p.mv > 0));
      b.classList.toggle('spent', !!(mine && p.mv === 0 && p.kind !== 'watch'));
      b.classList.toggle('sel', selPiece === k);
      b.onclick = ev => { ev.stopPropagation(); if (Bd.onBadge) Bd.onBadge(p.rid, k, ev); };
      b.onpointerenter = ev => { if (Bd.onHover) Bd.onHover(p.rid, ev.clientX, ev.clientY, k); };
      b.onpointerleave = () => { if (Bd.onHover) Bd.onHover(null); };
    }
  }
  Bd.refreshBadges = () => { if (lastS) buildBadges(lastS, lastView); needOverlay = true; };
  let markers = [];
  Bd.setMarkers = function (list) { // [{rid, icon, color, text}]
    for (const m of markers) m.el.remove();
    markers = (list || []).map(m => {
      const d = el('mk', '<i>' + IC.icon(m.icon) + '</i>' + (m.text ? '<b>' + m.text + '</b>' : '')); // pulse lives on the inner <i>: the outer div's transform positions it
      d.style.setProperty('--c', m.color);
      const r = map.byId[m.rid];
      return { el: d, x: r.anchor[0], z: r.anchor[1], y: (r.type === 'land' ? groundY(r.anchor[0], r.anchor[1]) : 0) + 30 + 17 * PS, rid: m.rid }; // float above the stack's badge
    });
    needOverlay = true;
  };
  const floats = [];
  Bd.floatText = function (rid, text, color, big) {
    const r = map.byId[rid]; if (!r) return;
    const d = el('ft', text); d.style.color = color || '#fff'; if (big) d.style.fontSize = '30px';
    floats.push({ el: d, x: r.anchor[0], z: r.anchor[1], y: groundY(r.anchor[0], r.anchor[1]) + 18, t0: tNow, dur: big ? 2.4 : 1.8 });
    needOverlay = true;
  };
  const _v = new THREE.Vector3();
  function toScreen(x, y, z) { _v.set(x - W / 2, y, z - H / 2).project(camera); return [(_v.x + 1) / 2 * root.innerWidth, (1 - _v.y) / 2 * root.innerHeight, _v.z]; }
  Bd.screenOf = function (rid) { const r = map.byId[rid]; if (!r) return null; const s = toScreen(r.anchor[0], groundY(r.anchor[0], r.anchor[1]), r.anchor[1]); return { x: s[0], y: s[1] }; };
  function pxPerUnit(x, z) { const a = toScreen(x, 0, z), b = toScreen(x + 10, 0, z); return Math.hypot(a[0] - b[0], a[1] - b[1]) / 10; }
  function updateOverlay() {
    const vw = root.innerWidth, vh = root.innerHeight;
    const sc = pxPerUnit(target.x + W / 2, target.z + H / 2);
    const showSmall = sc > 0.9;
    for (const L of labels) {
      const r = L.r, s = toScreen(L.x, r.type === 'land' ? groundY(L.x, L.z) + 2 : 1, L.z);
      const big = r.radius * sc;
      let vis = s[2] < 1 && s[0] > -80 && s[0] < vw + 80 && s[1] > -40 && s[1] < vh + 40;
      if (vis && r.type === 'sea' && big < 26) vis = false;
      if (vis && r.type === 'land' && big < 13 && !L.cp) vis = false;
      L.el.style.display = vis ? '' : 'none';
      if (!vis) continue;
      const fs = Math.max(0.62, Math.min(1.25, 0.55 + sc * 0.28));
      const off = r.type === 'land' && S_hasCity(r.id) ? Math.min(40, (cityRadius(lastS.regions[r.id].city.size) + 3) * sc) : 0;
      L.nm.style.display = big < 16 ? 'none' : '';
      L.el.style.transform = 'translate(' + s[0].toFixed(1) + 'px,' + (s[1] + off).toFixed(1) + 'px) translate(-50%,0) scale(' + fs.toFixed(3) + ')';
    }
    for (const k in pieces) {
      const p = pieces[k]; if (!p.badge) continue;
      const o = p.obj.position;
      const top = PS * (p.kind === 'fleet' ? 12 : p.kind === 'spy' ? 6 : 17);
      const s = toScreen(o.x + W / 2, o.y + top * p.obj.scale.y, o.z + H / 2);
      const vis = p.obj.visible && s[2] < 1 && s[0] > -40 && s[0] < vw + 40 && s[1] > -40 && s[1] < vh + 40 && (showSmall || p.kind !== 'spy');
      p.badge.style.display = vis ? '' : 'none';
      if (vis) p.badge.style.transform = 'translate(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px) translate(-50%,-100%)';
    }
    for (const m of markers) {
      const s = toScreen(m.x, m.y, m.z);
      m.el.style.display = s[2] < 1 ? '' : 'none';
      m.el.style.transform = 'translate(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px) translate(-50%,-50%)';
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i], k = (tNow - f.t0) / f.dur;
      if (k >= 1) { f.el.remove(); floats.splice(i, 1); continue; }
      const s = toScreen(f.x, f.y + k * 16, f.z);
      f.el.style.opacity = String(k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4));
      f.el.style.transform = 'translate(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px) translate(-50%,-50%) scale(' + (0.8 + Math.min(1, k * 5) * 0.25).toFixed(3) + ')';
    }
  }
  function S_hasCity(rid) { return lastS && lastS.regions[rid] && lastS.regions[rid].city; }

  // ------------------------------------------------------------------ particles
  const PN = 2400;
  const parts = { add: null, norm: null };
  function makeSystem(blending) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(PN * 3), col = new Float32Array(PN * 4), size = new Float32Array(PN);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color4', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false, blending,
      vertexShader: 'attribute vec4 color4; attribute float psize; uniform float uScale; varying vec4 vC; void main(){ vC = color4; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = psize*uScale/(-mv.z); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'precision mediump float; varying vec4 vC; void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d); if (r>0.5) discard; float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vC.rgb, vC.a*a); }'
    });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts);
    return { g, mat, pos, col, size, P: [], next: 0 };
  }
  function buildParticles() { parts.add = makeSystem(THREE.AdditiveBlending); parts.norm = makeSystem(THREE.NormalBlending); }
  function emit(sys, n, f) { for (let i = 0; i < n; i++) { const p = f(i); p.t = 0; sys.P.push(p); if (sys.P.length > PN) sys.P.shift(); } }
  function updateParticles(dt) {
    for (const key of ['add', 'norm']) {
      const s = parts[key]; let j = 0;
      for (let i = s.P.length - 1; i >= 0; i--) { const p = s.P[i]; p.t += dt; if (p.t >= p.life) { s.P.splice(i, 1); } }
      for (const p of s.P) {
        p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = p.t / p.life;
        s.pos[j * 3] = p.x; s.pos[j * 3 + 1] = p.y; s.pos[j * 3 + 2] = p.z;
        const c = p.c0 && p.c1 ? [p.c0[0] + (p.c1[0] - p.c0[0]) * k, p.c0[1] + (p.c1[1] - p.c0[1]) * k, p.c0[2] + (p.c1[2] - p.c0[2]) * k] : p.c0;
        s.col[j * 4] = c[0]; s.col[j * 4 + 1] = c[1]; s.col[j * 4 + 2] = c[2]; s.col[j * 4 + 3] = (p.a || 1) * (k < 0.12 ? k / 0.12 : 1 - Math.pow(k, 1.6));
        s.size[j] = p.s0 + (p.s1 - p.s0) * k;
        j++;
      }
      for (let i = j; i < Math.min(PN, j + 64); i++) s.size[i] = 0;
      s.g.setDrawRange(0, j);
      s.g.attributes.position.needsUpdate = true; s.g.attributes.color4.needsUpdate = true; s.g.attributes.psize.needsUpdate = true;
      s.mat.uniforms.uScale.value = root.innerHeight * 0.9;
    }
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function at(rid) { const r = map.byId[rid]; return { x: r.anchor[0] - W / 2, y: r.type === 'land' ? groundY(r.anchor[0], r.anchor[1]) : 0.5, z: r.anchor[1] - H / 2 }; }
  Bd.burst = function (rid, kind) {
    if (!map.byId[rid]) return;
    const o = at(rid);
    const fire = [[1, 0.85, 0.4], [0.8, 0.12, 0.02]], smoke = [[0.35, 0.3, 0.28], [0.15, 0.14, 0.14]];
    if (kind === 'battle' || kind === 'clash') {
      emit(parts.add, kind === 'battle' ? 70 : 34, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(2, 9), z: o.z + rnd(-6, 6), vx: rnd(-30, 30), vy: rnd(10, 45), vz: rnd(-30, 30), g: -60, life: rnd(0.35, 0.8), s0: rnd(1.4, 2.6), s1: 0.3, c0: [1, 0.9, 0.55], c1: [1, 0.35, 0.05] }));
      emit(parts.norm, 18, () => ({ x: o.x + rnd(-7, 7), y: o.y + rnd(1, 4), z: o.z + rnd(-7, 7), vx: rnd(-4, 4), vy: rnd(4, 9), vz: rnd(-4, 4), life: rnd(1.2, 2), s0: 5, s1: 12, c0: [0.62, 0.56, 0.48], a: 0.5 }));
    } else if (kind === 'fire' || kind === 'sack' || kind === 'revolt') {
      emit(parts.add, 90, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(0, 3), z: o.z + rnd(-6, 6), vx: rnd(-3, 3), vy: rnd(10, 24), vz: rnd(-3, 3), life: rnd(0.6, 1.4), s0: rnd(3, 5), s1: 1, c0: fire[0], c1: fire[1] }));
      emit(parts.norm, 50, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(5, 10), z: o.z + rnd(-6, 6), vx: rnd(-3, 3), vy: rnd(6, 13), vz: rnd(-3, 3), life: rnd(2, 3.6), s0: 4, s1: 16, c0: smoke[0], c1: smoke[1], a: 0.55 }));
    } else if (kind === 'gold' || kind === 'invest' || kind === 'city') {
      emit(parts.add, kind === 'city' ? 60 : 34, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(1, 6), z: o.z + rnd(-6, 6), vx: rnd(-6, 6), vy: rnd(8, 22), vz: rnd(-6, 6), g: -14, life: rnd(0.7, 1.4), s0: rnd(1.2, 2.2), s1: 0.4, c0: [1, 0.9, 0.5], c1: [1, 0.7, 0.2] }));
      if (kind === 'city') emit(parts.norm, 36, () => ({ x: o.x + rnd(-8, 8), y: o.y + 1, z: o.z + rnd(-8, 8), vx: rnd(-8, 8), vy: rnd(2, 6), vz: rnd(-8, 8), life: rnd(1, 1.8), s0: 3, s1: 10, c0: [0.78, 0.7, 0.55], a: 0.5 }));
    } else if (kind === 'recruit' || kind === 'claim') {
      emit(parts.add, 40, (i) => { const a = i / 40 * Math.PI * 2; return { x: o.x + Math.cos(a) * 3, y: o.y + 1, z: o.z + Math.sin(a) * 3, vx: Math.cos(a) * 22, vy: rnd(3, 8), vz: Math.sin(a) * 22, life: 0.9, s0: 2, s1: 0.5, c0: kind === 'claim' ? [1, 0.92, 0.6] : [0.7, 1, 0.75], c1: [1, 1, 1] }; });
    } else if (kind === 'spy') {
      emit(parts.add, 24, () => ({ x: o.x + rnd(-4, 4), y: o.y + rnd(2, 8), z: o.z + rnd(-4, 4), vx: rnd(-8, 8), vy: rnd(-2, 8), vz: rnd(-8, 8), life: rnd(0.5, 1), s0: 1.6, s1: 0.2, c0: [0.85, 0.65, 1], c1: [0.4, 0.2, 0.7] }));
    } else if (kind === 'dust' || kind === 'invasion') {
      emit(parts.norm, kind === 'invasion' ? 70 : 30, () => ({ x: o.x + rnd(-10, 10), y: o.y + 1, z: o.z + rnd(-10, 10), vx: rnd(-10, 10), vy: rnd(2, 7), vz: rnd(-10, 10), life: rnd(1.2, 2.4), s0: 4, s1: 14, c0: kind === 'invasion' ? [0.32, 0.26, 0.22] : [0.75, 0.66, 0.5], a: 0.55 }));
    } else if (kind === 'death') {
      emit(parts.norm, 30, () => ({ x: o.x + rnd(-4, 4), y: o.y + rnd(2, 6), z: o.z + rnd(-4, 4), vx: rnd(-2, 2), vy: rnd(3, 7), vz: rnd(-2, 2), life: rnd(1.5, 2.5), s0: 3, s1: 10, c0: [0.1, 0.1, 0.12], a: 0.6 }));
    }
  };
  const loops = {}; // persistent emitters: rid -> kind (revolt fires)
  function updateLoops(dt) {
    if (!lastS) return;
    for (const rid in cities) {
      const st = lastS.regions[rid];
      if (!(st.city && st.city.revolt) || Math.random() > dt * 14) continue;
      const o = at(rid);
      emit(parts.add, 1, () => ({ x: o.x + rnd(-5, 5), y: o.y + rnd(1, 4), z: o.z + rnd(-5, 5), vx: rnd(-2, 2), vy: rnd(8, 16), vz: rnd(-2, 2), life: rnd(0.7, 1.2), s0: 3, s1: 0.8, c0: [1, 0.8, 0.3], c1: [0.8, 0.1, 0] }));
      emit(parts.norm, 1, () => ({ x: o.x + rnd(-5, 5), y: o.y + 8, z: o.z + rnd(-5, 5), vx: rnd(-2, 2), vy: rnd(5, 9), vz: rnd(-2, 2), life: 3, s0: 4, s1: 14, c0: [0.3, 0.27, 0.25], a: 0.4 }));
    }
  }

  // ------------------------------------------------------------------ tweens & ghosts
  const tweens = [];
  function tween(dur, fn) { return new Promise(res => tweens.push({ t0: tNow, dur: Math.max(0.001, dur), fn, res })); }
  function updateTweens() {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i], k = Math.min(1, (tNow - tw.t0) / tw.dur);
      tw.fn(k);
      if (k >= 1) { tweens.splice(i, 1); tw.res(); }
    }
  }
  const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  Bd.moveGhost = async function (S, owner, path, unitIds, speed) {
    if (!path || path.length < 2) return;
    const first = unitIds && S.units[unitIds[0]];
    const ship = first && R().UNITS[first.type].kind === 'ship';
    const kind = ship ? 'fleet' : first && first.type === 'SIC' ? 'spy' : R().FOREIGN.includes(owner) ? 'foreign' : (owner === 'rebels' || owner === 'barbarians') ? 'native' : 'army';
    if (kind === 'spy' && lastView && !lastView.all && owner !== lastView.viewer) return;
    const g = makePiece(kind, ownerColor(S, owner), kind === 'fleet' || kind === 'spy' ? 0 : 2);
    scene.add(g);
    const pts = path.map(rid => { const r = map.byId[rid]; return V3(r.anchor[0] - W / 2, r.type === 'land' ? groundY(r.anchor[0], r.anchor[1]) : 0.2, r.anchor[1] - H / 2); });
    g.position.copy(pts[0]);
    const step = 0.5 / (speed || 1);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const ang = Math.atan2(b.x - a.x, b.z - a.z);
      g.rotation.y = kind === 'fleet' ? ang - Math.PI / 2 : 0;
      const hop = Math.min(26, a.distanceTo(b) * 0.25);
      await tween(step, k => {
        const e = ease(k); g.position.lerpVectors(a, b, e);
        if (kind !== 'fleet') g.position.y += Math.sin(Math.PI * e) * hop;
        if (i === 0 && k < 0.2) g.scale.setScalar(0.3 + k * 3.5); else g.scale.setScalar(1);
      });
    }
    Bd.burst(path[path.length - 1], 'dust');
    scene.remove(g);
  };
  Bd.wait = s => tween(s, () => {});

  // ------------------------------------------------------------------ camera & controls
  const target = V3(0, 0, 0), goal = { x: 0, z: 0, dist: 1000, yaw: 0, pitch: 0.95 };
  const cur = { x: 0, z: 0, dist: 1000, yaw: 0, pitch: 0.95 };
  let camMoving = true;
  function clampGoal() {
    goal.dist = Math.max(110, Math.min(1500, goal.dist));
    goal.pitch = Math.max(0.55, Math.min(1.45, goal.pitch));
    goal.x = Math.max(-W / 2, Math.min(W / 2, goal.x)); goal.z = Math.max(-H / 2, Math.min(H / 2, goal.z));
  }
  function applyCam() {
    target.set(cur.x, 0, cur.z);
    const d = cur.dist, p = cur.pitch;
    camera.position.set(cur.x + Math.sin(cur.yaw) * Math.cos(p) * d, Math.sin(p) * d, cur.z + Math.cos(cur.yaw) * Math.cos(p) * d);
    camera.lookAt(target);
  }
  let idle = false;
  Bd.setIdle = on => { idle = !!on; };
  function updateCam(dt) {
    if (idle) goal.yaw += dt * 0.025;
    const k = 1 - Math.exp(-dt * 7);
    let moved = false;
    for (const key of ['x', 'z', 'dist', 'yaw', 'pitch']) {
      const d = goal[key] - cur[key];
      if (Math.abs(d) > (key === 'dist' ? 0.05 : key === 'x' || key === 'z' ? 0.02 : 0.0002)) { cur[key] += d * k; moved = true; } else cur[key] = goal[key];
    }
    if (moved || camMoving) { applyCam(); needOverlay = true; }
    camMoving = moved;
  }
  Bd.home = function (instant) {
    const aspect = root.innerWidth / Math.max(1, root.innerHeight);
    Object.assign(goal, { x: 0, z: 30, dist: Math.max(780, 1060 / Math.min(1.6, aspect) * 1.25), yaw: 0, pitch: 1.02 });
    clampGoal();
    if (instant) { Object.assign(cur, goal); applyCam(); }
  };
  Bd.focus = function (rid, opt) {
    const r = map.byId[rid]; if (!r) return;
    opt = opt || {};
    goal.x = r.anchor[0] - W / 2; goal.z = r.anchor[1] - H / 2 + 10;
    if (opt.dist) goal.dist = opt.dist; else if (goal.dist > 640) goal.dist = 560;
    if (opt.screenY != null) { // show the territory at this fraction of the screen height (0 = top) instead of the centre
      const k = (0.5 - opt.screenY) * 2 * goal.dist * Math.tan(camera.fov * Math.PI / 360) / Math.max(0.3, Math.sin(goal.pitch));
      goal.x += Math.sin(goal.yaw) * k; goal.z += Math.cos(goal.yaw) * k;
    }
    clampGoal();
  };
  Bd.focusIfFar = function (rid) { // keep the action on screen without jerking the view
    const s = Bd.screenOf(rid); if (!s) return;
    const mx = root.innerWidth * 0.18, my = root.innerHeight * 0.18;
    if (s.x < mx || s.x > root.innerWidth - mx || s.y < my || s.y > root.innerHeight - my) Bd.focus(rid, { dist: Math.min(goal.dist, 700) });
  };
  Bd.zoom = f => { goal.dist *= f; clampGoal(); };
  Bd.camState = () => Object.assign({}, goal);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function worldAt(cx, cy) {
    ndc.set(cx / root.innerWidth * 2 - 1, -(cy / root.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y > -1e-4) return null;
    let h = 0, x = 0, z = 0;
    for (let i = 0; i < 4; i++) { const t = (h - o.y) / d.y; x = o.x + d.x * t; z = o.z + d.z * t; const px = x + W / 2, py = z + H / 2; h = px >= 0 && py >= 0 && px < W && py < H ? groundY(px, py) : 0; }
    return { x, z, px: x + W / 2, py: z + H / 2 };
  }
  function regionAt(cx, cy) {
    const w = worldAt(cx, cy); if (!w) return null;
    const px = Math.floor(w.px), py = Math.floor(w.py);
    if (px < 0 || py < 0 || px >= W || py >= H) return null;
    const v = map.ids[py * W + px];
    if (!v || v === map.WILD) return null;
    return map.regions[v - 1].id;
  }
  Bd.regionAt = regionAt;
  function initControls() {
    const pts = new Map(); let down = null, dragMode = null, moved = 0, pinch = null;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        down = { x: e.clientX, y: e.clientY, w: worldAt(e.clientX, e.clientY), yaw: goal.yaw, pitch: goal.pitch };
        dragMode = (e.button === 2 || e.ctrlKey || e.metaKey) ? 'rot' : 'pan'; moved = 0;
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: goal.dist, ang: Math.atan2(b.y - a.y, b.x - a.x), yaw: goal.yaw, my: (a.y + b.y) / 2, pitch: goal.pitch };
        dragMode = 'pinch';
      }
    });
    canvas.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId);
      if (!p) { // hover
        const rid = regionAt(e.clientX, e.clientY);
        if (Bd.onHover) Bd.onHover(rid, e.clientX, e.clientY);
        return;
      }
      p.x = e.clientX; p.y = e.clientY;
      if (dragMode === 'pinch' && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        goal.dist = pinch.dist * pinch.d / Math.max(10, d);
        goal.yaw = pinch.yaw - (Math.atan2(b.y - a.y, b.x - a.x) - pinch.ang);
        goal.pitch = pinch.pitch + ((a.y + b.y) / 2 - pinch.my) * 0.004;
        clampGoal(); moved = 99; return;
      }
      if (!down) return;
      moved = Math.max(moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      if (moved < 4) return;
      canvas.classList.add('dragging');
      if (dragMode === 'rot') { goal.yaw = down.yaw - (e.clientX - down.x) * 0.005; goal.pitch = down.pitch + (e.clientY - down.y) * 0.004; clampGoal(); return; }
      if (down.w) {
        const w = worldAt(e.clientX, e.clientY); if (!w) return;
        goal.x -= w.x - down.w.x; goal.z -= w.z - down.w.z; clampGoal();
        cur.x = goal.x; cur.z = goal.z; applyCam(); needOverlay = true;
      }
    });
    const up = e => {
      const wasClick = down && moved < 6 && pts.size === 1 && dragMode !== 'pinch';
      pts.delete(e.pointerId);
      if (pts.size === 0) {
        canvas.classList.remove('dragging');
        if (wasClick && e.type === 'pointerup' && Bd.onPick) Bd.onPick(regionAt(e.clientX, e.clientY), e);
        down = null; dragMode = null; pinch = null;
      }
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { if (!pts.size && Bd.onHover) Bd.onHover(null); });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const w = worldAt(e.clientX, e.clientY);
      const f = Math.exp(Math.max(-0.6, Math.min(0.6, e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016))));
      const nd = Math.max(110, Math.min(1500, goal.dist * f));
      if (w && nd < goal.dist) { const t = 1 - nd / goal.dist; goal.x += (w.x - goal.x) * t; goal.z += (w.z - goal.z) * t; }
      goal.dist = nd; clampGoal();
    }, { passive: false });
    root.addEventListener('keydown', e => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const step = goal.dist * 0.08;
      const fx = Math.cos(goal.yaw), fz = Math.sin(goal.yaw);
      const k = e.key.toLowerCase();
      if (k === 'arrowup' || k === 'w') { goal.x -= Math.sin(goal.yaw) * step; goal.z -= Math.cos(goal.yaw) * step; }
      else if (k === 'arrowdown' || k === 's') { goal.x += Math.sin(goal.yaw) * step; goal.z += Math.cos(goal.yaw) * step; }
      else if (k === 'arrowleft' || k === 'a') { goal.x -= fx * step; goal.z += fz * step; }
      else if (k === 'arrowright' || k === 'd') { goal.x += fx * step; goal.z -= fz * step; }
      else if (k === '=' || k === '+') goal.dist *= 0.85;
      else if (k === '-' || k === '_') goal.dist *= 1.18;
      else if (k === 'q') goal.yaw += 0.12; else if (k === 'e') goal.yaw -= 0.12;
      else return;
      clampGoal();
    });
  }

  // ------------------------------------------------------------------ main loop
  function loop(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; tNow += dt;
    terrainMat.uniforms.uTime.value = tNow; oceanMat.uniforms.uTime.value = tNow;
    updateCam(dt);
    updateTweens();
    updateFlashes();
    updateLoops(dt);
    updateParticles(dt);
    // pieces: grow in, glide to target, sway & bob
    for (const k in pieces) {
      const p = pieces[k], o = p.obj;
      const age = tNow - p.born;
      const s = Math.min(1, age / 0.35); if (o.scale.x < 1 || s < 1) o.scale.setScalar(Math.max(0.01, 1 - Math.pow(1 - s, 3)));
      if (o.position.distanceToSquared(p.target) > 0.01) { o.position.lerp(p.target, 1 - Math.exp(-dt * 10)); needOverlay = true; }
      if (p.kind === 'fleet') { o.position.y = 0.2 + Math.sin(tNow * 1.6 + o.position.x) * 0.35; o.rotation.z = Math.sin(tNow * 1.3 + o.position.z) * 0.04; }
      else o.rotation.y = Math.sin(tNow * 0.9 + o.position.x * 0.1) * 0.08;
    }
    for (const rid in cities) {
      const c = cities[rid]; const age = tNow - c.born;
      if (age >= 0 && age < 1.2) { const k = Math.min(1, age / 1.0); c.mesh.scale.y = Math.max(0.01, 1 - Math.pow(1 - k, 3)); if (age < 0.05) Bd.burst(rid, 'city'); }
      else if (c.mesh.scale.y !== 1) c.mesh.scale.y = 1;
    }
    if (selRing && selRing.visible) { selRing.rotation.z += dt * 0.6; selRing.material.opacity = 0.65 + 0.3 * Math.sin(tNow * 4); placeSelRing(); }
    if (needOverlay || floats.length || tweens.length) { updateOverlay(); needOverlay = false; }
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  Bd.hidePiece = (key, hide) => { if (hide) hiddenKeys[key] = true; else delete hiddenKeys[key]; if (pieces[key]) pieces[key].obj.visible = !hide; needOverlay = true; };
  Bd.info = () => ({ webgl2: renderer.capabilities.isWebGL2, calls: renderer.info.render.calls, tris: renderer.info.render.triangles });
  root.IMP_BOARD = Bd;
})(typeof window !== 'undefined' ? window : globalThis);
