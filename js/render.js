/* Imperium — WebGL board (three.js). Terrain shader with animated ownership, post-processing (bloom, vignette,
   grading), cities, unit figures with waving standards, battle figures, particles, arcs, beams, emblems, the Hun camp,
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
  const INFO_ROWS = 12;     // per-region data rows read by the terrain shader
  let tNow = 0, lastT = 0, running = true, needOverlay = true;
  const timeU = { value: 0 };
  const R = () => root.IMP_RULES;
  Bd.timeScale = 1;
  Bd.now = () => tNow;

  // ------------------------------------------------------------------ geometry helpers
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // Merges parts {g: geometry, m: matrix, c: colour, wv?: cloth wave} into one vertex-coloured geometry.
  // A cloth part gets an aWave attribute: xyz = direction it billows (mesh space), w = distance from where it is fixed (0..1).
  function mergeParts(parts) {
    let n = 0;
    const gs = parts.map(p => {
      const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
      let wave = null;
      if (p.wv) {
        const pos = g.attributes.position, cnt = pos.count;
        wave = new Float32Array(cnt * 4);
        const dir = V3(p.wv.d[0], p.wv.d[1], p.wv.d[2]).transformDirection(p.m).multiplyScalar(p.wv.a || 0.6);
        for (let k = 0; k < cnt; k++) {
          const al = Math.max(0, Math.min(1, p.wv.f(pos.getX(k), pos.getY(k), pos.getZ(k))));
          wave[k * 4] = dir.x; wave[k * 4 + 1] = dir.y; wave[k * 4 + 2] = dir.z; wave[k * 4 + 3] = al;
        }
      }
      g.applyMatrix4(p.m); n += g.attributes.position.count;
      return { g, wave };
    });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), wav = new Float32Array(n * 4);
    let o = 0;
    gs.forEach((x, i) => {
      const g = x.g, cnt = g.attributes.position.count, c = parts[i].c;
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      for (let k = 0; k < cnt; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; }
      if (x.wave) wav.set(x.wave, o * 4);
      o += cnt; g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setAttribute('aWave', new THREE.BufferAttribute(wav, 4));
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
    cone4: new THREE.ConeGeometry(1, 1, 4), cone: new THREE.ConeGeometry(1, 1, 10), sph: new THREE.SphereGeometry(1, 10, 8), prism: new THREE.CylinderGeometry(1, 1, 1, 3),
    // a gable roof: ridge along x, apex up (flat-shaded)
    gable: (() => { const g = new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).toNonIndexed(); g.computeVertexNormals(); return g; })(),
    flag: new THREE.BoxGeometry(1, 1, 1, 8, 6, 1), torus: new THREE.TorusGeometry(1, 0.18, 6, 16), bow: new THREE.TorusGeometry(1, 0.09, 4, 12, Math.PI),
    disc: new THREE.CylinderGeometry(1, 1, 1, 16)
  };
  const COL = { gold: C('#d9ad3c'), wood: C('#5a3b22'), skin: C('#d9a57a'), marble: C('#efe7d6'), stucco: C('#e6d7bb'), roof: C('#b4532a'), roof2: C('#9c4524'), stone: C('#b9ab92'), wall: C('#8d8170'), dark: C('#2b2420'), iron: C('#8b8d90'), white: C('#f4efe4') };
  const shade = (c, k) => c.clone().multiplyScalar(k);
  // cloth waves: hanging from a crossbar, fixed to a pole on its left edge, a cape, a billowing sail
  const WV_HANG = { d: [0, 0, 1], a: 0.55, f: (x, y) => 0.5 - y };
  const WV_SIDE = { d: [0, 0, 1], a: 0.75, f: x => x + 0.5 };
  const WV_CAPE = { d: [0, 0, 1], a: 0.28, f: (x, y) => 0.5 - y };
  const WV_SAIL = { d: [1, 0, 0], a: 0.45, f: (x, y, z) => 1 - Math.abs(z) * 2 };
  const WV_TAIL = { d: [1, 0, 0], a: 0.5, f: (x, y) => 0.5 - y };
  // standard materials learn to wave their cloth
  function waveMat(mat) {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = timeU;
      sh.vertexShader = 'attribute vec4 aWave;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n  float wph = modelMatrix[3].x * 0.071 + modelMatrix[3].z * 0.053;\n  transformed += aWave.xyz * aWave.w * sin(uTime * 3.4 - aWave.w * 4.2 + wph);');
    };
    return mat;
  }

  // ------------------------------------------------------------------ init
  Bd.init = function (cv, mp, overlayEl) {
    canvas = cv; map = mp; W = mp.W; H = mp.H; ov = overlayEl;
    const probe = probeGL();
    // with WebGL2 the scene is drawn into a multisampled target, so the canvas itself needs no anti-aliasing of its own
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !probe.webgl2, powerPreference: 'high-performance' });
    readGPU(probe);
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
    buildCamp();
    selRing = new THREE.Mesh(new THREE.RingGeometry(5.4, 6.6, 48), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    selRing.rotation.x = -Math.PI / 2; selRing.visible = false; scene.add(selRing);
    buildLabels();
    initControls();
    buildPost();
    Bd.setQuality(qualityMode); // sizes the canvas too
    root.addEventListener('resize', resize);
    watchVisibility();
    Bd.home(true);
    startLoop();
    return renderer.capabilities.isWebGL2;
  };
  function resize() {
    const w = root.innerWidth, h = root.innerHeight;
    renderer.setPixelRatio(pixelRatio(w, h));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); needOverlay = true;
    sizePost(); pace.settle = 40;
  }

  // ------------------------------------------------------------------ performance: GPU check, pixel budget, frame pacing
  // Which GPU draws the board, and whether it is a software renderer (no graphics card): those chug and spin the CPU fan.
  const gpu = { name: '', software: false, webgl2: false };
  const SOFT_RE = /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|\bwarp\b|mesa offscreen/i;
  function probeGL() {
    const out = { webgl2: false, caveat: false };
    const tryCtx = (kind, opts) => { try { const c = document.createElement('canvas').getContext(kind, opts); if (c) { const l = c.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } return !!c; } catch (e) { return false; } };
    out.webgl2 = tryCtx('webgl2');
    // a browser that will only give WebGL with a "major performance caveat" is drawing in software
    out.caveat = !tryCtx(out.webgl2 ? 'webgl2' : 'webgl', { failIfMajorPerformanceCaveat: true });
    return out;
  }
  function readGPU(probe) {
    const gl = renderer.getContext();
    let name = '';
    try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) { name = ''; }
    gpu.name = name.replace(/^ANGLE \((.*)\)$/, '$1').replace(/ Direct3D.*$| \(0x[0-9a-f]+\)/gi, '').slice(0, 90);
    gpu.software = SOFT_RE.test(name) || (probe.caveat && !/apple|adreno|mali|powervr|nvidia|geforce|radeon|amd|intel/i.test(name));
    gpu.webgl2 = renderer.capabilities.isWebGL2;
  }
  // Pixels drawn per frame. Auto keeps the drawing buffer within a budget (a 4K screen at 150% is 8 million pixels, which
  // makes even a fast card work hard) and scales down further if frames come late; High draws every pixel; Low draws fewer.
  const PX_BUDGET = { auto: 4.6e6, low: 2.4e6, soft: 0.6e6 };
  const SCALES = [1, 0.86, 0.74, 0.64, 0.55];
  const pace = { scale: 0, maxScale: 0, settle: 90, n: 0, miss: 0, slow: 0, fast: 0, blocked: false, refresh: 1000 / 60, rafPrev: 0, last: 0, lastBusy: 0, lastInput: -1e9, fps: 0, fpsN: 0, fpsT: 0, cap: 60, ratio: 1 };
  function pixelRatio(w, h) {
    const dpr = Math.min(root.devicePixelRatio || 1, 2), css = Math.max(1, w * h);
    let r = dpr;
    if (qualityMode !== 'high') {
      const budget = gpu.software && qualityMode === 'auto' ? PX_BUDGET.soft : qualityMode === 'low' ? PX_BUDGET.low : PX_BUDGET.auto;
      r = Math.min(dpr, Math.sqrt(budget / css));
      if (qualityMode === 'auto') r *= SCALES[pace.scale];
    }
    pace.ratio = Math.max(0.35, r);
    return pace.ratio;
  }
  function setScale(i) { pace.scale = Math.max(0, Math.min(SCALES.length - 1, i)); resize(); }
  // Auto: watch how often a frame arrives late, and trade resolution (then glow) for smoothness. Steps back up only while
  // frames are reliably on time, and never again to a level that was too slow.
  function governor(interval) {
    if (qualityMode !== 'auto' || document.hidden) return;
    if (pace.settle > 0) { pace.settle--; return; }
    const target = 1000 / pace.cap, slots = Math.max(1, Math.ceil((target - pace.refresh * 0.5) / pace.refresh - 1e-6));
    pace.n++; if (interval > pace.refresh * slots * 1.45) pace.miss++;
    if (pace.n < 90) return;
    const late = pace.miss / pace.n; pace.n = pace.miss = 0;
    if (late > 0.3) { pace.fast = 0; if (++pace.slow >= 2) { pace.slow = 0; slower(); } }
    else { pace.slow = 0; if (late < 0.03 && ++pace.fast >= 4) { pace.fast = 0; faster(); } else if (late >= 0.03) pace.fast = 0; }
  }
  function slower() {
    pace.blocked = pace.blocked || pace.scale < pace.maxScale; // it was fine one step down: stay there
    if (pace.scale < 2) setScale(pace.scale + 1);
    else if (quality === 'high' && post) { quality = 'low'; if (Bd.onQuality) Bd.onQuality('low'); pace.settle = 40; }
    else if (pace.scale < SCALES.length - 1) setScale(pace.scale + 1);
    pace.maxScale = Math.max(pace.maxScale, pace.scale);
  }
  function faster() { if (!pace.blocked && pace.scale > 0) setScale(pace.scale - 1); } // resolution comes back; glow, once dropped, stays off
  const markInput = () => { pace.lastInput = performance.now(); };
  Bd._pace = { pace, gpu, governor }; // for tests and diagnostics
  Bd.perf = () => ({ gpu: gpu.name, software: gpu.software, webgl2: gpu.webgl2, width: renderer.domElement.width, height: renderer.domElement.height, ratio: +pace.ratio.toFixed(2), dpr: root.devicePixelRatio || 1, scale: SCALES[pace.scale], fps: pace.fps, cap: pace.cap, quality, mode: qualityMode });

  // ------------------------------------------------------------------ post-processing: bloom, vignette, grading, screen flashes
  let post = null, quality = 'high', qualityMode = 'auto';
  const grade = { flash: 0, flashCol: new THREE.Color(1, 0.95, 0.85), tintK: 0, tint: new THREE.Color(0.6, 0.05, 0.02), sat: 1.07 };
  const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const fsMat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  function buildPost() {
    if (!renderer.capabilities.isWebGL2) { quality = 'low'; return; } // multisampled render targets need WebGL2
    const rt = o => new THREE.WebGLRenderTarget(4, 4, o || { depthBuffer: false });
    // the scene target needs a 24-bit depth buffer: three.js gives a depth-only target 16 bits, which cannot keep the
    // board and the ocean plane beneath it apart from far away (they fight through each other in bands). A stencil
    // buffer makes it allocate DEPTH24_STENCIL8.
    post = { rt: rt({ samples: gpu.software ? 0 : 4, stencilBuffer: true }), h: rt(), q1: rt(), q2: rt(), e1: rt(), e2: rt() };
    post.bright = fsMat('precision highp float; uniform sampler2D tDiffuse; uniform float uThr; varying vec2 vUv; void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uThr, uThr + 0.3, l), 1.0); }',
      { tDiffuse: { value: null }, uThr: { value: 0.8 } });
    post.blur = fsMat('precision highp float; uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv; void main(){ vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027; s += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.316216; s += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.070270; gl_FragColor = vec4(s, 1.0); }',
      { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } });
    const COMP = `precision highp float;
      uniform sampler2D tScene, tB1, tB2; uniform float uBloom, uVig, uFlash, uSat, uTintK; uniform vec3 uTint, uFlashCol; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        #ifndef LITE
        c += (texture2D(tB1, vUv).rgb * 0.75 + texture2D(tB2, vUv).rgb * 0.85) * uBloom;
        #endif
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, uSat);
        c = (c - 0.5) * 1.05 + 0.5;
        c *= vec3(1.025, 1.0, 0.965);
        c = mix(c, uTint * (0.35 + l), uTintK);
        vec2 d = (vUv - 0.5) * vec2(1.0, 0.86);
        c *= mix(1.0 - uVig, 1.0, smoothstep(0.82, 0.28, length(d)));
        c += uFlashCol * uFlash;
        gl_FragColor = vec4(c, 1.0);
      }`;
    const compU = () => ({ tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, uBloom: { value: 0.8 }, uVig: { value: 0.34 }, uFlash: { value: 0 }, uFlashCol: { value: grade.flashCol }, uSat: { value: grade.sat }, uTint: { value: grade.tint }, uTintK: { value: 0 } });
    post.comp = fsMat(COMP, compU());
    post.lite = fsMat(COMP, compU()); post.lite.defines = { LITE: 1 }; // low quality: grading and flashes without the glow passes
    post.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post.comp); post.quad.frustumCulled = false;
    post.scene = new THREE.Scene(); post.scene.add(post.quad);
    post.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  function sizePost() {
    if (!post) return;
    const v = renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(8, v.x), h = Math.max(8, v.y);
    post.rt.setSize(w, h); post.h.setSize(w >> 1, h >> 1);
    post.q1.setSize(w >> 2, h >> 2); post.q2.setSize(w >> 2, h >> 2); post.e1.setSize(w >> 3, h >> 3); post.e2.setSize(w >> 3, h >> 3);
  }
  function pass(mat, target) { post.quad.material = mat; renderer.setRenderTarget(target); renderer.render(post.scene, post.cam); }
  function blurInto(src, tmp, dst) {
    const u = post.blur.uniforms;
    u.tDiffuse.value = src.texture; u.uDir.value.set(1 / src.width, 0); pass(post.blur, tmp);
    u.tDiffuse.value = tmp.texture; u.uDir.value.set(0, 1 / tmp.height); pass(post.blur, dst);
  }
  function renderFrame() {
    if (!post) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    renderer.setRenderTarget(post.rt); renderer.render(scene, camera);
    if (quality !== 'high') {
      const u = post.lite.uniforms;
      u.tScene.value = post.rt.texture; u.uFlash.value = grade.flash; u.uTintK.value = grade.tintK; u.uSat.value = grade.sat;
      pass(post.lite, null); return;
    }
    post.bright.uniforms.tDiffuse.value = post.rt.texture; pass(post.bright, post.h);
    blurInto(post.h, post.q1, post.q2); blurInto(post.q2, post.e1, post.e2);
    const u = post.comp.uniforms;
    u.tScene.value = post.rt.texture; u.tB1.value = post.q2.texture; u.tB2.value = post.e2.texture;
    u.uFlash.value = grade.flash; u.uTintK.value = grade.tintK; u.uSat.value = grade.sat;
    pass(post.comp, null);
  }
  // quality: 'auto' starts with glow at a capped resolution and gives up resolution, then glow, if frames come late;
  // 'high' (every pixel, always glow) and 'low' (fewer pixels, no glow) are fixed. A software renderer starts low in auto.
  Bd.setQuality = function (mode) {
    qualityMode = mode || 'auto';
    quality = qualityMode === 'low' || !post || (qualityMode === 'auto' && gpu.software) ? 'low' : 'high';
    pace.scale = pace.maxScale = 0; pace.blocked = false; pace.slow = pace.fast = pace.n = pace.miss = 0;
    if (renderer) resize();
  };
  Bd.quality = () => quality;
  // screen-wide flashes and tints (no-ops on low quality)
  Bd.screenFlash = function (k, dur, color) { if (color) grade.flashCol.set(color); else grade.flashCol.setRGB(1, 0.95, 0.85); return tween(dur || 0.5, x => { grade.flash = k * (1 - x) * (1 - x); }).then(() => { grade.flash = 0; }); };
  Bd.screenTint = function (color, k, dur) { grade.tint.set(color); return tween(dur || 1.2, x => { grade.tintK = k * Math.sin(Math.PI * x); }).then(() => { grade.tintK = 0; }); };
  Bd.screenSat = function (s, dur) { const s0 = grade.sat; return tween(dur || 0.8, x => { grade.sat = s0 + (s - s0) * x; }); };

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
  Bd.gyW = (x, z) => groundY(x + W / 2, z + H / 2); // ground height at a world position

  const NOISE = `
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
    float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return v; }`;
  // clouds drift slowly over whole provinces, so they are worked out per vertex (every 3 map pixels) and blended
  const VERT = `
    uniform vec2 uSize; uniform float uTime; varying vec2 vMap; varying vec3 vWorld; varying float vCloud;
    ${NOISE}
    void main(){ vMap = vec2((position.x + uSize.x*0.5)/uSize.x, (position.z + uSize.y*0.5)/uSize.y);
      vCloud = fbm(vMap*uSize*0.0055 + vec2(uTime*0.006, uTime*0.0025));
      vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
  // the terrain's fixed noise (colour variation, fine texture, burn patches) never changes: drawn once into a texture at
  // twice the map's resolution, with the very same functions, instead of on every pixel of every frame
  const NOISE_K = 2;
  function bakeNoise() {
    const t = new THREE.WebGLRenderTarget(W * NOISE_K, H * NOISE_K, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    const mat = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', depthTest: false, depthWrite: false, uniforms: { uK: { value: NOISE_K } },
      fragmentShader: 'precision highp float; uniform float uK; ' + NOISE + ' void main(){ vec2 px = gl_FragCoord.xy / uK; gl_FragColor = vec4(fbm(px*0.035), fbm(px*0.19), fbm(px*0.09 + vec2(3.1, 7.7)), 1.0); }' });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false;
    const sc = new THREE.Scene(); sc.add(q);
    renderer.setRenderTarget(t); renderer.render(sc, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(null);
    mat.dispose(); q.geometry.dispose();
    return t.texture;
  }
  // info rows: 0 owner, 1 highlight, 2 flash/dim/hover/select, 3 liege, 4 revolt/threat/gold/scorch,
  // 5 previous owner, 6 previous liege, 7 sweep origin (16-bit x, y), 8 sweep progress/reach/active
  const FRAG = `
    precision highp float;
    uniform sampler2D tId; uniform sampler2D tField; uniform sampler2D tInfo; uniform sampler2D tNoise;
    uniform vec2 uSize; uniform float uTime; uniform vec3 uLight; uniform float uRows;
    varying vec2 vMap; varying vec3 vWorld; varying float vCloud;
    ${NOISE}
    vec4 info(float id, float row){ return texture2D(tInfo, vec2((id+0.5)/256.0, (row+0.5)/uRows)); }
    float by(float v){ return floor(v*255.0+0.5); }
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
      vec3 nz = texture2D(tNoise, vMap).rgb;
      float nn = nz.r;
      // ---- ownership sweep: the new colours spread like ink from the origin, with a bright front
      float ring = 0.0;
      vec4 sw = info(id,8.0);
      if (sw.b > 0.5) {
        vec4 o5 = info(id,5.0); vec4 o6 = info(id,6.0); vec4 o7 = info(id,7.0);
        vec2 org = vec2(by(o7.r)*256.0 + by(o7.g), by(o7.b)*256.0 + by(o7.a));
        float rad = sw.r * by(sw.g) * 4.0;
        float d = length(px - org) + (nn - 0.5) * 16.0;
        float inside = 1.0 - smoothstep(rad - 2.0, rad + 2.0, d);
        own = mix(o5, own, inside); lg = mix(o6, lg, inside);
        ring = (1.0 - smoothstep(0.0, 6.0, abs(d - rad))) * (1.0 - smoothstep(0.85, 1.0, sw.r));
      }
      // ---- land (skipped for open sea)
      vec3 col = vec3(0.0);
      vec3 deep = vec3(0.045,0.19,0.30);
      if (landK > 0.0) {
      float lat = vMap.y;
      float dry = smoothstep(0.56, 0.80, lat + (nn-0.5)*0.14);
      vec3 grass = mix(vec3(0.40,0.50,0.27), vec3(0.55,0.57,0.32), nn);
      vec3 sand = mix(vec3(0.80,0.69,0.47), vec3(0.87,0.77,0.55), nn);
      col = mix(grass, sand, dry);
      col = mix(col, vec3(0.50,0.45,0.39), smoothstep(0.30, 0.56, h));
      col = mix(col, vec3(0.93,0.94,0.97), smoothstep(0.62, 0.80, h + (nn-0.5)*0.12));
      col *= 0.90 + 0.18*nz.g;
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
      }
      // ---- sea (skipped inland)
      vec3 sea = deep;
      if (landK < 1.0) {
      float depth = clamp(-coast/28.0, 0.0, 1.0);
      sea = mix(vec3(0.16,0.53,0.58), deep, smoothstep(0.0, 0.9, depth));
      float w = fbm(px*0.045 + vec2(uTime*0.05, uTime*0.03));
      float w2 = fbm(px*0.12 - vec2(uTime*0.08, -uTime*0.05));
      sea *= 0.88 + 0.22*w;
      sea += pow(max(0.0, w2 - 0.56)*2.3, 3.0)*0.4;
      float foamBand = 1.0 - smoothstep(0.0, 3.2, -coast);
      sea = mix(sea, vec3(0.90,0.95,0.94), foamBand*(0.5 + 0.5*sin(-coast*2.2 + uTime*1.7 + w*8.0))*0.5);
      float dash = step(0.45, fract((px.x - px.y)*0.09));
      float sline = (1.0 - smoothstep(0.2, 0.9, provD)) * (1.0 - wild);
      sea = mix(sea, vec3(0.78,0.90,0.96), sline*dash*0.42);
      }
      vec3 c = mix(sea, col, landK);
      // ---- overlays shared by land and sea
      float hb = 1.0 - smoothstep(0.4, 7.0, provD);
      c = mix(c, hl.rgb, hl.a*(0.20 + 0.14*pulse));
      c += hl.rgb*hl.a*hb*(0.30 + 0.25*pulse);
      c = mix(c, own.rgb*1.15 + vec3(0.12), fl.r*0.45*landK);
      c = mix(c, c*0.55, fl.g);
      c *= 1.0 + 0.14*fl.b;
      c += vec3(1.0,0.93,0.75)*fl.a*hb*(0.45+0.2*pulse);
      // threat (red pulse), golden glow and scorched patches
      c = mix(c, vec3(0.95,0.22,0.12), ex.g*(0.12 + 0.10*pulse)*landK);
      c += vec3(1.0,0.28,0.12)*ex.g*hb*(0.25 + 0.3*pulse)*landK;
      c += vec3(1.0,0.80,0.40)*ex.b*(0.16 + 0.45*hb)*landK;
      float burn = smoothstep(0.42, 0.70, nz.b);
      c = mix(c, c*vec3(0.40,0.36,0.33), ex.a*burn*landK);
      c = mix(c, own.rgb*1.35 + vec3(0.10), ring*0.55*landK);   // the front: the owner's colour, lit, never a white glare
      c += vec3(1.0,0.92,0.70)*ring*0.14*landK;
      float line = 1.0 - smoothstep(0.25, 1.05, provD);
      c = mix(c, vec3(0.12,0.09,0.06), line*0.78*landK);
      c *= 1.0 - 0.32*(1.0 - smoothstep(0.0, 1.0, abs(coast)));
      float cl = smoothstep(0.56, 0.86, vCloud);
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
      uniforms: { tId: { value: idTex }, tField: { value: fieldTex }, tInfo: { value: infoTex }, tNoise: { value: bakeNoise() }, uSize: { value: new THREE.Vector2(W, H) }, uTime: timeU, uLight: { value: V3(-0.55, 0.8, -0.45) }, uRows: { value: INFO_ROWS } }
    });
    const mesh = new THREE.Mesh(geo, terrainMat); mesh.renderOrder = -2; scene.add(mesh); // drawn first, so the ocean is skipped beneath it
  }
  let oceanMat;
  function buildOcean() {
    oceanMat = new THREE.ShaderMaterial({
      uniforms: { uTime: timeU },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'precision highp float; uniform float uTime; varying vec2 vP; ' + NOISE + ' void main(){ float w = fbm(vP*0.03 + vec2(uTime*0.04, uTime*0.02)); vec3 c = vec3(0.045,0.19,0.30)*0.85*(0.9+0.2*w); float d = length(vP)/2600.0; c *= 1.0 - 0.55*smoothstep(0.3, 1.0, d); gl_FragColor = vec4(c,1.0); }'
    });
    const g = new THREE.PlaneGeometry(8000, 8000, 1, 1); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, oceanMat); m.position.y = -0.6; m.renderOrder = -1; scene.add(m);
  }

  // ------------------------------------------------------------------ region info texture
  const hex = s => { const c = C(s); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; };
  function setInfo(idx, row, r, g, b, a) { const o = (row * 256 + idx) * 4; infoData[o] = r; infoData[o + 1] = g; infoData[o + 2] = b; infoData[o + 3] = a; }
  function getInfo(idx, row, ch) { return infoData[(row * 256 + idx) * 4 + ch]; }
  const rowOf = (idx, row) => [0, 1, 2, 3].map(ch => getInfo(idx, row, ch));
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
  // ---- ownership sweeps: a region's new colours spread out from a point instead of snapping
  const sweepsOn = () => { for (const k in sweeps) return true; return false; };
  const sweeps = {};          // idx -> {t0, dur}
  const sweepFrom = {};       // rid -> map point the next ownership change spreads from
  let animOwners = true;
  Bd.animateOwners = on => { animOwners = !!on; };
  function startSweep(r, old0, old3, origin, dur) {
    const idx = r.idx;
    setInfo(idx, 5, old0[0], old0[1], old0[2], old0[3]);
    setInfo(idx, 6, old3[0], old3[1], old3[2], old3[3]);
    const ox = Math.max(0, Math.min(65535, Math.round(origin[0]))), oy = Math.max(0, Math.min(65535, Math.round(origin[1])));
    setInfo(idx, 7, ox >> 8, ox & 255, oy >> 8, oy & 255);
    const reach = Math.hypot(origin[0] - r.anchor[0], origin[1] - r.anchor[1]) + r.radius * 2.1 + 14;
    setInfo(idx, 8, 0, Math.min(255, Math.ceil(reach / 4)), 255, 0);
    sweeps[idx] = { t0: tNow, dur: dur || 1.1 };
    infoTex.needsUpdate = true;
  }
  function updateSweeps() {
    let any = false;
    for (const k in sweeps) {
      const sw = sweeps[k], idx = +k, x = Math.min(1, (tNow - sw.t0) / sw.dur);
      if (x >= 1) { setInfo(idx, 8, 255, getInfo(idx, 8, 1), 0, 0); delete sweeps[k]; }
      else setInfo(idx, 8, Math.round((1 - Math.pow(1 - x, 2.2)) * 255), getInfo(idx, 8, 1), 255, 0);
      any = true;
    }
    if (any) infoTex.needsUpdate = true;
  }
  function ownerRows(S, rid) { // [owner rgba, liege rgba] as the shader wants them
    const st = S.regions[rid], r = map.byId[rid];
    if (r.type === 'land' && st.owner && S.houses[st.owner]) {
      const c = hex(S.houses[st.owner].color), lg = S.houses[st.owner].liege, lc = lg ? hex(ownerColor(S, lg)) : [0, 0, 0];
      return [[c[0], c[1], c[2], 255], [lc[0], lc[1], lc[2], lg ? 255 : 0]];
    }
    return [[0, 0, 0, 0], [0, 0, 0, 0]];
  }
  const sameRow = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
  function edgeToward(r, fromRid) { // a point on the region's edge facing another region (where conquerors enter)
    const f = fromRid && map.byId[fromRid];
    if (!f || f === r) return r.anchor;
    const dx = f.anchor[0] - r.anchor[0], dy = f.anchor[1] - r.anchor[1], d = Math.hypot(dx, dy) || 1;
    return [r.anchor[0] + dx / d * r.radius * 0.85, r.anchor[1] + dy / d * r.radius * 0.85];
  }
  // spread S's colours over one region now, from the side facing fromRid (or from its centre)
  Bd.sweepNow = function (S, rid, fromRid, dur) {
    const r = map.byId[rid]; if (!r) return;
    const [n0, n3] = ownerRows(S, rid), o0 = rowOf(r.idx, 0), o3 = rowOf(r.idx, 3);
    if (sameRow(n0, o0) && sameRow(n3, o3)) return;
    setInfo(r.idx, 0, n0[0], n0[1], n0[2], n0[3]); setInfo(r.idx, 3, n3[0], n3[1], n3[2], n3[3]);
    startSweep(r, o0, o3, edgeToward(r, fromRid), dur);
  };
  Bd.sweepFrom = (rid, fromRid) => { const r = map.byId[rid]; if (r) sweepFrom[rid] = edgeToward(r, fromRid); };
  // ---- glows: threat (red pulse), gold, scorch — persistent base levels from the state plus short-lived effects
  const GCH = { revolt: 0, threat: 1, gold: 2, scorch: 3 };
  const glowBase = new Float32Array(256 * 4), glowOut = new Uint8Array(256 * 4);
  const glowFx = [];
  Bd.glow = function (rid, ch, v, dur) { const r = map.byId[rid]; if (r) glowFx.push({ idx: r.idx, ch: GCH[ch], v, t0: tNow, dur: dur || 1.5 }); };
  function updateGlows() {
    const acc = Float32Array.from(glowBase);
    for (let i = glowFx.length - 1; i >= 0; i--) {
      const g = glowFx[i], k = (tNow - g.t0) / g.dur;
      if (k >= 1) { glowFx.splice(i, 1); continue; }
      const env = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
      const j = g.idx * 4 + g.ch; acc[j] = Math.max(acc[j], g.v * env);
    }
    let dirty = false;
    for (const r of map.regions) {
      for (let ch = 0; ch < 4; ch++) {
        const j = r.idx * 4 + ch, v = Math.max(0, Math.min(255, Math.round(acc[j] * 255)));
        if (glowOut[j] !== v) { glowOut[j] = v; infoData[(4 * 256 + r.idx) * 4 + ch] = v; dirty = true; }
      }
    }
    if (dirty) infoTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ figures: one model per kind of unit
  const UCLS = { PG: 'guard', CA: 'cata', E: 'cav', CO: 'inf', L: 'spear', WE: 'ele', A: 'arch', B: 'siege', T: 'ship', Q: 'ship', SIC: 'spy', REB: 'rebel', LEVY: 'levy', RARCH: 'rarch', BARB: 'barb', HUN: 'hun', KING: 'king', WAR: 'barb' };
  const CLS_RANK = { king: 9, ele: 8, cata: 7, guard: 6, cav: 5, hun: 5, siege: 4, inf: 3, arch: 3, spear: 2, barb: 2, rebel: 2, rarch: 1, levy: 1, ship: 3, spy: 0 };
  const MOUNTED = new Set(['cav', 'cata', 'hun', 'king']);
  const BIG = new Set(['cav', 'cata', 'hun', 'king', 'ele', 'siege', 'ship']);
  Bd.UCLS = UCLS; Bd.CLS_RANK = CLS_RANK;
  function shipParts(P, own, k) { // a galley; k scales it
    const hull = new THREE.BoxGeometry(11, 1.7, 3.2, 6, 1, 1);
    const p = hull.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), t = Math.abs(x) / 5.5, y = p.getY(i);
      p.setZ(i, p.getZ(i) * (1 - t * t * 0.86)); p.setY(i, y + (y > 0 ? t * t * 1.1 : t * t * 0.9) + (x > 0 ? t * t * 0.4 : 0));
    }
    hull.computeVertexNormals();
    const S = (x, y, z, rx, ry, rz, sx, sy, sz) => M4(x * k, y * k, z * k, rx, ry, rz, (sx || 1) * k, (sy || 1) * k, (sz || 1) * k);
    P.push({ g: hull, m: S(0, 0.9, 0), c: C('#6e4526') });
    P.push({ g: G.box, m: S(0, 1.8, 0, 0, 0, 0, 8.4, 0.25, 2.2), c: C('#8b6038') });
    P.push({ g: G.box, m: S(0, 0.95, 1.62, 0, 0, 0, 9.4, 0.35, 0.1), c: own });
    P.push({ g: G.box, m: S(0, 0.95, -1.62, 0, 0, 0, 9.4, 0.35, 0.1), c: own });
    P.push({ g: G.cone4, m: S(6.2, 0.55, 0, 0, 0, -Math.PI / 2, 0.5, 1.4, 0.5), c: COL.gold });
    P.push({ g: G.cyl6, m: S(0.3, 5.8, 0, 0, 0, 0, 0.18, 8.2, 0.18), c: COL.wood });
    P.push({ g: G.cyl6, m: S(0.3, 9.0, 0, Math.PI / 2, 0, 0, 0.12, 5.6, 0.12), c: COL.wood });
    P.push({ g: G.flag, m: S(0.55, 6.4, 0, 0, 0, 0, 0.12, 5.2, 5.2), c: own, wv: WV_SAIL });
    P.push({ g: G.flag, m: S(0.6, 6.4, 0, 0, 0, 0, 0.13, 1.1, 5.3), c: COL.gold, wv: WV_SAIL });
    P.push({ g: G.box, m: S(-5.3, 3.1, 0, 0, 0, -0.5, 0.25, 2.8, 0.25), c: COL.wood });
    for (let i = -3; i <= 3; i++) for (const s of [1, -1]) P.push({ g: G.box, m: S(i * 1.15, 0.5, s * 2.3, s * 0.55, 0, 0, 0.14, 0.14, 2.6), c: C('#c9a06a') });
  }
  // parts of one figure in its own frame: feet at y = 0, facing +z. look: house | watch | native | foreign
  function figParts(cls, own, look) {
    const P = [], add = (g, m, c, wv) => P.push({ g, m, c, wv });
    const house = look === 'house' || look === 'watch';
    const coat = house ? shade(own, 0.6) : look === 'foreign' ? C('#5a4634') : C('#6d5a44');
    const iron = COL.iron, gold = COL.gold, wood = COL.wood;
    const helm = cls === 'guard' ? gold : house ? C('#bdb6a6') : null;
    function man(y0, o) { // body, head and headgear of a soldier standing at height y0
      o = o || {};
      add(G.cyl, M4(0, y0 + 1.3, 0, 0, 0, 0, 0.62, 2.6, 0.62), o.coat || coat);
      add(G.cyl, M4(0, y0 + 1.55, 0, 0, 0, 0, 0.66, 0.22, 0.66), C('#3a2a1c'));
      add(G.sph, M4(0, y0 + 3.05, 0, 0, 0, 0, 0.55, 0.6, 0.55), COL.skin);
      if (o.helm) add(G.sph, M4(0, y0 + 3.25, 0, 0, 0, 0, 0.6, 0.45, 0.6), o.helm);
      else if (o.hat) add(G.cone, M4(0, y0 + 3.75, 0, 0, 0, 0, 0.62, 1.1, 0.62), o.hat);
      else add(G.sph, M4(0, y0 + 3.3, -0.05, 0, 0, 0, 0.6, 0.38, 0.62), o.hair || C('#5b3f26'));
      if (o.crest) add(G.box, M4(0, y0 + 3.72, 0, 0, 0, 0, 0.16, 0.45, 1.0), o.crest);
    }
    const spear = (x, z) => { add(G.cyl6, M4(x, 3.0, z, 0, 0, 0, 0.09, 6.0, 0.09), wood); add(G.cone4, M4(x, 6.3, z, 0, 0, 0, 0.22, 0.7, 0.22), iron); };
    switch (cls) {
      case 'inf': case 'guard': case 'spear': {
        man(0, { helm, crest: cls === 'guard' ? C('#c0392b') : null, coat: cls === 'guard' ? C('#7a1c2c') : coat });
        if (cls === 'spear') add(G.disc, M4(-0.5, 1.7, 0.72, Math.PI / 2, 0, 0, 1.0, 0.18, 1.0), own);
        else { add(G.box, M4(-0.5, 1.6, 0.74, 0, 0, 0, 1.5, 2.15, 0.22), own); add(G.sph, M4(-0.5, 1.6, 0.86, 0, 0, 0, 0.22, 0.22, 0.12), gold); }
        spear(0.72, 0.15);
        if (cls === 'guard') add(G.flag, M4(0, 2.3, -0.62, 0.08, 0, 0, 1.3, 2.4, 0.1), C('#5b1d6e'), WV_CAPE);
        break;
      }
      case 'arch': case 'rarch': {
        man(0, { helm: cls === 'arch' && house ? C('#8a6a44') : null, coat: cls === 'rarch' ? C('#6b5a46') : coat });
        add(G.bow, M4(-0.75, 2.3, 0.45, 0, Math.PI / 2, Math.PI / 2, 1.25, 1.25, 1.25), C('#6a4426'));
        add(G.cyl6, M4(0.25, 2.4, -0.55, 0.3, 0, 0, 0.26, 1.5, 0.26), C('#7a5230'));
        add(G.box, M4(0, 1.95, 0.5, 0, 0, 0, 0.9, 0.7, 0.2), own);
        break;
      }
      case 'cav': case 'cata': case 'hun': case 'king': {
        const hc = cls === 'cata' ? C('#7d7f84') : cls === 'hun' || cls === 'king' ? C('#3b2a1f') : C('#7a4b2a');
        add(G.box, M4(0, 2.35, 0, 0, 0, 0, 1.3, 1.45, 3.7), hc);
        add(G.box, M4(0, 3.25, 1.75, -0.55, 0, 0, 0.72, 1.7, 0.8), hc);
        add(G.box, M4(0, 3.95, 2.35, 0.45, 0, 0, 0.6, 0.62, 1.35), hc);
        for (const [lx, lz] of [[-0.42, 1.3], [0.42, 1.3], [-0.42, -1.3], [0.42, -1.3]]) add(G.box, M4(lx, 0.85, lz, 0, 0, 0, 0.3, 1.7, 0.32), shade(hc, 0.8));
        add(G.box, M4(0, 2.3, -2.05, 0.55, 0, 0, 0.24, 1.3, 0.24), C('#2a1d14'));
        add(G.box, M4(0, 2.95, -0.15, 0, 0, 0, 1.42, 0.7, 1.5), own);
        add(G.cyl, M4(0, 3.95, -0.25, 0, 0, 0, 0.5, 1.5, 0.5), cls === 'cata' ? C('#8b8d90') : coat);
        add(G.sph, M4(0, 5.0, -0.25, 0, 0, 0, 0.46, 0.5, 0.46), COL.skin);
        if (cls === 'hun' || cls === 'king') {
          add(G.cone, M4(0, 5.45, -0.25, 0, 0, 0, 0.5, 0.9, 0.5), C('#5a3d24'));
          add(G.bow, M4(-0.6, 4.2, 0.2, 0, Math.PI / 2, Math.PI / 2, 1.05, 1.05, 1.05), C('#5a3a20'));
          if (cls === 'king') { add(G.cyl, M4(0, 5.55, -0.25, 0, 0, 0, 0.55, 0.32, 0.55), gold); add(G.flag, M4(0, 4.0, -0.8, 0.1, 0, 0, 1.3, 2.1, 0.08), C('#8a1a1a'), WV_CAPE); }
        } else {
          add(G.sph, M4(0, 5.18, -0.25, 0, 0, 0, 0.5, 0.38, 0.5), cls === 'cata' ? iron : helm || iron);
          add(G.cyl6, M4(0.55, 4.6, 0.5, 0.42, 0, 0, 0.08, 6.0, 0.08), wood); add(G.cone4, M4(0.55, 7.35, 1.75, 0.42, 0, 0, 0.18, 0.6, 0.18), iron);
          add(G.box, M4(-0.58, 4.0, -0.1, 0, 0, 0, 0.18, 1.2, 1.0), own);
        }
        break;
      }
      case 'ele': {
        const ec = C('#8f8983');
        add(G.sph, M4(0, 3.3, 0, 0, 0, 0, 1.9, 1.7, 2.7), ec);
        for (const [lx, lz] of [[-0.95, 1.2], [0.95, 1.2], [-0.95, -1.25], [0.95, -1.25]]) add(G.cyl, M4(lx, 1.15, lz, 0, 0, 0, 0.5, 2.3, 0.5), shade(ec, 0.88));
        add(G.sph, M4(0, 4.0, 2.45, 0, 0, 0, 1.15, 1.2, 1.1), ec);
        add(G.box, M4(-1.05, 4.0, 2.1, 0, 0.35, 0, 0.14, 1.4, 1.1), shade(ec, 0.9)); add(G.box, M4(1.05, 4.0, 2.1, 0, -0.35, 0, 0.14, 1.4, 1.1), shade(ec, 0.9));
        add(G.cone, M4(0, 2.45, 3.3, Math.PI - 0.2, 0, 0, 0.36, 2.8, 0.36), ec);
        add(G.cone, M4(-0.42, 3.15, 3.25, 1.75, 0, 0, 0.12, 1.1, 0.12), COL.white); add(G.cone, M4(0.42, 3.15, 3.25, 1.75, 0, 0, 0.12, 1.1, 0.12), COL.white);
        add(G.box, M4(0, 5.35, -0.2, 0, 0, 0, 1.9, 1.15, 2.0), own);
        add(G.box, M4(0, 5.98, -0.2, 0, 0, 0, 2.05, 0.18, 2.15), gold);
        add(G.cyl6, M4(0.8, 6.9, -0.9, 0, 0, 0, 0.07, 2.4, 0.07), wood);
        add(G.flag, M4(1.3, 7.6, -0.9, 0, 0, 0, 1.0, 0.7, 0.06), own, WV_SIDE);
        break;
      }
      case 'siege': {
        add(G.box, M4(0, 1.0, 0, 0, 0, 0, 1.3, 0.45, 3.1), wood);
        for (const [lx, lz] of [[-0.8, 0.9], [0.8, 0.9], [-0.8, -0.9], [0.8, -0.9]]) add(G.cyl, M4(lx, 0.8, lz, 0, 0, Math.PI / 2, 0.78, 0.22, 0.78), C('#4a3020'));
        add(G.box, M4(0, 1.75, 0.6, 0, 0, 0, 0.5, 1.1, 0.5), wood);
        add(G.box, M4(-0.85, 2.35, 0.75, 0, 0.32, 0, 1.8, 0.24, 0.3), C('#6e4a2a')); add(G.box, M4(0.85, 2.35, 0.75, 0, -0.32, 0, 1.8, 0.24, 0.3), C('#6e4a2a'));
        add(G.cyl6, M4(0, 2.5, 0.4, Math.PI / 2, 0, 0, 0.08, 3.0, 0.08), wood); add(G.cone4, M4(0, 2.5, 1.95, Math.PI / 2, 0, 0, 0.16, 0.5, 0.16), iron);
        add(G.box, M4(0, 1.3, -0.6, 0, 0, 0, 1.35, 0.3, 1.3), own);
        break;
      }
      case 'barb': case 'rebel': case 'levy': {
        man(0, { coat: cls === 'levy' ? C('#7a6a52') : look === 'foreign' ? C('#5a4634') : C('#6d5a44'), hair: C('#6b4423') });
        if (cls === 'levy') {
          add(G.cyl6, M4(0.7, 2.6, 0.2, 0, 0, 0, 0.08, 5.2, 0.08), wood);
          add(G.box, M4(0.7, 5.2, 0.2, 0, 0, 0, 0.8, 0.1, 0.1), iron);
          for (const dx of [-0.35, 0, 0.35]) add(G.cyl6, M4(0.7 + dx, 5.6, 0.2, 0, 0, 0, 0.05, 0.8, 0.05), iron);
        } else if (cls === 'rebel') {
          spear(0.72, 0.15);
          add(G.disc, M4(-0.5, 1.7, 0.72, Math.PI / 2, 0, 0, 0.9, 0.16, 0.9), own);
        } else {
          add(G.cyl6, M4(0.7, 2.2, 0.35, 0.25, 0, 0, 0.08, 2.8, 0.08), wood);
          add(G.box, M4(0.7, 3.45, 0.68, 0.25, 0, 0, 0.12, 0.7, 0.8), iron);
          add(G.disc, M4(-0.5, 1.7, 0.72, Math.PI / 2, 0, 0, 1.05, 0.18, 1.05), own);
          add(G.sph, M4(-0.5, 1.7, 0.84, 0, 0, 0, 0.2, 0.2, 0.12), iron);
        }
        break;
      }
      case 'spy': {
        add(G.cone, M4(0, 1.9, 0, 0, 0, 0, 1.05, 3.8, 1.05), C('#24201e'));
        add(G.sph, M4(0, 3.7, 0, 0, 0, 0, 0.6, 0.62, 0.6), C('#24201e'));
        add(G.box, M4(0.75, 2.1, 0.55, 0, 0, 0.7, 0.14, 1.5, 0.12), iron);
        add(G.box, M4(0, 1.2, 0.55, 0, 0, 0, 0.9, 0.3, 0.1), own);
        break;
      }
      case 'ship': shipParts(P, own, 0.62); break;
      default: man(0, { helm }); spear(0.72, 0.15);
    }
    return P;
  }
  const figCache = {};
  function figGeo(cls, color, look) {
    const key = cls + '|' + color + '|' + look;
    return figCache[key] || (figCache[key] = mergeParts(figParts(cls, C(color), look)));
  }
  function lookOf(owner) { return owner === 'watch' ? 'watch' : R().FOREIGN.includes(owner) ? 'foreign' : (owner === 'rebels' || owner === 'barbarians') ? 'native' : 'house'; }
  Bd.lookOf = lookOf;
  // which figures stand on a stack's base: up to three, the most numerous kinds first
  function stackFigs(units) {
    const cnt = {};
    for (const u of units) { const c = UCLS[u.type] || 'inf'; cnt[c] = (cnt[c] || 0) + 1; }
    const order = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || (CLS_RANK[b] || 0) - (CLS_RANK[a] || 0));
    const nf = units.length <= 1 ? 1 : units.length <= 3 ? 2 : 3, out = [];
    for (let i = 0; out.length < nf && i < 24; i++) { const c = order[i % order.length]; if (cnt[c] > 0) { out.push(c); cnt[c]--; } }
    return out;
  }
  Bd.stackFigs = stackFigs;

  // ------------------------------------------------------------------ board pieces (one per stack)
  const pieceMat = waveMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 }));
  const geoCache = {};
  function pieceGeo(kind, color, figs) {
    const key = kind + color + figs;
    if (geoCache[key]) return geoCache[key];
    const own = C(color), parts = [];
    if (kind === 'fleet') shipParts(parts, own, 1);
    else if (kind === 'spy') {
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
        parts.push({ g: G.flag, m: M4(0, 9.9, 0, 0, 0, 0, 5.2, 4.4, 0.16), c: own, wv: WV_HANG });
        parts.push({ g: G.flag, m: M4(0, 7.55, 0, 0, 0, 0, 5.3, 0.45, 0.2), c: COL.gold, wv: { d: [0, 0, 1], a: 0.55, f: () => 1 } });
        parts.push({ g: G.flag, m: M4(0, 10.1, 0.12, 0, 0, 0, 1.6, 1.6, 0.12), c: COL.gold, wv: { d: [0, 0, 1], a: 0.55, f: () => 0.5 } });
        parts.push({ g: G.sph, m: M4(0, 14.5, 0, 0, 0, 0, 0.75, 0.75, 0.75), c: COL.gold });
        parts.push({ g: G.box, m: M4(-1.1, 14.7, 0, 0, 0, 0.45, 2.1, 0.42, 0.3), c: COL.gold });
        parts.push({ g: G.box, m: M4(1.1, 14.7, 0, 0, 0, -0.45, 2.1, 0.42, 0.3), c: COL.gold });
        parts.push({ g: G.torus, m: M4(0, 13.3, 0, 0, 0, 0, 0.9, 0.9, 0.9), c: COL.gold });
      } else if (kind === 'watch') {
        parts.push({ g: G.cyl6, m: M4(0, 12.2, 0, 0, 0, Math.PI / 2, 0.17, 5.6, 0.17), c: COL.gold });
        parts.push({ g: G.flag, m: M4(0, 9.9, 0, 0, 0, 0, 5.2, 4.4, 0.16), c: C('#5b1d6e'), wv: WV_HANG });
        parts.push({ g: G.flag, m: M4(0, 9.9, 0.12, 0, 0, 0, 0.6, 3.4, 0.12), c: COL.gold, wv: WV_HANG });
        parts.push({ g: G.flag, m: M4(0, 10.3, 0.12, 0, 0, 0, 2.6, 0.6, 0.12), c: COL.gold, wv: { d: [0, 0, 1], a: 0.55, f: () => 0.36 } });
        parts.push({ g: G.cone, m: M4(0, 14.6, 0, 0, 0, 0, 0.6, 1.4, 0.6), c: COL.gold });
      } else if (foreign) {
        parts.push({ g: G.cone, m: M4(0, 11.5, 0, Math.PI, 0, 0, 0.9, 4.6, 0.9), c: C('#d8cbb0') });
        parts.push({ g: G.sph, m: M4(0, 14.2, 0, 0, 0, 0, 1.1, 1.0, 1.1), c: C('#e8dfca') });
        parts.push({ g: G.cone, m: M4(-1.3, 15.2, 0, 0, 0, 0.9, 0.35, 1.9, 0.35), c: C('#e8dfca') });
        parts.push({ g: G.cone, m: M4(1.3, 15.2, 0, 0, 0, -0.9, 0.35, 1.9, 0.35), c: C('#e8dfca') });
        parts.push({ g: G.flag, m: M4(1.6, 11.6, 0, 0, 0, 0, 3.2, 2.4, 0.12), c: own, wv: WV_SIDE });
      } else {
        parts.push({ g: G.flag, m: M4(1.8, 12.0, 0, 0, 0, -0.12, 3.4, 2.6, 0.12), c: shade(own, 1.25), wv: WV_SIDE });
        parts.push({ g: G.cyl6, m: M4(0, 14.4, 0, 0, 0, 0, 0.12, 1.6, 0.12), c: COL.iron });
        parts.push({ g: G.cyl6, m: M4(-0.55, 14.6, 0, 0, 0, 0, 0.1, 1.2, 0.1), c: COL.iron });
        parts.push({ g: G.cyl6, m: M4(0.55, 14.6, 0, 0, 0, 0, 0.1, 1.2, 0.1), c: COL.iron });
        parts.push({ g: G.box, m: M4(0, 14.0, 0, 0, 0, 0, 1.3, 0.14, 0.14), c: COL.iron });
      }
      const look = kind === 'army' ? 'house' : kind === 'watch' ? 'watch' : foreign ? 'foreign' : 'native';
      const list = figs ? figs.split(',') : [];
      list.forEach((cls, i) => {
        const n = list.length, a = (i / n) * Math.PI * 2 + 0.6 + (n === 1 ? 0.35 : 0);
        const rr = MOUNTED.has(cls) || cls === 'ele' ? 2.1 : 2.4, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        const sc = cls === 'ele' ? 0.56 : MOUNTED.has(cls) ? 0.7 : cls === 'siege' ? 0.85 : 0.95;
        const Pm = M4(x, 1.2, z, 0, Math.PI / 2 - a, 0, sc, sc, sc);
        for (const fp of figParts(cls, own, look)) parts.push({ g: fp.g, m: Pm.clone().multiply(fp.m), c: fp.c, wv: fp.wv });
      });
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
  // a single free-standing figure for battles, marches and musters (world coordinates; caller positions it)
  Bd.fig = function (cls, color, look, scale) {
    const g = new THREE.Group();
    const sc = scale || 0.85;
    const m = new THREE.Mesh(figGeo(cls, color, look || 'house'), pieceMat); m.scale.setScalar(sc); g.add(m);
    const s = new THREE.Mesh(shadowGeo, shadowMat); s.scale.setScalar(sc * (cls === 'ship' ? 9 : BIG.has(cls) ? 6.5 : 4.2)); s.position.y = 0.12; g.add(s);
    g.userData = { mesh: m, shadow: s, cls, color };
    scene.add(g);
    return g;
  };
  Bd.dropFig = g => { if (g && g.parent) g.parent.remove(g); };
  Bd.isMounted = cls => MOUNTED.has(cls);
  Bd.isBig = cls => BIG.has(cls);

  // ------------------------------------------------------------------ cities
  function rng32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function cityRadius(size) { return 3 + Math.sqrt(size) * 2.3; }
  Bd.cityRadius = cityRadius;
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
      parts.push({ g: G.flag, m: M4(4.95, y0 + 8.1, 2.4, 0, 0, 0, 2.2, 1.5, 0.1), c: own, wv: WV_SIDE });
    }
    for (let i = start; i < n; i++) { // houses: stucco blocks under terracotta gable roofs, aligned in loose streets
      const rr = rc * Math.sqrt((i + 0.6) / n), a = i * 2.39996 + r.idx;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const w = 1.9 + rand() * 1.4, d = 1.3 + rand() * 0.8, h = 1.1 + rand() * 1.5 * (1.25 - rr / rc * 0.6);
      const y0 = gy(x, z), rot = Math.round((a + rand() * 0.6) / (Math.PI / 2)) * (Math.PI / 2) + 0.3;
      parts.push({ g: G.box, m: M4(x, y0 + h / 2, z, 0, rot, 0, w, h, d), c: rand() < 0.75 ? COL.stucco : COL.marble });
      parts.push({ g: G.gable, m: M4(x, y0 + h + 0.3, z, 0, rot, 0, w * 1.1, 0.6, d * 0.68), c: rand() < 0.5 ? COL.roof : COL.roof2 });
    }
    if (size >= 6) { // walls with towers
      const rw = rc + 1.6, segs = Math.max(10, Math.round(rw * 1.4));
      for (let i = 0; i < segs; i++) {
        const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2, am = (a0 + a1) / 2;
        const x = Math.cos(am) * rw, z = Math.sin(am) * rw, len = 2 * rw * Math.sin(Math.PI / segs) + 0.15;
        parts.push({ g: G.box, m: M4(x, gy(x, z) + 0.9, z, 0, -am + Math.PI / 2, 0, len, 1.8, 0.6), c: COL.wall });
        if (i % 3 === 0) {
          const tx = Math.cos(a0) * rw, tz = Math.sin(a0) * rw, ty = gy(tx, tz);
          parts.push({ g: G.cyl, m: M4(tx, ty + 1.35, tz, 0, 0, 0, 0.85, 2.7, 0.85), c: COL.wall });
          parts.push({ g: G.cone, m: M4(tx, ty + 2.85, tz, 0, 0, 0, 0.85, 0.9, 0.85), c: own });
        }
      }
    }
    return mergeParts(parts);
  }
  const cityMat = waveMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.02 }));
  const cityMatBurnt = waveMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0, color: 0x8d8078 }));
  const cities = {}; // rid -> {mesh, key, born, pulse, shake, size}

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
    parts.push({ g: G.flag, m: M4(1.4, y0 + 12.3, 0, 0, 0, 0, 2.8, 1.8, 0.1), c: purple, wv: WV_SIDE });
    fort = new THREE.Mesh(mergeParts(parts), cityMat);
    fort.position.set(ax - W / 2, 0, az - H / 2);
    scene.add(fort);
  }

  // ------------------------------------------------------------------ the Hun camp beyond the Danube (shown while a horde gathers)
  let camp = null, campArrow = null;
  function wildLand(px, py) {
    const x = Math.round(px), y = Math.round(py);
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    return map.ids[y * W + x] === map.WILD && map.field[(y * W + x) * 4 + 1] > 140;
  }
  function findWild(p, rad) { // nearest open land beyond the frontier
    for (let d = 0; d <= rad; d += 3) for (let a = 0; a < 16; a++) {
      const x = p[0] + Math.cos(a / 16 * Math.PI * 2) * d, y = p[1] + Math.sin(a / 16 * Math.PI * 2) * d;
      if (wildLand(x, y) && wildLand(x + 14, y) && wildLand(x - 14, y) && wildLand(x, y + 12) && wildLand(x, y - 12)) return [x, y];
    }
    return null;
  }
  Bd.findWild = findWild;
  function buildCamp() {
    const pos = findWild([585, 232], 70); if (!pos || !map.byId.noricum) return;
    const parts = [], gy = (x, z) => groundY(pos[0] + x, pos[1] + z);
    const hide = [C('#6b5a48'), C('#5a4a3a'), C('#7a6650')];
    [[0, 0], [9, -4], [-8, -5], [4, 8], [-6, 7], [13, 6], [-13, 3], [-2, -11], [10, -12]].forEach(([x, z], i) => {
      const y = gy(x, z);
      parts.push({ g: G.cone, m: M4(x, y + 2.0, z, 0, i, 0, 2.6, 4.0, 2.6), c: hide[i % 3] });
      parts.push({ g: G.cyl6, m: M4(x, y + 4.4, z, 0, 0, 0, 0.1, 1.4, 0.1), c: COL.wood });
    });
    const y0 = gy(2, 1);
    parts.push({ g: G.cyl6, m: M4(2, y0 + 8, 1, 0, 0, 0, 0.18, 16, 0.18), c: COL.wood });
    parts.push({ g: G.cyl, m: M4(2, y0 + 15.4, 1, 0, 0, 0, 0.55, 0.55, 0.55), c: COL.gold });
    parts.push({ g: G.flag, m: M4(2, y0 + 13.2, 1, 0, 0, 0, 1.0, 3.6, 1.0), c: C('#1e1a18'), wv: WV_TAIL });
    parts.push({ g: G.flag, m: M4(2.9, y0 + 12.8, 1, 0, 0, 0, 0.6, 3.0, 0.6), c: C('#3a2a20'), wv: WV_TAIL });
    camp = new THREE.Group();
    camp.add(new THREE.Mesh(mergeParts(parts), pieceMat));
    for (const [x, z, r] of [[-3, 13, 0.4], [6, 15, -0.3], [-15, -6, 2.2], [16, -3, -1.9], [0, -16, 3.1]]) {
      const f = new THREE.Mesh(figGeo('hun', '#2b2321', 'foreign'), pieceMat); f.position.set(x, gy(x, z), z); f.rotation.y = r; f.scale.setScalar(1.15); camp.add(f);
    }
    camp.position.set(pos[0] - W / 2, 0, pos[1] - H / 2);
    camp.visible = false; scene.add(camp);
    camp.userData = { px: pos[0], py: pos[1], fires: [[3, -3], [-4, 3], [8, 2], [-9, -1]] };
    const nr = map.byId.noricum;
    campArrow = groundArrow([pos[0], pos[1] + 10], [nr.anchor[0] + 4, nr.anchor[1] - 12], '#ff3a26', 5.5);
    campArrow.visible = false;
  }
  Bd.campPos = () => camp ? [camp.userData.px, camp.userData.py] : null;
  // a flat arrow drawn on the ground from map point a to b, with marching dashes
  function groundArrow(a, b, color, width) {
    const N = 48, dx = b[0] - a[0], dy = b[1] - a[1];
    const mid = [(a[0] + b[0]) / 2 - dy * 0.18, (a[1] + b[1]) / 2 + dx * 0.18];
    const pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * mid[0] + t * t * b[0], u * u * a[1] + 2 * u * t * mid[1] + t * t * b[1]]); }
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const p = pts[i], q = pts[Math.min(N, i + 1)], o = pts[Math.max(0, i - 1)];
      let tx = q[0] - o[0], ty = q[1] - o[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const t = i / N, head = t > 0.8 ? (1 - t) / 0.2 * 2.2 : 1, w = width * (t > 0.8 ? head : 0.55 + 0.45 * Math.min(1, t * 6));
      for (const s of [-1, 1]) { const x = p[0] - ty * w * s, z = p[1] + tx * w * s; pos.push(x - W / 2, groundY(x, z) + 1.0, z - H / 2); uv.push(t, (s + 1) / 2); }
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: C(color) }, uTime: timeU, uA: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uCol; uniform float uTime, uA; varying vec2 vUv; void main(){ float edge = 1.0 - smoothstep(0.35, 0.5, abs(vUv.y - 0.5)); float dash = 0.45 + 0.55 * step(0.4, fract(vUv.x * 9.0 - uTime * 1.2)); float a = edge * dash * smoothstep(0.0, 0.08, vUv.x) * (0.55 + 0.25 * sin(uTime * 5.0)) * uA; gl_FragColor = vec4(uCol, a); }'
    });
    const m = new THREE.Mesh(g, mat); m.renderOrder = 2; scene.add(m);
    return m;
  }
  Bd.groundArrow = function (fromRid, toRid, color) {
    const a = map.byId[fromRid], b = map.byId[toRid]; if (!a || !b) return null;
    const m = groundArrow(a.anchor, b.anchor, color || '#ff3a26', 4.5);
    return { mesh: m, remove: () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }, fade: d => tween(d || 0.5, k => { m.material.uniforms.uA.value = 1 - k; }).then(() => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }) };
  };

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
  const suppressed = {}; // rid -> Set of owners whose stacks a battle scene replaces with its own figures
  Bd.suppress = function (rid, owners) { if (owners) suppressed[rid] = new Set(owners); else delete suppressed[rid]; applyVisibility(); };
  function applyVisibility() {
    for (const k in pieces) {
      const p = pieces[k], s = suppressed[p.rid];
      p.obj.visible = !(hiddenKeys[k] || (s && s.has(p.owner)));
    }
    needOverlay = true;
  }
  let campCount = 0, campAnim = false;
  // the camp appears (tents rise) or empties (shrinks away) at the moment a horde gathers or rides out
  Bd.campShow = function (count, on) {
    if (!camp) return Promise.resolve();
    campAnim = true;
    if (count != null) campCount = count;
    if (campBadge) campBadge.innerHTML = IC.icon('horse') + campCount + ' <i>strike next round</i>';
    camp.visible = true; campArrow.visible = !!on;
    needOverlay = true;
    return tween(on ? 0.7 : 0.5, k => { const e = on ? easeBack(k) : 1 - easeIn(k); camp.scale.set(Math.max(0.01, on ? e : e), Math.max(0.01, on ? e : e), Math.max(0.01, on ? e : e)); }).then(() => { campAnim = false; if (!on) { camp.visible = false; campArrow.visible = false; camp.scale.setScalar(1); } needOverlay = true; });
  };
  Bd.sync = function (S, view) {
    const first = !lastS;
    lastS = S; lastView = view;
    // region ownership: changes spread across the region instead of snapping (unless many change at once)
    const changes = [];
    for (const r of map.regions) {
      const st = S.regions[r.id];
      const [n0, n3] = ownerRows(S, r.id), o0 = rowOf(r.idx, 0), o3 = rowOf(r.idx, 3);
      if (!sameRow(n0, o0) || !sameRow(n3, o3)) changes.push({ r, o0, o3 });
      setInfo(r.idx, 0, n0[0], n0[1], n0[2], n0[3]); setInfo(r.idx, 3, n3[0], n3[1], n3[2], n3[3]);
      // persistent glows: revolts burn red, a gathering horde threatens Noricum, raiders threaten where they stand, sacked land smoulders
      const gi = r.idx * 4;
      glowBase[gi] = st.city && st.city.revolt ? 1 : 0; glowBase[gi + 1] = 0; glowBase[gi + 3] = 0;
      if (st.city && st.city.sackedR != null && st.city.sackedR >= S.round - 1) glowBase[gi + 3] = st.city.sackedR === S.round ? 0.9 : 0.55;
    }
    for (const k in S.units) { const u = S.units[k]; if (R().FOREIGN.includes(u.owner) && map.byId[u.loc]) glowBase[map.byId[u.loc].idx * 4 + 1] = 0.75; }
    if (S.horde && S.horde.length && map.byId.noricum) glowBase[map.byId.noricum.idx * 4 + 1] = 0.85;
    if (S.battle && map.byId[S.battle.region]) glowBase[map.byId[S.battle.region].idx * 4 + 1] = 0.9;
    if (!first && animOwners && changes.length && changes.length <= 16) for (const ch of changes) startSweep(ch.r, ch.o0, ch.o3, sweepFrom[ch.r.id] || ch.r.anchor, 1.1);
    for (const k in sweepFrom) delete sweepFrom[k];
    infoTex.needsUpdate = true;
    // cities
    const seen = {};
    for (const r of map.regions) if (S.regions[r.id].city) { seen[r.id] = true; syncCity(S, r, first); }
    for (const rid in cities) if (!seen[rid]) { scene.remove(cities[rid].mesh); cities[rid].mesh.geometry.dispose(); delete cities[rid]; }
    // the Hun camp
    campCount = 0;
    if (S.horde) for (const hd of S.horde) campCount += (hd.extra || 0) + hd.groups.reduce((a, g) => a + g.size + 1, 0);
    if (camp && !campAnim) { camp.visible = campCount > 0; campArrow.visible = campCount > 0; camp.scale.setScalar(1); }
    // stacks
    const groups = groupStacks(S, view); layout(S, groups);
    const next = {};
    for (const k in groups) {
      const g = groups[k];
      const color = g.kind === 'watch' ? '#5b1d6e' : ownerColor(S, g.owner);
      const figs = g.kind === 'fleet' || g.kind === 'spy' ? '' : stackFigs(g.units).join(',');
      let p = pieces[k];
      const gk = g.kind + color + figs;
      if (p && p.gk !== gk) { scene.remove(p.obj); p.regrow = true; p = Object.assign({}, p, { obj: makePiece(g.kind, color, figs), gk, born: tNow - 0.12 }); p.obj.scale.setScalar(0.88); p.obj.position.copy(pieces[k].obj.position); scene.add(p.obj); delete pieces[k]; }
      else if (!p) { p = { obj: makePiece(g.kind, color, figs), gk, born: tNow }; p.obj.scale.setScalar(0.01); scene.add(p.obj); }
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
    applyVisibility();
    buildBadges(S, view);
    placeSelRing();
    needOverlay = true;
  };
  // build, grow, shrink or scorch one city to match S (sync calls this; scenes call it to show a change at the moment it happens)
  function syncCity(S, r, first) {
    const st = S.regions[r.id];
    if (!st.city) { const ex = cities[r.id]; if (ex) { scene.remove(ex.mesh); ex.mesh.geometry.dispose(); delete cities[r.id]; } return; }
    const oc = st.owner ? ownerColor(S, st.owner) : null;
    const key = st.city.size + '|' + oc + '|' + (st.city.capitalOf || '');
    const burnt = st.city.sackedR != null && st.city.sackedR >= S.round - 1;
    const ex = cities[r.id];
    if (ex && ex.key === key) { ex.mesh.material = burnt ? cityMatBurnt : cityMat; return; }
    if (ex) { scene.remove(ex.mesh); ex.mesh.geometry.dispose(); }
    const mesh = new THREE.Mesh(cityGeo(r, st.city, oc), burnt ? cityMatBurnt : cityMat);
    mesh.position.set(r.anchor[0] - W / 2, 0, r.anchor[1] - H / 2);
    scene.add(mesh);
    const c = cities[r.id] = { mesh, key, born: ex || first ? -10 : tNow, size: st.city.size };
    if (ex && !first) { if (st.city.size > ex.size) c.pulse = tNow; else if (st.city.size < ex.size) c.shake = tNow; }
    if (!ex && !first) mesh.scale.set(1, 0.01, 1);
  }
  Bd.syncCity = function (S, rid) { const r = map.byId[rid]; if (r && r.type === 'land') { syncCity(S, r, false); if (lastS) buildBadges(lastS, lastView); needOverlay = true; } };
  Bd.cityShake = rid => { if (cities[rid]) cities[rid].shake = tNow; };
  Bd.cityPulse = rid => { if (cities[rid]) cities[rid].pulse = tNow; };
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

  // ------------------------------------------------------------------ overlay (labels, badges, markers, floating text, emblems)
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
      .rl .cp.burnt{background:#4a2418;color:#ffb48a}
      .sb{pointer-events:auto;cursor:pointer;display:flex;align-items:center;gap:3px;padding:2px 7px 2px 3px;border-radius:12px;background:var(--c);color:#fff;font:800 13px/18px 'Alegreya Sans',sans-serif;box-shadow:0 0 0 1.5px rgba(255,236,190,.9),0 2px 6px rgba(0,0,0,.45);text-shadow:0 1px 1px rgba(0,0,0,.5);transition:opacity .2s, filter .2s}
      .sb svg{width:14px;height:14px}
      .sb .cg{font-size:11px;opacity:.9;display:inline-flex;align-items:center;gap:1px}
      .sb.spent{filter:saturate(.35) brightness(.85)}
      .sb.ready::after{content:"";position:absolute;right:-3px;top:-3px;width:9px;height:9px;border-radius:50%;background:#58e08a;box-shadow:0 0 0 1.5px #fff,0 0 8px #58e08a}
      .sb.sel{box-shadow:0 0 0 2.5px #ffe9a8,0 0 14px rgba(255,233,168,.9)}
      .sb.bump{animation:sbb .5s ease-out}
      @keyframes sbb{30%{transform:scale(1.35)}}
      .mk{pointer-events:none;width:30px;height:30px}
      .mk i{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;color:#fff;background:var(--c);box-shadow:0 0 0 2px rgba(255,255,255,.85),0 3px 10px rgba(0,0,0,.45);animation:mkp 1.4s ease-in-out infinite}
      .mk svg{width:17px;height:17px}
      .mk b{position:absolute;top:31px;left:50%;transform:translateX(-50%);color:#fff;font:800 12px/16px 'Alegreya Sans',sans-serif;padding:0 5px;border-radius:8px;background:rgba(20,14,8,.85);white-space:nowrap}
      @keyframes mkp{50%{transform:scale(1.12)}}
      .ft{font:900 20px/1 'Cinzel',serif;white-space:nowrap;text-shadow:0 2px 0 rgba(0,0,0,.35),0 0 10px rgba(0,0,0,.5);pointer-events:none}
      .campb{display:flex;align-items:center;gap:4px;padding:3px 9px 3px 4px;border-radius:14px;background:#1e1814;color:#ffd7b0;font:800 13px/18px 'Alegreya Sans',sans-serif;box-shadow:0 0 0 1.5px #ff6a4a,0 0 16px rgba(255,80,40,.55);white-space:nowrap}
      .campb svg{width:16px;height:16px}
      .campb i{font-style:normal;font-weight:600;opacity:.8;font-size:11px}
      .em{pointer-events:none;transform-origin:50% 100%}
    `;
    document.head.appendChild(style);
    for (const r of map.regions) {
      const d = el('rl' + (r.type === 'sea' ? ' sea' : '') + (r.kind === 'fringe' ? ' wild' : ''), '<div class="nm">' + r.name.toUpperCase() + '</div>');
      d.style.textAlign = 'center';
      labels.push({ r, el: d, nm: d.firstChild, cp: null, x: r.anchor[0], z: r.anchor[1] + (r.type === 'sea' ? 0 : 0) });
    }
    campBadge = el('campb'); campBadge.style.display = 'none';
  }
  let campBadge = null;
  function buildBadges(S, view) {
    // city pills
    for (const L of labels) {
      const st = S.regions[L.r.id];
      if (L.r.type !== 'land') continue;
      let html = '';
      if (st.city) {
        const dep = view && view.viewer && R().deployable(S, L.r.id, view.viewer) && st.owner === view.viewer;
        const burnt = st.city.sackedR != null && st.city.sackedR >= S.round - 1 && !st.city.revolt;
        html = '<span class="cp' + (st.city.revolt ? ' rev' : burnt ? ' burnt' : '') + (dep ? ' dep' : '') + '">' + IC.icon(st.city.revolt || burnt ? 'fire' : st.city.capitalOf ? 'crown' : 'coin') + st.city.size + '<span style="opacity:.6;font-weight:600">/' + st.city.max + '</span></span>';
      } else if (L.r.id === 'noricum') html = '<span class="cp" style="background:#5b1d6e;color:#f3d98a">' + IC.icon('tower') + 'WATCH</span>';
      if (L.cpHtml !== html) { if (L.cp) L.cp.remove(); L.cp = null; if (html) { L.cp = document.createElement('div'); L.cp.innerHTML = html; L.el.appendChild(L.cp); } L.cpHtml = html; }
    }
    if (campBadge) { campBadge.innerHTML = IC.icon('horse') + campCount + ' <i>strike next round</i>'; }
    for (const k in pieces) {
      const p = pieces[k];
      const color = p.kind === 'watch' ? '#5b1d6e' : ownerColor(S, p.owner);
      const b = p.badge || (p.badge = el('sb'));
      b.style.setProperty('--c', color);
      let glyph = p.kind === 'fleet' ? 'ship' : p.kind === 'spy' ? 'dagger' : p.kind === 'watch' ? 'tower' : p.kind === 'foreign' ? (p.owner === 'huns' ? 'horse' : 'axe') : p.kind === 'native' ? (p.owner === 'rebels' ? 'pitchfork' : 'axe') : 'helmet';
      let html = IC.icon(glyph) + p.n;
      if (p.kind === 'fleet' && p.cargo) html += '<span class="cg">+' + p.cargo + IC.icon('helmet') + '</span>';
      if (p.kind === 'spy') { const lv = Math.max(...p.units.map(id => (S.units[id] || {}).lvl || 1)); html += '<span class="cg">L' + lv + '</span>'; }
      if (p.lastHtml && p.lastHtml !== html) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
      p.lastHtml = html;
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
  // emblems: HTML badges anchored to a place on the board, animated on the board clock (pop in, rise, fade)
  const emblems = [];
  Bd.emblem = function (where, html, opt) {
    opt = opt || {};
    let x, y, z;
    if (typeof where === 'string') { const r = map.byId[where]; if (!r) return { kill() {}, el: null }; x = r.anchor[0]; z = r.anchor[1]; y = (r.type === 'land' ? groundY(x, z) : 0) + (opt.h != null ? opt.h : 26); }
    else { x = where.x + W / 2; z = where.z + H / 2; y = where.y + (opt.h || 0); }
    const d = el('em' + (opt.cls ? ' ' + opt.cls : ''), html);
    const e = { el: d, x, y, z, t0: tNow + (opt.delay || 0), dur: opt.hold ? 1e9 : (opt.dur || 2.4), rise: opt.rise != null ? opt.rise : 8, out: 0.45 };
    d.style.opacity = '0';
    emblems.push(e); needOverlay = true;
    return { el: d, kill(fade) { const age = tNow - e.t0; e.out = fade != null ? fade : 0.45; e.dur = Math.max(age, 0) + e.out; e.killed = true; }, move(w) { e.x = w.x + W / 2; e.z = w.z + H / 2; if (w.y != null) e.y = w.y; } };
  };
  const _v = new THREE.Vector3();
  function toScreen(x, y, z) { _v.set(x - W / 2, y, z - H / 2).project(camera); return [(_v.x + 1) / 2 * root.innerWidth, (1 - _v.y) / 2 * root.innerHeight, _v.z]; }
  Bd.screenOf = function (rid) { const r = map.byId[rid]; if (!r) return null; const s = toScreen(r.anchor[0], groundY(r.anchor[0], r.anchor[1]), r.anchor[1]); return { x: s[0], y: s[1] }; };
  Bd.screenOfW = function (w) { const s = toScreen(w.x + W / 2, w.y, w.z + H / 2); return { x: s[0], y: s[1], z: s[2] }; };
  Bd.onScreen = function (rid, margin) { const s = Bd.screenOf(rid); if (!s) return false; const m = margin == null ? 0.08 : margin, w = root.innerWidth - insetR; return s.x > w * m && s.x < w * (1 - m) && s.y > root.innerHeight * m && s.y < root.innerHeight * (1 - m); };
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
    if (campBadge) {
      const vis = camp && camp.visible;
      campBadge.style.display = vis ? '' : 'none';
      if (vis) { const s = toScreen(camp.userData.px, groundY(camp.userData.px, camp.userData.py) + 26, camp.userData.py); campBadge.style.transform = 'translate(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px) translate(-50%,-100%)'; }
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
    for (let i = emblems.length - 1; i >= 0; i--) {
      const e = emblems[i], age = tNow - e.t0;
      if (age < 0) continue;
      if (age >= e.dur) { e.el.remove(); emblems.splice(i, 1); continue; }
      const kin = Math.min(1, age / 0.32), pop = kin < 1 ? 1 - Math.pow(1 - kin, 3) * Math.cos(kin * 5.2) : 1;
      const left = e.dur - age, op = Math.min(1, age / 0.12, left / e.out);
      const k = e.dur > 1e8 ? Math.min(1, age / 2.4) : age / e.dur;
      const s = toScreen(e.x, e.y + e.rise * k, e.z);
      e.el.style.display = s[2] < 1 ? '' : 'none';
      e.el.style.opacity = op.toFixed(3);
      e.el.style.transform = 'translate(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px) translate(-50%,-100%) scale(' + (0.4 + 0.6 * pop).toFixed(3) + ')';
    }
  }
  function S_hasCity(rid) { return lastS && lastS.regions[rid] && lastS.regions[rid].city; }

  // ------------------------------------------------------------------ particles
  const PN = 4000;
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
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
    return { g, mat, pos, col, size, P: [] };
  }
  function buildParticles() { parts.add = makeSystem(THREE.AdditiveBlending); parts.norm = makeSystem(THREE.NormalBlending); }
  function emit(sys, n, f) { for (let i = 0; i < n && sys.P.length < PN; i++) { const p = f(i); p.t = 0; sys.P.push(p); } }
  function updateParticles(dt) {
    for (const key of ['add', 'norm']) {
      const s = parts[key];
      let w = 0;
      for (let i = 0; i < s.P.length; i++) { const p = s.P[i]; p.t += dt; if (p.t < p.life) s.P[w++] = p; }
      s.P.length = w;
      let j = 0;
      for (const p of s.P) {
        if (p.dr) { const f = Math.exp(-p.dr * dt); p.vx *= f; p.vy *= f; p.vz *= f; }
        p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.sw) { p.x += Math.sin(p.t * p.sf + p.ph) * p.sw * dt; p.z += Math.cos(p.t * p.sf * 0.8 + p.ph) * p.sw * dt; }
        if (p.floor != null && p.y < p.floor) { p.y = p.floor; p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; }
        const k = p.t / p.life;
        s.pos[j * 3] = p.x; s.pos[j * 3 + 1] = p.y; s.pos[j * 3 + 2] = p.z;
        const c0 = p.c0, c1 = p.c1 || c0;
        s.col[j * 4] = c0[0] + (c1[0] - c0[0]) * k; s.col[j * 4 + 1] = c0[1] + (c1[1] - c0[1]) * k; s.col[j * 4 + 2] = c0[2] + (c1[2] - c0[2]) * k;
        let a = (p.a || 1) * (k < (p.fin || 0.12) ? k / (p.fin || 0.12) : 1 - Math.pow(k, p.fo || 1.6));
        if (p.tw) a *= 0.55 + 0.45 * Math.sin(p.t * p.tw + p.ph);
        s.col[j * 4 + 3] = a;
        s.size[j] = p.s0 + (p.s1 - p.s0) * k;
        j++;
      }
      s.g.setDrawRange(0, j);
      s.g.attributes.position.needsUpdate = true; s.g.attributes.color4.needsUpdate = true; s.g.attributes.psize.needsUpdate = true;
      s.mat.uniforms.uScale.value = root.innerHeight * 0.9;
    }
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rgb = s => { if (Array.isArray(s)) return s; const c = C(s); return [c.r, c.g, c.b]; };
  const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  function anchorW(rid) { const r = map.byId[rid]; if (!r) return null; return { x: r.anchor[0] - W / 2, y: r.type === 'land' ? groundY(r.anchor[0], r.anchor[1]) : 0.4, z: r.anchor[1] - H / 2 }; }
  Bd.anchorW = anchorW;
  Bd.mapW = (px, py) => ({ x: px - W / 2, y: groundY(px, py), z: py - H / 2 });
  function toW(w) { if (w == null) return null; if (typeof w === 'string') return anchorW(w); if (Array.isArray(w)) return Bd.mapW(w[0], w[1]); return w; }
  Bd.toW = toW;
  const at = anchorW;
  // a point inside a territory toward a neighbour (k = fraction of its radius), kept on the territory's own ground
  Bd.stagePoint = function (rid, fromRid, k, side) {
    const r = map.byId[rid]; if (!r) return null;
    const f = fromRid && map.byId[fromRid];
    let dx = 0, dy = -1;
    if (f && f !== r) { dx = f.anchor[0] - r.anchor[0]; dy = f.anchor[1] - r.anchor[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d; }
    if (side) { const t = dx; dx = dx * Math.cos(side) - dy * Math.sin(side); dy = t * Math.sin(side) + dy * Math.cos(side); }
    for (let kk = k; kk > 0.05; kk -= 0.08) {
      const px = r.anchor[0] + dx * r.radius * kk, py = r.anchor[1] + dy * r.radius * kk;
      const ix = Math.round(px), iy = Math.round(py);
      if (ix >= 0 && iy >= 0 && ix < W && iy < H && map.ids[iy * W + ix] === r.idx && (r.type === 'sea' || landAt(px, py) > 0.6)) return { x: px - W / 2, y: r.type === 'land' ? groundY(px, py) : 0.4, z: py - H / 2 };
    }
    return anchorW(rid);
  };
  Bd.dirTo = (a, b) => { const A = toW(a), B = toW(b); const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz) || 1; return { x: dx / d, z: dz / d }; };
  const FIRE = [[1, 0.85, 0.4], [0.8, 0.12, 0.02]], SMOKE = [[0.35, 0.3, 0.28], [0.15, 0.14, 0.14]];
  const PETALS = [[1, 0.74, 0.82], [1, 0.95, 0.97], [1, 0.86, 0.5], [0.98, 0.6, 0.7]];
  function burstAt(o, kind, opt) { pace.lastBusy = Math.max(pace.lastBusy, lastT + 1200);
    if (!o) return;
    opt = opt || {};
    const sc = opt.scale || 1, col = opt.color ? rgb(opt.color) : null;
    switch (kind) {
      case 'battle': case 'clash':
        emit(parts.add, kind === 'battle' ? 70 : 34, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(2, 9), z: o.z + rnd(-6, 6), vx: rnd(-30, 30), vy: rnd(10, 45), vz: rnd(-30, 30), g: -60, life: rnd(0.35, 0.8), s0: rnd(1.4, 2.6), s1: 0.3, c0: [1, 0.9, 0.55], c1: [1, 0.35, 0.05] }));
        emit(parts.norm, 18, () => ({ x: o.x + rnd(-7, 7), y: o.y + rnd(1, 4), z: o.z + rnd(-7, 7), vx: rnd(-4, 4), vy: rnd(4, 9), vz: rnd(-4, 4), life: rnd(1.2, 2), s0: 5, s1: 12, c0: [0.62, 0.56, 0.48], a: 0.5 }));
        break;
      case 'hit': // a blow lands: hot sparks and a puff of dust
        emit(parts.add, 22 * sc, () => ({ x: o.x + rnd(-1, 1), y: o.y + rnd(2, 4.5), z: o.z + rnd(-1, 1), vx: rnd(-28, 28), vy: rnd(6, 34), vz: rnd(-28, 28), g: -70, dr: 1.5, life: rnd(0.25, 0.55), s0: rnd(1.1, 2), s1: 0.2, c0: [1, 0.95, 0.7], c1: [1, 0.3, 0.05] }));
        emit(parts.norm, 6 * sc, () => ({ x: o.x + rnd(-2, 2), y: o.y + rnd(0.5, 2), z: o.z + rnd(-2, 2), vx: rnd(-5, 5), vy: rnd(2, 6), vz: rnd(-5, 5), life: rnd(0.8, 1.3), s0: 2.5, s1: 7, c0: [0.66, 0.6, 0.5], a: 0.45 }));
        break;
      case 'block': // shield block: a bright ring of blue-white sparks
        emit(parts.add, 18 * sc, i => { const a = i / 18 * Math.PI * 2; return { x: o.x, y: o.y + 3, z: o.z, vx: Math.cos(a) * rnd(18, 30), vy: rnd(-4, 14), vz: Math.sin(a) * rnd(18, 30), dr: 4, life: rnd(0.2, 0.42), s0: rnd(1.2, 1.9), s1: 0.3, c0: [0.85, 0.95, 1], c1: [0.4, 0.6, 1] }; });
        break;
      case 'whiff':
        emit(parts.norm, 5, () => ({ x: o.x + rnd(-2, 2), y: o.y + 0.5, z: o.z + rnd(-2, 2), vx: rnd(-4, 4), vy: rnd(1, 3), vz: rnd(-4, 4), life: rnd(0.6, 1), s0: 2, s1: 5, c0: [0.75, 0.68, 0.55], a: 0.35 }));
        break;
      case 'fall': // a figure falls: dust settles around it
        emit(parts.norm, 16 * sc, i => { const a = i / 16 * Math.PI * 2; return { x: o.x, y: o.y + 0.6, z: o.z, vx: Math.cos(a) * rnd(6, 12), vy: rnd(0.5, 3), vz: Math.sin(a) * rnd(6, 12), dr: 2.5, life: rnd(0.9, 1.5), s0: 2.4, s1: 7, c0: [0.7, 0.63, 0.5], a: 0.5 }; });
        break;
      case 'fire': case 'sack': case 'revolt':
        emit(parts.add, 90 * sc, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(0, 3), z: o.z + rnd(-6, 6), vx: rnd(-3, 3), vy: rnd(10, 24), vz: rnd(-3, 3), life: rnd(0.6, 1.4), s0: rnd(3, 5), s1: 1, c0: FIRE[0], c1: FIRE[1] }));
        emit(parts.norm, 50 * sc, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(5, 10), z: o.z + rnd(-6, 6), vx: rnd(-3, 3), vy: rnd(6, 13), vz: rnd(-3, 3), life: rnd(2, 3.6), s0: 4, s1: 16, c0: SMOKE[0], c1: SMOKE[1], a: 0.55 }));
        break;
      case 'embers':
        emit(parts.add, 40 * sc, () => ({ x: o.x + rnd(-8, 8), y: o.y + rnd(1, 6), z: o.z + rnd(-8, 8), vx: rnd(-2, 2), vy: rnd(5, 12), vz: rnd(-2, 2), sw: 5, sf: rnd(2, 4), ph: rnd(0, 6), life: rnd(1.6, 3), s0: rnd(0.9, 1.5), s1: 0.3, c0: [1, 0.75, 0.3], c1: [1, 0.25, 0.05], tw: 9 }));
        break;
      case 'gold': case 'invest': case 'city':
        emit(parts.add, kind === 'city' ? 60 : 34, () => ({ x: o.x + rnd(-6, 6), y: o.y + rnd(1, 6), z: o.z + rnd(-6, 6), vx: rnd(-6, 6), vy: rnd(8, 22), vz: rnd(-6, 6), g: -14, life: rnd(0.7, 1.4), s0: rnd(1.2, 2.2), s1: 0.4, c0: [1, 0.9, 0.5], c1: [1, 0.7, 0.2] }));
        if (kind === 'city') emit(parts.norm, 36, () => ({ x: o.x + rnd(-8, 8), y: o.y + 1, z: o.z + rnd(-8, 8), vx: rnd(-8, 8), vy: rnd(2, 6), vz: rnd(-8, 8), life: rnd(1, 1.8), s0: 3, s1: 10, c0: [0.78, 0.7, 0.55], a: 0.5 }));
        break;
      case 'coins': // a fountain of gold that falls back to earth
        emit(parts.add, 34 * sc, () => ({ x: o.x + rnd(-2, 2), y: o.y + rnd(3, 6), z: o.z + rnd(-2, 2), vx: rnd(-12, 12), vy: rnd(24, 42), vz: rnd(-12, 12), g: -75, floor: o.y + 0.5, life: rnd(1.1, 1.6), s0: rnd(1.4, 2.1), s1: 1.1, c0: [1, 0.92, 0.55], c1: [0.95, 0.68, 0.2], tw: 14, ph: rnd(0, 6) }));
        break;
      case 'recruit': case 'claim': case 'shock': {
        const c0 = col || (kind === 'claim' ? [1, 0.92, 0.6] : [0.7, 1, 0.75]);
        emit(parts.add, 44, i => { const a = i / 44 * Math.PI * 2; return { x: o.x + Math.cos(a) * 3, y: o.y + 1, z: o.z + Math.sin(a) * 3, vx: Math.cos(a) * 24 * sc, vy: rnd(2, 7), vz: Math.sin(a) * 24 * sc, dr: 1.2, life: 0.9, s0: 2, s1: 0.5, c0, c1: [1, 1, 1] }; });
        break;
      }
      case 'petals': // a marriage: petals drift down
        emit(parts.norm, 60 * sc, () => ({ x: o.x + rnd(-14, 14), y: o.y + rnd(18, 34), z: o.z + rnd(-14, 14), vx: rnd(-2, 2), vy: rnd(-5, -9), vz: rnd(-2, 2), sw: 7, sf: rnd(2, 4), ph: rnd(0, 6), floor: o.y + 0.3, life: rnd(2.6, 3.8), s0: rnd(1.4, 2.2), s1: 1.4, c0: PETALS[(Math.random() * 4) | 0], a: 0.95, fo: 3 }));
        emit(parts.add, 24 * sc, () => ({ x: o.x + rnd(-10, 10), y: o.y + rnd(6, 24), z: o.z + rnd(-10, 10), vx: rnd(-2, 2), vy: rnd(-1, 3), vz: rnd(-2, 2), life: rnd(1, 2), s0: 1.2, s1: 0.4, c0: [1, 0.9, 0.6], tw: 10, ph: rnd(0, 6) }));
        break;
      case 'sparkle': case 'stars': {
        const c0 = col || [1, 0.9, 0.55];
        emit(parts.add, 36 * sc, () => ({ x: o.x + rnd(-9, 9), y: o.y + rnd(3, 20), z: o.z + rnd(-9, 9), vx: rnd(-2, 2), vy: rnd(1, 5), vz: rnd(-2, 2), life: rnd(0.9, 1.8), s0: rnd(1.2, 2.2), s1: 0.3, c0, c1: [1, 1, 1], tw: 16, ph: rnd(0, 6) }));
        break;
      }
      case 'spy':
        emit(parts.add, 24, () => ({ x: o.x + rnd(-4, 4), y: o.y + rnd(2, 8), z: o.z + rnd(-4, 4), vx: rnd(-8, 8), vy: rnd(-2, 8), vz: rnd(-8, 8), life: rnd(0.5, 1), s0: 1.6, s1: 0.2, c0: [0.85, 0.65, 1], c1: [0.4, 0.2, 0.7] }));
        break;
      case 'smoke':
        emit(parts.norm, 22 * sc, () => ({ x: o.x + rnd(-3, 3), y: o.y + rnd(1, 4), z: o.z + rnd(-3, 3), vx: rnd(-4, 4), vy: rnd(2, 6), vz: rnd(-4, 4), dr: 1, life: rnd(1, 1.8), s0: 3, s1: 9, c0: col || [0.18, 0.15, 0.2], a: 0.7 }));
        break;
      case 'dust': case 'invasion':
        emit(parts.norm, kind === 'invasion' ? 70 : 30, () => ({ x: o.x + rnd(-10, 10), y: o.y + 1, z: o.z + rnd(-10, 10), vx: rnd(-10, 10), vy: rnd(2, 7), vz: rnd(-10, 10), life: rnd(1.2, 2.4), s0: 4, s1: 14, c0: kind === 'invasion' ? [0.32, 0.26, 0.22] : [0.75, 0.66, 0.5], a: 0.55 }));
        break;
      case 'trail':
        emit(parts.norm, 1, () => ({ x: o.x + rnd(-1.2, 1.2), y: o.y + 0.4, z: o.z + rnd(-1.2, 1.2), vx: rnd(-1.5, 1.5), vy: rnd(0.8, 2.2), vz: rnd(-1.5, 1.5), life: rnd(0.7, 1.1), s0: 1.6 * sc, s1: 5 * sc, c0: col || [0.74, 0.66, 0.52], a: 0.4 }));
        break;
      case 'wake':
        emit(parts.add, 2, () => ({ x: o.x + rnd(-1.5, 1.5), y: 0.5, z: o.z + rnd(-1.5, 1.5), vx: rnd(-2, 2), vy: 0, vz: rnd(-2, 2), life: rnd(0.6, 1), s0: 1.4, s1: 3, c0: [0.6, 0.75, 0.8], a: 0.5 }));
        break;
      case 'splash':
        emit(parts.add, 26 * sc, () => ({ x: o.x + rnd(-3, 3), y: 0.6, z: o.z + rnd(-3, 3), vx: rnd(-8, 8), vy: rnd(12, 26), vz: rnd(-8, 8), g: -55, life: rnd(0.5, 0.9), s0: rnd(1.4, 2.4), s1: 0.6, c0: [0.85, 0.95, 1], c1: [0.4, 0.6, 0.75] }));
        break;
      case 'death':
        emit(parts.norm, 30, () => ({ x: o.x + rnd(-4, 4), y: o.y + rnd(2, 6), z: o.z + rnd(-4, 4), vx: rnd(-2, 2), vy: rnd(3, 7), vz: rnd(-2, 2), life: rnd(1.5, 2.5), s0: 3, s1: 10, c0: [0.1, 0.1, 0.12], a: 0.6 }));
        break;
      case 'ash': // grey flakes drifting down
        emit(parts.norm, 50 * sc, () => ({ x: o.x + rnd(-14, 14), y: o.y + rnd(14, 30), z: o.z + rnd(-14, 14), vx: rnd(-1, 1), vy: rnd(-3, -6), vz: rnd(-1, 1), sw: 4, sf: rnd(1.5, 3), ph: rnd(0, 6), life: rnd(2.4, 3.6), s0: 1.2, s1: 0.9, c0: [0.55, 0.53, 0.52], a: 0.8, fo: 3 }));
        break;
      case 'storm': // dark clouds churning over the steppe
        emit(parts.norm, 26 * sc, () => ({ x: o.x + rnd(-24, 24), y: o.y + rnd(16, 30), z: o.z + rnd(-20, 20), vx: rnd(-4, 4), vy: rnd(-0.5, 1), vz: rnd(-4, 4), sw: 6, sf: rnd(0.6, 1.4), ph: rnd(0, 6), life: rnd(2.5, 4), s0: rnd(9, 14), s1: rnd(20, 30), c0: [0.16, 0.13, 0.13], a: 0.55, fin: 0.3 }));
        break;
      case 'fireworks': { // shells burst in the given colours
        const cols = (opt.colors || ['#ffd25a', '#ffffff', '#e05a3a']).map(rgb);
        for (let s = 0; s < (opt.shells || 3); s++) {
          const cx = o.x + rnd(-30, 30), cy = o.y + rnd(40, 75), cz = o.z + rnd(-25, 25), cc = cols[s % cols.length];
          emit(parts.add, 80, i => { const u = rnd(-1, 1), a = rnd(0, Math.PI * 2), r = Math.sqrt(1 - u * u), sp = rnd(22, 30); return { x: cx, y: cy, z: cz, vx: r * Math.cos(a) * sp, vy: u * sp, vz: r * Math.sin(a) * sp, g: -14, dr: 1.6, life: rnd(1.2, 1.9), s0: rnd(1.6, 2.4), s1: 0.3, c0: [1, 1, 1], c1: cc, tw: 18, ph: rnd(0, 6), fin: 0.02 }; });
        }
        break;
      }
    }
  }
  Bd.burstAt = burstAt;
  Bd.burst = function (rid, kind, opt) { if (map.byId[rid]) burstAt(at(rid), kind, opt); };
  function updateLoops(dt) {
    if (!lastS) return;
    for (const rid in cities) {
      const st = lastS.regions[rid];
      if (!st.city) continue;
      if (st.city.revolt) {
        if (Math.random() > dt * 14) continue;
        const o = at(rid);
        emit(parts.add, 1, () => ({ x: o.x + rnd(-5, 5), y: o.y + rnd(1, 4), z: o.z + rnd(-5, 5), vx: rnd(-2, 2), vy: rnd(8, 16), vz: rnd(-2, 2), life: rnd(0.7, 1.2), s0: 3, s1: 0.8, c0: [1, 0.8, 0.3], c1: [0.8, 0.1, 0] }));
        emit(parts.norm, 1, () => ({ x: o.x + rnd(-5, 5), y: o.y + 8, z: o.z + rnd(-5, 5), vx: rnd(-2, 2), vy: rnd(5, 9), vz: rnd(-2, 2), life: 3, s0: 4, s1: 14, c0: [0.3, 0.27, 0.25], a: 0.4 }));
      } else if (st.city.sackedR != null && st.city.sackedR >= lastS.round - 1 && Math.random() < dt * 6) { // a ruin still smoulders
        const o = at(rid);
        emit(parts.norm, 1, () => ({ x: o.x + rnd(-4, 4), y: o.y + rnd(2, 5), z: o.z + rnd(-4, 4), vx: rnd(-1, 1), vy: rnd(4, 7), vz: rnd(-1, 1), sw: 2, sf: 1, ph: rnd(0, 6), life: rnd(2.5, 3.5), s0: 3, s1: 12, c0: [0.27, 0.25, 0.24], a: 0.38 }));
        if (Math.random() < 0.3) emit(parts.add, 1, () => ({ x: o.x + rnd(-4, 4), y: o.y + rnd(1, 3), z: o.z + rnd(-4, 4), vx: 0, vy: rnd(3, 6), vz: 0, life: rnd(0.6, 1), s0: 1, s1: 0.3, c0: [1, 0.55, 0.2], tw: 12, ph: rnd(0, 6) }));
      }
    }
    if (camp && camp.visible) {
      const cx = camp.userData.px - W / 2, cz = camp.userData.py - H / 2;
      for (const [fx0, fz0] of camp.userData.fires) {
        if (Math.random() > dt * 10) continue;
        const x = cx + fx0, z = cz + fz0, y = groundY(x + W / 2, z + H / 2);
        emit(parts.add, 1, () => ({ x: x + rnd(-0.6, 0.6), y: y + 0.6, z: z + rnd(-0.6, 0.6), vx: rnd(-0.5, 0.5), vy: rnd(4, 8), vz: rnd(-0.5, 0.5), life: rnd(0.4, 0.8), s0: 2.2, s1: 0.5, c0: [1, 0.8, 0.35], c1: [0.9, 0.2, 0.02] }));
        if (Math.random() < 0.35) emit(parts.norm, 1, () => ({ x, y: y + 3, z, vx: rnd(-1, 1), vy: rnd(3, 5), vz: rnd(-1, 1), sw: 2, sf: 1, ph: rnd(0, 6), life: 2.5, s0: 2.5, s1: 9, c0: [0.25, 0.22, 0.2], a: 0.35 }));
      }
    }
  }

  // ------------------------------------------------------------------ tweens, timers and per-frame updaters
  const tweens = [];
  function tween(dur, fn) { return new Promise(res => tweens.push({ t0: tNow, dur: Math.max(0.001, dur), fn, res })); }
  function updateTweens() {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i]; if (!tw) continue;
      const k = Math.min(1, (tNow - tw.t0) / tw.dur);
      try { tw.fn(k); } catch (e) { console.error(e); tw.dur = 0; }
      if (k >= 1 || tw.dur === 0) { const j = tweens.indexOf(tw); if (j >= 0) tweens.splice(j, 1); tw.res(); }
    }
  }
  const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const easeOut = k => 1 - Math.pow(1 - k, 3);
  const easeIn = k => k * k * k;
  const easeBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  Bd.tween = tween; Bd.ease = ease; Bd.easeOut = easeOut; Bd.easeIn = easeIn; Bd.easeBack = easeBack;
  Bd.wait = s => tween(s, () => {});
  const frameFns = [];
  Bd.onFrame = fn => { frameFns.push(fn); return () => { const i = frameFns.indexOf(fn); if (i >= 0) frameFns.splice(i, 1); }; };
  function updateFrameFns(dt) {
    for (let i = frameFns.length - 1; i >= 0; i--) {
      const fn = frameFns[i]; let keep;
      try { keep = fn(dt, tNow); } catch (e) { console.error(e); keep = false; }
      if (keep === false) { const j = frameFns.indexOf(fn); if (j >= 0) frameFns.splice(j, 1); }
    }
  }
  Bd.busyFx = () => tweens.length + frameFns.length;

  // ------------------------------------------------------------------ glowing primitives: arcs, beams, rings, standards
  const LINE_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
  // a ribbon of light thrown from a to b (rids, map points or world points); reveals itself, then fades or retracts
  Bd.arc = function (a, b, color, opt) {
    opt = opt || {};
    const A = toW(a), B = toW(b); if (!A || !B) return null;
    const d = Math.hypot(B.x - A.x, B.z - A.z), lift = opt.lift != null ? opt.lift : 6;
    const h = opt.h != null ? opt.h : Math.min(150, 16 + d * 0.33);
    const curve = new THREE.QuadraticBezierCurve3(V3(A.x, A.y + lift, A.z), V3((A.x + B.x) / 2, Math.max(A.y, B.y) + lift + h * 2, (A.z + B.z) / 2), V3(B.x, B.y + lift, B.z));
    const geo = new THREE.TubeGeometry(curve, 72, opt.width || 1.0, 6, false);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: C(color) }, uRev: { value: 0 }, uTail: { value: 0 }, uA: { value: 1 }, uTime: timeU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: LINE_VERT,
      fragmentShader: 'uniform vec3 uCol; uniform float uRev, uTail, uA, uTime; varying vec2 vUv; void main(){ if (vUv.x > uRev || vUv.x < uTail) discard; float head = smoothstep(uRev - 0.07, uRev, vUv.x); float pulse = 0.65 + 0.35 * sin(vUv.x * 46.0 - uTime * 9.0); vec3 c = uCol * (0.75 + 0.55 * pulse) + vec3(1.0, 0.97, 0.9) * head * 0.9; gl_FragColor = vec4(c, uA * (0.6 + 0.4 * head)); }'
    });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 4; scene.add(mesh);
    const c3 = rgb(color);
    const obj = { mesh, curve, point: k => curve.getPoint(k) };
    obj.remove = () => { if (mesh.parent) { scene.remove(mesh); geo.dispose(); mat.dispose(); } };
    obj.done = tween(opt.dur || 0.9, k => {
      const e = ease(k); mat.uniforms.uRev.value = e;
      if (opt.sparkle !== false) { const p = curve.getPoint(e); emit(parts.add, 2, () => ({ x: p.x + rnd(-1, 1), y: p.y + rnd(-1, 1), z: p.z + rnd(-1, 1), vx: rnd(-4, 4), vy: rnd(-3, 4), vz: rnd(-4, 4), life: rnd(0.4, 0.8), s0: rnd(1.4, 2.4), s1: 0.2, c0: [1, 1, 0.95], c1: c3 })); }
    });
    obj.fade = dd => tween(dd || 0.6, k => { mat.uniforms.uA.value = 1 - k; }).then(obj.remove);
    obj.retract = dd => tween(dd || 0.6, k => { mat.uniforms.uTail.value = ease(k); }).then(obj.remove);
    return obj;
  };
  // a pillar of light rising from a place
  Bd.beam = function (where, color, opt) {
    opt = opt || {};
    const o = toW(where); if (!o) return Promise.resolve();
    const hgt = opt.h || 70, rad = opt.r || 5;
    const geo = new THREE.CylinderGeometry(rad, rad * 1.25, hgt, 24, 1, true); geo.translate(0, hgt / 2, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: C(color) }, uA: { value: 0 }, uTime: timeU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: LINE_VERT,
      fragmentShader: 'uniform vec3 uCol; uniform float uA, uTime; varying vec2 vUv; void main(){ float f = pow(1.0 - vUv.y, 1.6); float s = 0.75 + 0.25 * sin(vUv.y * 30.0 - uTime * 7.0); float rim = 0.55 + 0.45 * abs(sin(vUv.x * 3.14159 * 6.0 + uTime * 1.5)); gl_FragColor = vec4(mix(uCol, vec3(1.0), 0.35 * f) * s * rim, f * uA); }'
    });
    const m = new THREE.Mesh(geo, mat); m.position.set(o.x, o.y, o.z); m.renderOrder = 4; scene.add(m);
    const dur = opt.dur || 1.4;
    burstAt(o, 'shock', { color, scale: 0.8 });
    return tween(dur, k => {
      const up = Math.min(1, k / 0.18);
      m.scale.set(1 + k * 0.3, easeOut(up), 1 + k * 0.3);
      mat.uniforms.uA.value = (k < 0.18 ? up : 1 - Math.pow((k - 0.18) / 0.82, 1.5)) * (opt.a || 0.9);
    }).then(() => { scene.remove(m); geo.dispose(); mat.dispose(); });
  };
  // a shockwave ring spreading over the ground
  const ringGeo = new THREE.RingGeometry(0.82, 1, 64); ringGeo.rotateX(-Math.PI / 2);
  Bd.ring = function (where, color, opt) {
    opt = opt || {};
    const o = toW(where); if (!o) return Promise.resolve();
    const mat = new THREE.MeshBasicMaterial({ color: C(color), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const m = new THREE.Mesh(ringGeo, mat); m.position.set(o.x, o.y + 0.8, o.z); m.renderOrder = 4; scene.add(m);
    const r0 = opt.r0 || 2, r1 = opt.r1 || 30;
    return tween(opt.dur || 0.8, k => { const e = easeOut(k); m.scale.setScalar(r0 + (r1 - r0) * e); mat.opacity = (opt.a || 0.9) * (1 - k); })
      .then(() => { scene.remove(m); mat.dispose(); });
  };
  // a house standard: a pole, a crossbar, a waving banner and a golden eagle
  const stdCache = {};
  function standardGeo(color) {
    if (stdCache[color]) return stdCache[color];
    const own = C(color), P = [];
    P.push({ g: G.cyl6, m: M4(0, 7, 0, 0, 0, 0, 0.22, 14, 0.22), c: COL.wood });
    P.push({ g: G.cyl6, m: M4(0, 12.2, 0, 0, 0, Math.PI / 2, 0.17, 5.6, 0.17), c: COL.gold });
    P.push({ g: G.flag, m: M4(0, 9.9, 0, 0, 0, 0, 5.2, 4.4, 0.16), c: own, wv: WV_HANG });
    P.push({ g: G.flag, m: M4(0, 7.55, 0, 0, 0, 0, 5.3, 0.45, 0.2), c: COL.gold, wv: { d: [0, 0, 1], a: 0.55, f: () => 1 } });
    P.push({ g: G.sph, m: M4(0, 14.5, 0, 0, 0, 0, 0.75, 0.75, 0.75), c: COL.gold });
    P.push({ g: G.box, m: M4(-1.1, 14.7, 0, 0, 0, 0.45, 2.1, 0.42, 0.3), c: COL.gold });
    P.push({ g: G.box, m: M4(1.1, 14.7, 0, 0, 0, -0.45, 2.1, 0.42, 0.3), c: COL.gold });
    P.push({ g: G.torus, m: M4(0, 13.3, 0, 0, 0, 0, 0.9, 0.9, 0.9), c: COL.gold });
    return (stdCache[color] = mergeParts(P));
  }
  Bd.standard = function (color, scale) {
    const m = new THREE.Mesh(standardGeo(color), pieceMat); m.scale.setScalar(scale || 1); return m;
  };
  // a standard drives into the ground from above; sink() lowers it away again
  Bd.plant = function (where, color, opt) {
    opt = opt || {};
    const o = toW(where); if (!o) return null;
    const g = new THREE.Group(); const m = Bd.standard(color, (opt.scale || 1) * PS); g.add(m);
    const s = new THREE.Mesh(shadowGeo, shadowMat); s.scale.setScalar(8); s.position.y = 0.15; g.add(s);
    g.position.set(o.x, o.y + 46, o.z); scene.add(g);
    const obj = { obj: g };
    obj.done = tween(opt.dur || 0.42, k => { g.position.y = o.y + 46 * (1 - easeIn(k)); s.material.opacity = 1; })
      .then(() => { burstAt(o, 'fall', { scale: 1.2 }); Bd.ring(o, color, { r1: 22, dur: 0.7 }); Bd.shake(0.6, 0.25); });
    obj.sink = dd => tween(dd || 0.5, k => { g.position.y = o.y - 20 * easeIn(k); }).then(() => scene.remove(g));
    obj.remove = () => scene.remove(g);
    return obj;
  };

  // ------------------------------------------------------------------ marching columns
  // A column of figures follows a route of world points. figs: [{cls, color, look}] (the first leads and carries the
  // standard when std is set). Ships sail at sea level. keep: the column halts in formation at the end and the figures
  // are handed back (for a battle to take over); otherwise they shrink away on arrival.
  Bd.march = function (o) {
    const route = (o.pts || []).map(toW).filter(Boolean);
    const own = o.objs && o.objs.length ? o.objs : null; // existing figures (a battle line) march instead of new ones
    if (route.length < 2 || (!own && (!o.figs || !o.figs.length))) return { figs: [], done: Promise.resolve() };
    const sea = !!o.sea;
    const curve = route.length > 2 ? new THREE.CatmullRomCurve3(route.map(p => V3(p.x, 0, p.z)), false, 'centripetal') : new THREE.LineCurve3(V3(route[0].x, 0, route[0].z), V3(route[1].x, 0, route[1].z));
    const L = curve.getLength();
    const N = Math.max(8, Math.ceil(L / 3));
    const samp = curve.getSpacedPoints(N);
    const yAt = (x, z) => sea ? 0.3 : groundY(x + W / 2, z + H / 2);
    const pos = s => { // point and heading at distance s along the route
      const k = Math.max(0, Math.min(1, s / L)) * N, i = Math.min(N - 1, Math.floor(k)), f = k - i;
      const a = samp[i], b = samp[i + 1];
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, h: Math.atan2(b.x - a.x, b.z - a.z) };
    };
    const n = own ? own.length : o.figs.length, big = own ? own.some(g => BIG.has(g.userData.cls)) : o.figs.some(f => BIG.has(f.cls));
    const fsc = o.fsc || 1; // figures at battle scale march further apart
    const spacing = o.spacing || (sea ? 11 : big ? 7.5 : 5.2) * fsc;
    const span = (n - 1) * spacing;
    const keep = !!o.keep;
    let dur = o.dur || Math.max(0.6, Math.min(2.1, (L + (keep ? 0 : span)) / 120));
    dur /= o.speed || 1;
    const v = (L + (keep ? 0 : span)) / dur;
    const figs = (own || o.figs).map((f, i) => {
      const g = own ? f : Bd.fig(f.cls, f.color, f.look, f.scale || (sea ? 0.75 : 0.85));
      g.scale.setScalar(0.01); g.visible = false;
      if (i === 0 && o.std && !sea) { const st = Bd.standard(own ? (g.userData.color || '#c9a227') : f.color, 0.62); st.position.set(1.7, 0, -0.6); g.add(st); g.userData.std = st; }
      g.userData.side = i === 0 ? 0 : (i % 2 ? 1 : -1) * (sea ? 4 : 1.9) * fsc;
      g.userData.ph = Math.random() * 6;
      return g;
    });
    const t0 = tNow;
    let lastDust = 0;
    const done = new Promise(res => {
      Bd.onFrame(() => {
        const t = tNow - t0, lead = Math.min(L, t * v);
        let all = true;
        figs.forEach((g, i) => {
          let s = t * v - i * spacing;
          if (keep) s = Math.min(s, L - i * spacing);
          const vis = s > -spacing * 0.3;
          const arrived = !keep && s >= L;
          const p = pos(Math.max(0, Math.min(L, s)));
          const sx = Math.cos(p.h) * g.userData.side, sz = -Math.sin(p.h) * g.userData.side;
          g.position.set(p.x + sx, 0, p.z + sz);
          const gy = yAt(g.position.x, g.position.z);
          const moving = keep ? s < L - i * spacing - 0.01 : s < L;
          const ph = t * (MOUNTED.has(g.userData.cls) ? 11 : 13) + g.userData.ph;
          g.position.y = gy + (sea ? Math.sin(t * 2 + i) * 0.3 : moving ? Math.abs(Math.sin(ph)) * (MOUNTED.has(g.userData.cls) ? 0.9 : 0.55) * fsc : 0);
          g.rotation.y = g.userData.cls === 'ship' ? p.h - Math.PI / 2 : p.h;
          g.rotation.z = sea ? Math.sin(t * 1.6 + i) * 0.05 : 0;
          g.userData.mesh.rotation.x = moving && MOUNTED.has(g.userData.cls) ? Math.sin(ph * 2) * 0.05 : 0;
          let sc = vis ? Math.min(1, (s + spacing * 0.3) / (spacing * 0.6)) : 0.01;
          if (arrived) sc = Math.max(0.01, 1 - (s - L) / (spacing * 0.6));
          g.scale.setScalar(Math.max(0.01, sc));
          g.visible = sc > 0.02;
          if (moving && g.visible && t - lastDust > 0.07) burstAt({ x: g.position.x, y: gy, z: g.position.z }, sea ? 'wake' : 'trail', { scale: (BIG.has(g.userData.cls) ? 1.4 : 1) * fsc });
          if (keep ? moving : !arrived || sc > 0.02) all = false;
        });
        if (t - lastDust > 0.07) lastDust = t;
        needOverlay = true;
        if (all || t > dur + 3) {
          if (!keep) figs.forEach(Bd.dropFig);
          res(); return false;
        }
        return true;
      });
    });
    return { figs, done, length: L, dur };
  };
  // compatibility: a move effect marches its units along the path
  Bd.moveGhost = function (S, owner, path, unitIds, speed) {
    if (!path || path.length < 2) return Promise.resolve();
    const units = (unitIds || []).map(id => S.units[id]).filter(Boolean);
    const first = units[0];
    const ship = first && R().UNITS[first.type].kind === 'ship';
    if (first && first.type === 'SIC' && lastView && !lastView.all && owner !== lastView.viewer) return Promise.resolve();
    const color = ownerColor(S, owner), look = lookOf(owner);
    const cls = units.length ? stackFigs(units.concat(units)).slice(0, Math.min(5, units.length)) : ['inf'];
    const m = Bd.march({ pts: path, figs: cls.map(c => ({ cls: c, color, look })), sea: ship, std: look === 'house' && !ship, speed });
    return m.done;
  };

  // ------------------------------------------------------------------ camera & controls
  const target = V3(0, 0, 0), goal = { x: 0, z: 0, dist: 1000, yaw: 0, pitch: 0.95 };
  const cur = { x: 0, z: 0, dist: 1000, yaw: 0, pitch: 0.95 };
  let camMoving = true, camRate = 7, userCamT = -99;
  let shakeAmp = 0, shakeT0 = 0, shakeDur = 0.5;
  function clampGoal() {
    goal.dist = Math.max(110, Math.min(1500, goal.dist));
    goal.pitch = Math.max(0.55, Math.min(1.45, goal.pitch));
    goal.x = Math.max(-W / 2, Math.min(W / 2, goal.x)); goal.z = Math.max(-H / 2, Math.min(H / 2, goal.z));
  }
  function applyCam() {
    target.set(cur.x, 0, cur.z);
    const d = cur.dist, p = cur.pitch;
    camera.position.set(cur.x + Math.sin(cur.yaw) * Math.cos(p) * d, Math.sin(p) * d, cur.z + Math.cos(cur.yaw) * Math.cos(p) * d);
    if (shakeAmp > 0) {
      const k = (tNow - shakeT0) / shakeDur;
      if (k >= 1 || k < 0) shakeAmp = 0;
      else { const a = shakeAmp * (1 - k) * (1 - k) * d / 220; camera.position.x += (Math.random() - 0.5) * a; camera.position.y += (Math.random() - 0.5) * a; camera.position.z += (Math.random() - 0.5) * a; }
    }
    camera.lookAt(target);
    // keep the near plane in step with the zoom: depth precision depends on far/near, and nothing comes closer to the
    // camera than about half its distance to the board
    const nn = Math.max(4, d * 0.2);
    if (Math.abs(camera.near - nn) > nn * 0.05) { camera.near = nn; camera.updateProjectionMatrix(); }
  }
  Bd.shake = (amp, dur) => { if (amp > shakeAmp || tNow - shakeT0 > shakeDur * 0.5) { shakeAmp = amp; shakeT0 = tNow; shakeDur = dur || 0.5; } };
  let idle = false;
  Bd.setIdle = on => { idle = !!on; };
  function updateCam(dt) {
    if (idle) goal.yaw += dt * 0.025;
    const k = 1 - Math.exp(-dt * camRate);
    let moved = false;
    for (const key of ['x', 'z', 'dist', 'yaw', 'pitch']) {
      const d = goal[key] - cur[key];
      if (Math.abs(d) > (key === 'dist' ? 0.05 : key === 'x' || key === 'z' ? 0.02 : 0.0002)) { cur[key] += d * k; moved = true; } else cur[key] = goal[key];
    }
    if (moved || camMoving || shakeAmp > 0) { applyCam(); needOverlay = true; }
    camMoving = moved;
    if ((moved && !idle) || shakeAmp > 0) pace.lastBusy = lastT; // the slow title-screen drift doesn't need 60 frames
  }
  Bd.home = function (instant) {
    const aspect = root.innerWidth / Math.max(1, root.innerHeight);
    Object.assign(goal, { x: 0, z: 30, dist: Math.max(780, 1060 / Math.min(1.6, aspect) * 1.25), yaw: 0, pitch: 1.02 });
    clampGoal(); camRate = 7;
    if (instant) { Object.assign(cur, goal); applyCam(); }
  };
  // a panel covering the right of the screen (the chronicle): camera moves centre on the board still in view
  let insetR = 0;
  Bd.setInsetRight = px => { insetR = Math.max(0, Math.min(root.innerWidth * 0.5, px || 0)); };
  function shiftForInset() {
    if (!insetR) return;
    const f = insetR / Math.max(1, root.innerWidth);
    const k = f * goal.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect;
    goal.x += Math.cos(goal.yaw) * k; goal.z -= Math.sin(goal.yaw) * k;
  }
  function shiftForScreenY(screenY) { // show the goal point at this fraction of the screen height (0 = top) instead of the centre
    const k = (0.5 - screenY) * 2 * goal.dist * Math.tan(camera.fov * Math.PI / 360) / Math.max(0.3, Math.sin(goal.pitch));
    goal.x += Math.sin(goal.yaw) * k; goal.z += Math.cos(goal.yaw) * k;
  }
  Bd.focusW = function (x, z, opt) {
    opt = opt || {};
    goal.x = x; goal.z = z + 10;
    if (opt.dist) goal.dist = opt.dist; else if (goal.dist > 640) goal.dist = 560;
    if (opt.screenY != null) shiftForScreenY(opt.screenY);
    shiftForInset();
    camRate = opt.rate || 7;
    clampGoal();
  };
  Bd.focus = function (rid, opt) {
    const r = map.byId[rid]; if (!r) return;
    Bd.focusW(r.anchor[0] - W / 2, r.anchor[1] - H / 2, opt);
  };
  Bd.focusIfFar = function (rid, opt) { // keep the action on screen without jerking the view
    const s = Bd.screenOf(rid); if (!s) return;
    const vw = root.innerWidth - insetR, mx = vw * 0.18, my = root.innerHeight * 0.18;
    if (s.x < mx || s.x > vw - mx || s.y < my || s.y > root.innerHeight - my) Bd.focus(rid, Object.assign({ dist: Math.min(goal.dist, 700) }, opt || {}));
  };
  // fit a set of places (rids, map points or world points) on screen
  Bd.frame = function (list, opt) {
    opt = opt || {};
    const ps = list.map(toW).filter(Boolean); if (!ps.length) return;
    if (opt.pitch != null) goal.pitch = opt.pitch;
    let cx = 0, cz = 0; for (const p of ps) { cx += p.x; cz += p.z; } cx /= ps.length; cz /= ps.length;
    const cy = Math.cos(goal.yaw), sy = Math.sin(goal.yaw);
    let eu = 0, ev = 0;
    for (const p of ps) { const dx = p.x - cx, dz = p.z - cz; eu = Math.max(eu, Math.abs(dx * cy - dz * sy)); ev = Math.max(ev, Math.abs(dx * sy + dz * cy)); }
    const pad = opt.pad != null ? opt.pad : 50, t = Math.tan(camera.fov * Math.PI / 360);
    const free = 1 - insetR / Math.max(1, root.innerWidth);
    const dist = Math.max((eu + pad) / (t * camera.aspect * free * 0.8), (ev + pad) * Math.sin(goal.pitch) / (t * 0.8));
    goal.x = cx; goal.z = cz + 10;
    goal.dist = Math.max(opt.min || 230, Math.min(opt.max || 950, dist));
    if (opt.lift) { // aim at the places themselves, not the sea-level point beneath them (close shots over hills)
      let hy = 0; for (const p of ps) hy += p.y != null ? p.y : groundY(p.x + W / 2, p.z + H / 2); hy /= ps.length;
      const k = hy / Math.tan(goal.pitch);
      goal.x -= Math.sin(goal.yaw) * k; goal.z -= 10 + Math.cos(goal.yaw) * k;
    }
    if (opt.screenY != null) shiftForScreenY(opt.screenY);
    shiftForInset();
    camRate = opt.rate || 4.5;
    clampGoal();
  };
  Bd.zoom = f => { goal.dist *= f; clampGoal(); };
  Bd.camState = () => Object.assign({}, goal);
  Bd.camSet = (st, rate) => { Object.assign(goal, st); camRate = rate || 4.5; clampGoal(); };
  Bd.userCamAge = () => tNow - userCamT; // seconds since the player last moved the camera
  function userCam() { userCamT = tNow; camRate = 7; }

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
  Bd.regionAtW = function (x, z) { // the territory under a world point
    const px = Math.floor(x + W / 2), py = Math.floor(z + H / 2);
    if (px < 0 || py < 0 || px >= W || py >= H) return null;
    const v = map.ids[py * W + px];
    return !v || v === map.WILD ? null : map.regions[v - 1].id;
  };
  function initControls() {
    const pts = new Map(); let down = null, dragMode = null, moved = 0, pinch = null;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchstart']) canvas.addEventListener(ev, markInput, { passive: true });
    root.addEventListener('keydown', markInput);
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
        clampGoal(); userCam(); moved = 99; return;
      }
      if (!down) return;
      moved = Math.max(moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      if (moved < 4) return;
      canvas.classList.add('dragging'); userCam();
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
      e.preventDefault(); userCam();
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
      userCam(); clampGoal();
    });
  }

  // ------------------------------------------------------------------ main loop
  function tick(dt) {
    tNow += dt; timeU.value = tNow;
    updateTweens();
    updateFrameFns(dt);
    updateFlashes();
    updateSweeps();
    updateGlows();
    updateLoops(dt);
    updateParticles(dt);
  }
  function animateBoard(dt) {
    for (const k in pieces) { // pieces grow in, glide to their place, sway and bob
      const p = pieces[k], o = p.obj;
      const age = tNow - p.born;
      if (p.regrow && age < 0.45) o.scale.setScalar(1 + 0.16 * Math.sin(Math.min(1, age / 0.45) * Math.PI));
      else { const s = Math.min(1, age / 0.35); if (o.scale.x !== 1 || s < 1) o.scale.setScalar(Math.max(0.01, s < 1 ? 1 - Math.pow(1 - s, 3) : 1)); }
      const dx = p.target.x - o.position.x, dz = p.target.z - o.position.z, dy = p.kind === 'fleet' ? 0 : p.target.y - o.position.y;
      if (dx * dx + dy * dy + dz * dz > 0.01) { o.position.lerp(p.target, 1 - Math.exp(-dt * 10)); needOverlay = true; } // a fleet's bobbing isn't travel
      if (p.kind === 'fleet') { o.position.y = 0.2 + Math.sin(tNow * 1.6 + o.position.x) * 0.35; o.rotation.z = Math.sin(tNow * 1.3 + o.position.z) * 0.04; }
      else o.rotation.y = Math.sin(tNow * 0.9 + o.position.x * 0.1) * 0.08;
    }
    for (const rid in cities) { // cities rise when founded, swell when they grow, shake when sacked
      const c = cities[rid]; const age = tNow - c.born;
      if (age >= 0 && age < 1.2) { const k = Math.min(1, age / 1.0); c.mesh.scale.y = Math.max(0.01, 1 - Math.pow(1 - k, 3)); if (age < 0.05) Bd.burst(rid, 'city'); }
      else if (c.pulse != null && tNow - c.pulse < 0.7) { const k = (tNow - c.pulse) / 0.7; const s = 1 + 0.14 * Math.sin(k * Math.PI); c.mesh.scale.set(s, 1 + 0.25 * Math.sin(k * Math.PI), s); }
      else if (c.shake != null && tNow - c.shake < 0.9) { const k = (tNow - c.shake) / 0.9, a = 1.4 * (1 - k); const r = map.byId[rid]; c.mesh.position.set(r.anchor[0] - W / 2 + (Math.random() - 0.5) * a, 0, r.anchor[1] - H / 2 + (Math.random() - 0.5) * a); }
      else if (c.mesh.scale.y !== 1 || c.mesh.scale.x !== 1 || c.shake != null) { c.mesh.scale.set(1, 1, 1); if (c.shake != null) { const r = map.byId[rid]; c.mesh.position.set(r.anchor[0] - W / 2, 0, r.anchor[1] - H / 2); c.shake = null; } }
    }
    if (selRing && selRing.visible) { selRing.rotation.z += dt * 0.6; selRing.material.opacity = 0.65 + 0.3 * Math.sin(tNow * 4); placeSelRing(); }
  }
  let loopId = 0, bgTimer = null;
  function frame(now) {
    const real = Math.max(0, Math.min(0.25, (now - lastT) / 1000)); lastT = now;
    const dt = Math.min(0.1, real) * Bd.timeScale;
    updateCam(Math.min(0.05, real) || 0.016);
    tick(dt);
    animateBoard(dt);
    const moving = needOverlay || floats.length || emblems.length || tweens.length || frameFns.length;
    // ambient smoke and fires don't count (they look the same at 30 frames); event bursts keep 60 while they fly (burstAt)
    if (moving || flashes.length || glowFx.length || sweepsOn()) pace.lastBusy = Math.max(pace.lastBusy, now);
    if (moving) { updateOverlay(); needOverlay = false; }
    renderFrame();
  }
  // Frame pacing: at most 60 frames a second (a 144 or 240 Hz screen would otherwise draw the board 2-4 times as often
  // for no visible gain), and 30 while nothing moves but water, flags and pulses. Input or any effect brings back 60.
  function startLoop() {
    const id = ++loopId; lastT = performance.now(); pace.last = 0;
    const f = now => {
      if (id !== loopId || !running) return; requestAnimationFrame(f);
      const d = now - pace.rafPrev; pace.rafPrev = now;
      if (d > 2 && d < pace.refresh * 1.5) pace.refresh += (d - pace.refresh) * 0.1; // the screen's refresh interval
      const calm = now - Math.max(pace.lastBusy, pace.lastInput) > 1500;
      pace.cap = gpu.software && qualityMode === 'auto' ? 30 : calm ? 30 : 60;
      if (now - pace.last < 1000 / pace.cap - pace.refresh * 0.5) return;
      const interval = now - pace.last; pace.last = now;
      pace.fpsN++; if (now - pace.fpsT >= 1000) { pace.fps = Math.round(pace.fpsN * 1000 / (now - pace.fpsT)); pace.fpsN = 0; pace.fpsT = now; }
      try { frame(now); } catch (e) { console.error(e); }
      if (interval < 1000) governor(interval);
    };
    requestAnimationFrame(f);
  }
  // in a background tab the screen stops drawing but effects keep time, so the game never waits on a hidden animation
  function watchVisibility() {
    document.addEventListener('visibilitychange', () => {
      running = !document.hidden;
      if (running) { if (bgTimer) { clearInterval(bgTimer); bgTimer = null; } startLoop(); }
      else if (!bgTimer) bgTimer = setInterval(() => { try { tick(0.1 * Bd.timeScale); } catch (e) { console.error(e); } }, 100);
    });
  }

  Bd.hidePiece = (key, hide) => { if (hide) hiddenKeys[key] = true; else delete hiddenKeys[key]; applyVisibility(); };
  Bd.info = () => ({ webgl2: renderer.capabilities.isWebGL2, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, quality, particles: parts.add.P.length + parts.norm.P.length });
  root.IMP_BOARD = Bd;
})(typeof window !== 'undefined' ? window : globalThis);
