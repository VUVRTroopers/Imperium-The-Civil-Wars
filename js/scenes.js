/* Imperium — scenes. Plays the rules' presentation events on the board as short set pieces: battles fought by
   figures, musters, marches, invasions, sacks, revolts, marriages, births and deaths, oaths and treaties.
   Presentation only: nothing here reads randomness or changes the game state. */
(function (root) {
  'use strict';
  const SC = {};
  const BD = () => root.IMP_BOARD, R = () => root.IMP_RULES, GM = () => root.IMP_GAME;
  const icon = n => root.IMP_ICONS.icon(n);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let X = null; // helpers lent by the interface: viewer, sfx, toast, hname, hcol, openBattleReport, openDiplomacy
  const reduced = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ------------------------------------------------------------------ styles for emblems, the herald and the battle bar
  function injectCss() {
    const css = document.createElement('style');
    css.textContent = `
    .em .ech{display:flex;align-items:center;gap:4px;padding:3px 10px 3px 4px;border-radius:14px;background:var(--c);color:#fff;font:800 14px/19px 'Alegreya Sans',sans-serif;box-shadow:0 0 0 1.5px rgba(255,236,190,.95),0 3px 10px rgba(0,0,0,.5);white-space:nowrap;text-shadow:0 1px 1px rgba(0,0,0,.45)}
    .em .ech svg{width:17px;height:17px}
    .em .ech.sm{font-size:12px;line-height:15px;padding:1px 6px 1px 2px}
    .em .ech.sm svg{width:13px;height:13px}
    .em .plq{display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 18px 10px;border-radius:13px;background:linear-gradient(180deg,rgba(44,31,19,.94),rgba(24,16,10,.94));border:2px solid var(--c);color:#f8ecd0;box-shadow:0 0 0 1px rgba(0,0,0,.5),0 8px 26px rgba(0,0,0,.55),0 0 28px var(--g);text-align:center;white-space:nowrap}
    .em .plq .t{font:900 20px/1.05 'Cinzel',serif;letter-spacing:.09em;color:var(--c2,#ffe08a);text-shadow:0 2px 0 rgba(0,0,0,.55)}
    .em .plq .s{font:600 13px/1.25 'Alegreya Sans',sans-serif;opacity:.92}
    .em .plq .row{display:flex;gap:8px;align-items:center;justify-content:center}
    .em .plq.grand .t{font-size:28px}
    .em .plq.grand{padding:12px 26px 13px}
    .em .plq .gl{width:30px;height:30px;color:var(--c2,#ffe08a)}
    .em .plq .gl svg{width:30px;height:30px}
    .em .cr{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--hc);color:#fff;font:900 15px/1 'Cinzel',serif;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.55),0 0 0 2px #e0bd65,0 2px 6px rgba(0,0,0,.5);flex:none;text-shadow:0 1px 2px rgba(0,0,0,.5)}
    .em .cr svg{width:17px;height:17px}
    .em .cr.lg{width:42px;height:42px;font-size:20px}
    .em .cr.fallen{position:relative}
    .em .cr.fallen::after{content:"";position:absolute;inset:-3px;border-radius:50%;background:linear-gradient(45deg,transparent 45%,#d23b2f 45%,#d23b2f 55%,transparent 55%)}
    .em .rings{display:flex;align-items:center}
    .em .rings i{width:26px;height:26px;border-radius:50%;border:4px solid #f0c75a;box-shadow:0 0 10px rgba(255,210,90,.8),inset 0 0 4px rgba(0,0,0,.35)}
    .em .rings i+i{margin-left:-10px}
    .em .kids{display:flex;gap:3px}
    .em .kids b{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;font:800 12px/1 'Alegreya Sans',sans-serif;color:#fff}
    #herald{position:fixed;left:50%;top:calc(var(--topH,66px) + 18px);transform:translateX(-50%);z-index:20;pointer-events:none;display:flex;align-items:center;gap:14px;padding:10px 26px 10px 12px;border-radius:40px;background:linear-gradient(90deg,rgba(26,17,10,0) 0,rgba(26,17,10,.9) 14%,rgba(26,17,10,.9) 86%,rgba(26,17,10,0) 100%);color:#f8ecd0;white-space:nowrap;opacity:0}
    #herald.on{animation:hin var(--d,1.2s) ease-out forwards}
    @keyframes hin{0%{opacity:0;transform:translate(-50%,-14px) scale(.96)}12%{opacity:1;transform:translate(-50%,0) scale(1)}82%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,-8px)}}
    #herald .hcr{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;background:var(--hc);color:#fff;font:900 24px/1 'Cinzel',serif;box-shadow:inset 0 0 0 2px rgba(255,255,255,.5),0 0 0 3px #e0bd65,0 0 24px var(--hg);flex:none}
    #herald .hcr svg{width:28px;height:28px}
    #herald h1{margin:0;font:900 25px/1.05 'Cinzel',serif;letter-spacing:.07em;color:#ffe9b0;text-shadow:0 2px 0 rgba(0,0,0,.6)}
    #herald p{margin:3px 0 0;font:600 14px/1.2 'Alegreya Sans',sans-serif;opacity:.9;letter-spacing:.03em}
    #herald .rn{font:900 13px/1 'Cinzel',serif;letter-spacing:.2em;color:#e0bd65;margin-left:4px}
    #bhud{position:fixed;left:50%;top:calc(var(--topH,66px) + 12px);transform:translateX(-50%);z-index:19;pointer-events:none;display:flex;align-items:center;gap:12px;padding:7px 14px;border-radius:14px;background:rgba(24,16,10,.88);color:#f8ecd0;box-shadow:0 6px 20px rgba(0,0,0,.45);transition:opacity .3s, transform .3s;white-space:nowrap}
    #bhud.hide{opacity:0;transform:translate(-50%,-10px)}
    #bhud .sd{display:flex;align-items:center;gap:8px}
    #bhud .sd.d{flex-direction:row-reverse}
    #bhud .nm{font:800 14px/1.1 'Cinzel',serif;letter-spacing:.04em}
    #bhud .pp{display:flex;gap:2px;flex-wrap:wrap;max-width:190px}
    #bhud .pp i{width:9px;height:14px;border-radius:3px;background:var(--c);box-shadow:inset 0 0 0 1px rgba(255,255,255,.35);transition:opacity .3s, transform .3s}
    #bhud .pp i.dead{opacity:.18;transform:scaleY(.5)}
    #bhud .n{font:900 20px/1 'Cinzel',serif;min-width:24px;text-align:center}
    #bhud .mid{display:flex;flex-direction:column;align-items:center;gap:1px;padding:0 6px}
    #bhud .mid svg{width:22px;height:22px;color:#e0bd65}
    #bhud .mid small{font:700 11px/1 'Alegreya Sans',sans-serif;letter-spacing:.06em;opacity:.8;text-transform:uppercase}
    #bhud .cr{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--hc);color:#fff;font:900 14px/1 'Cinzel',serif;box-shadow:0 0 0 2px #e0bd65}
    #bhud .cr svg{width:16px;height:16px}
    @media (max-width:620px){#herald h1{font-size:19px}#herald .hcr{width:40px;height:40px;font-size:18px}#bhud .pp{max-width:90px}#bhud .nm{display:none}}
    `;
    document.head.appendChild(css);
    herald = document.createElement('div'); herald.id = 'herald'; document.body.appendChild(herald);
    bhud = document.createElement('div'); bhud.id = 'bhud'; bhud.className = 'hide'; document.body.appendChild(bhud);
  }
  let herald = null, bhud = null;

  // ------------------------------------------------------------------ small builders
  const S = () => GM().S;
  const FAC = () => R().FACTIONS;
  const FIC = { huns: 'horse', franks: 'axe', goths: 'axe', picts: 'spear', persians: 'bow', rebels: 'pitchfork', barbarians: 'axe', watch: 'tower' };
  function colorOf(o) { const s = S(); if (o === 'watch') return '#5b1d6e'; return s && s.houses[o] ? s.houses[o].color : FAC()[o] ? FAC()[o].color : '#777'; }
  // grammar for plaques: houses are singular ("House Claudius holds"), peoples plural ("the Huns hold")
  const plural = o => !(S() && S().houses[o]) && o !== 'watch' && /s$/.test(nameOf(o));
  const who = o => S() && S().houses[o] ? 'House ' + nameOf(o) : o === 'watch' ? 'the Watch' : (plural(o) ? 'the ' : '') + nameOf(o);
  const Who = o => { const w = who(o); return w.charAt(0).toUpperCase() + w.slice(1); };
  const vb = (o, v) => plural(o) ? v : v.replace(/(s|sh|ch)$/, '$1e') + 's';
  const ADJ = { persians: 'Persian', franks: 'Frankish', goths: 'Gothic', picts: 'Pictish', huns: 'Hunnic' };
  function nameOf(o) { const s = S(); if (o === 'watch') return 'the Watch'; return s && s.houses[o] ? s.houses[o].name : FAC()[o] ? FAC()[o].name : String(o); }
  const isHouse = o => { const s = S(); return !!(s && s.houses[o]); };
  function glowOf(c, a) { const n = parseInt(String(c).replace('#', '').slice(0, 6), 16) || 0; return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + (a == null ? 0.55 : a) + ')'; }
  function crest(o, cls) { const c = colorOf(o); return '<span class="cr' + (cls ? ' ' + cls : '') + '" style="--hc:' + c + '">' + (isHouse(o) ? esc(nameOf(o)[0]) : icon(FIC[o] || 'axe')) + '</span>'; }
  function chip(ic, text, color, cls) { return '<div class="ech' + (cls ? ' ' + cls : '') + '" style="--c:' + (color || '#3a2e26') + '">' + (ic ? icon(ic) : '') + (text != null ? '<span>' + text + '</span>' : '') + '</div>'; }
  function plaque(o) { // {title, sub, color, gl (icon), crests (html), big, c2}
    const c = o.color || '#b0852c';
    return '<div class="plq' + (o.big ? ' grand' : '') + '" style="--c:' + c + ';--g:' + glowOf(c, 0.5) + (o.c2 ? ';--c2:' + o.c2 : '') + '">' +
      (o.gl || o.crests || o.mid ? '<div class="row">' + (o.crests || '') + (o.gl ? '<span class="gl">' + icon(o.gl) + '</span>' : '') + (o.mid || '') + (o.crests2 || '') + '</div>' : '') +
      '<div class="t">' + o.title + '</div>' + (o.sub ? '<div class="s">' + o.sub + '</div>' : '') + '</div>';
  }
  const ROMAN = n => { const m = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [v, r] of m) while (n >= v) { s += r; n -= v; } return s; };
  SC.roman = ROMAN;
  function capOf(h) { const s = S(), H = s && s.houses[h]; if (!H) return null; if (H.capital && s.regions[H.capital] && s.regions[H.capital].owner === h) return H.capital; const own = Object.keys(s.regions).filter(r => s.regions[r].owner === h); return own.find(r => s.regions[r].city) || own[0] || H.capital || null; }
  SC.capOf = capOf;

  // ------------------------------------------------------------------ timing, camera and clean-up
  let P = { sp: 1, human: false, follow: true }; // playback settings for the batch being played
  const anim = () => P.sp > 0 && (P.human || !GM().skipAnim);
  const W = t => anim() ? BD().wait(t / P.sp) : Promise.resolve();
  const T = t => t / P.sp; // a duration scaled by the playback speed
  const temps = new Set(), hidden = new Set();
  function temp(fn) { temps.add(fn); return fn; }
  function untemp(fn) { temps.delete(fn); }
  function fig(cls, owner, scale) { const g = BD().fig(cls, colorOf(owner), BD().lookOf(owner), scale); const f = temp(() => BD().dropFig(g)); g.userData.drop = f; return g; }
  function dropFig(g) { if (!g) return; if (g.userData.drop) untemp(g.userData.drop); BD().dropFig(g); }
  function hidePiece(key) { if (BD().pieces()[key]) { BD().hidePiece(key, true); hidden.add(key); } }
  function cleanupBatch() {
    for (const f of temps) { try { f(); } catch (e) { console.error(e); } }
    temps.clear();
    for (const k of hidden) BD().hidePiece(k, false);
    hidden.clear();
    for (const id in scenes) if (scenes[id] !== live) disposeBattle(scenes[id]);
    hudHide(); if (live && !live.gone) hudShow(live, live.shown);
    for (const rid in supp) if (!live || live.gone || live.rid !== rid) { BD().suppress(rid, null); delete supp[rid]; }
  }
  const supp = {};
  function suppress(rid, owners) { supp[rid] = true; BD().suppress(rid, owners); }
  function camOK(major) { return anim() && (P.follow || (major && GM().settings.follow)) && BD().userCamAge() > 2.5; }
  function look(rid, opt) { if (camOK(opt && opt.major)) BD().focusIfFar(rid, opt); }
  function frameOn(list, opt) { if (camOK(opt && opt.major)) BD().frame(list, opt); }
  function focusOn(rid, opt) { if (camOK(opt && opt.major)) BD().focus(rid, opt); }
  const seen = rid => BD().onScreen(rid, 0.04);
  const sfx = k => { if (X && X.sfx) X.sfx(k); };
  function emblem(where, html, opt) { return BD().emblem(where, html, Object.assign({ dur: T(2.2) }, opt || {}, opt && opt.dur ? { dur: T(opt.dur) } : {})); }

  // the herald: a ribbon under the top bar announcing turns, rounds and great events
  function heraldShow(o) { // {title, sub, color, crest (letter) or gl (icon), round, dur}
    if (!herald) return Promise.resolve();
    const dur = o.dur || 1.2;
    const c = o.color || '#b0852c';
    herald.innerHTML = '<div class="hcr" style="--hc:' + c + ';--hg:' + glowOf(c, 0.7) + '">' + (o.gl ? icon(o.gl) : esc(o.crest || '')) + '</div><div><h1>' + esc(o.title) + (o.round ? '<span class="rn">' + ROMAN(o.round) + '</span>' : '') + '</h1>' + (o.sub ? '<p>' + esc(o.sub) + '</p>' : '') + '</div>';
    herald.style.setProperty('--d', dur + 's');
    herald.classList.remove('on'); void herald.offsetWidth; herald.classList.add('on');
    return new Promise(res => setTimeout(res, dur * 1000));
  }
  SC.herald = heraldShow;

  // ------------------------------------------------------------------ battles fought on the board
  // A battle scene stands figures for both sides in two lines on the territory, then plays each round's duels:
  // the striker lunges, sparks show a wound, blue sparks a block, dust a miss; a figure falls when every unit it
  // stands for is dead. The bar under the top HUD counts the living on each side.
  function findBattle(id) { const s = S(); if (!s) return null; if (s.battle && s.battle.id === id) return s.battle; return (s.battles || []).find(b => b.id === id) || (s.lastBattle && s.lastBattle.id === id ? s.lastBattle : null); }
  SC.findBattle = findBattle;
  const APPROACH = { franks: [452, 170], goths: [835, 318], picts: [160, 92], persians: [1090, 640], huns: [585, 232], barbarians: null, rebels: null };
  function approachOf(f, rid) {
    if (f === 'huns' && BD().campPos()) return BD().campPos();
    const a = APPROACH[f]; if (!a) return null;
    return BD().findWild(a, 60) || a;
  }
  SC.approachOf = approachOf;
  function landSafe(p, anchor, naval) {
    for (let i = 0; i < 7; i++) {
      const y = BD().gyW(p.x, p.z);
      if (naval ? y < 0.25 : y > 0.65) break;
      p = { x: p.x + (anchor.x - p.x) * 0.3, z: p.z + (anchor.z - p.z) * 0.3 };
    }
    return { x: p.x, y: naval ? 0.3 : BD().gyW(p.x, p.z), z: p.z };
  }
  function sideIds(B) {
    const ids = Object.keys(B.roster || {});
    const a = ids.filter(id => B.roster[id].owner === B.att);
    const d = ids.filter(id => B.roster[id].owner !== B.att);
    return { a: a.length ? a : (B.attUnits || []).slice(), d: d.length ? d : (B.defUnits || []).slice() };
  }
  function deadUpTo(B, n) { const d = new Set(); (B.rounds || []).slice(0, n).forEach(rd => rd.forEach(du => { if (du.deadA) d.add(du.a); if (du.deadD) d.add(du.d); })); return d; }
  // group units into at most max figures: one per unit while they fit, else shared by kind
  function groupFigs(ids, typeOf, ownerOf, max) {
    const by = {}, order = [];
    for (const id of ids) {
      const t = typeOf(id); if (!t) continue;
      const k = ownerOf(id) + '|' + (BD().UCLS[t] || 'inf');
      if (!by[k]) { by[k] = []; order.push(k); }
      by[k].push(id);
    }
    order.sort((x, y) => (BD().CLS_RANK[y.split('|')[1]] || 0) - (BD().CLS_RANK[x.split('|')[1]] || 0));
    const total = order.reduce((a, k) => a + by[k].length, 0);
    const out = [];
    if (total <= max) { for (const k of order) for (const id of by[k]) out.push({ owner: k.split('|')[0], cls: k.split('|')[1], ids: [id] }); return out; }
    const alloc = order.map(k => Math.max(1, Math.round(by[k].length / total * max)));
    while (alloc.reduce((a, b) => a + b, 0) > max) { const i = alloc.indexOf(Math.max(...alloc)); alloc[i]--; }
    order.forEach((k, i) => { const n = alloc[i]; if (n <= 0) return; const list = by[k]; for (let j = 0; j < n; j++) out.push({ owner: k.split('|')[0], cls: k.split('|')[1], ids: list.filter((_, q) => q % n === j) }); });
    return out;
  }
  // battles are staged at "heroic scale": figures about twice the size of the pieces on the map, so a fight reads at a glance
  const BSC = 1.85, SSC = 1.2, FSC = BSC / 0.85;
  SC.FSC = FSC;
  function slots(n, center, face, naval, big) { // a line (or two) facing `face`, ranks stepping back from it
    const per = naval ? 3 : n > 10 ? 6 : 5, gap = naval ? 17 : big ? 12.5 : 9.6, rg = naval ? 17 : 11;
    const px = -face.z, pz = face.x, out = [];
    for (let i = 0; i < n; i++) {
      const rank = Math.floor(i / per), inRank = Math.min(per, n - rank * per), j = i % per;
      const off = (j - (inRank - 1) / 2) * gap + (rank % 2 ? gap * 0.35 : 0);
      out.push({ x: center.x + px * off - face.x * rank * rg, z: center.z + pz * off - face.z * rank * rg });
    }
    return out;
  }
  const scenes = {}; // battle id -> scene (prepared, playing or standing as the live battle)
  let live = null;   // the scene of the battle a local player is fighting round by round
  function prepareBattle(B, mode) {
    if (scenes[B.id]) return scenes[B.id];
    const s = S(), rid = B.region, A = BD().anchorW(rid); if (!A) return null;
    let dir = null;
    if (B.origin && B.origin !== rid && BD().anchorW(B.origin)) dir = BD().dirTo(rid, B.origin);
    else { const ap = approachOf(B.att, rid); if (ap) dir = BD().dirTo(rid, ap); }
    if (!dir || !isFinite(dir.x)) dir = { x: 0.2, z: -0.98 };
    const st = s.regions[rid], cityR = st && st.city && !B.naval ? BD().cityRadius(st.city.size) : 0;
    // both lines stand inside the contested territory: the defenders before their city, the attackers on the side they came from
    const inside = p => BD().regionAtW(p.x, p.z) === rid;
    const off0 = cityR + 9, px = -dir.z, pz = dir.x;
    const cands = [];
    for (const back of [0, 5, 10, 15]) cands.push({ x: A.x + dir.x * (off0 - back), z: A.z + dir.z * (off0 - back) });
    for (const sgn of [1, -1]) cands.push({ x: A.x + px * sgn * (cityR + 16) + dir.x * 4, z: A.z + pz * sgn * (cityR + 16) + dir.z * 4 }); // beside the city
    let dC = null, aC = null;
    for (const gap of B.naval ? [52, 40, 30] : [30, 24, 19]) {
      for (const d of cands) { const a = { x: d.x + dir.x * gap, z: d.z + dir.z * gap }; if (inside(d) && inside(a)) { dC = d; aC = a; break; } }
      if (dC) break;
    }
    if (!dC) { dC = cands[0]; aC = { x: dC.x + dir.x * (B.naval ? 52 : 30), z: dC.z + dir.z * (B.naval ? 52 : 30) }; }
    dC = landSafe(dC, A, B.naval); aC = landSafe(aC, dC, B.naval);
    const side = sideIds(B);
    const typeOf = id => (B.roster[id] || s.units[id] || {}).type;
    const max = mode === 'brief' ? 6 : 9;
    const ga = groupFigs(side.a, typeOf, () => B.att, max);
    const watchDef = rid === 'noricum';
    const gd = groupFigs(side.d, typeOf, id => watchDef ? 'watch' : ((B.roster[id] || {}).owner || 'rebels'), max);
    const faceA = { x: -dir.x, z: -dir.z }, faceD = dir;
    const bigA = ga.some(g => BD().isBig(g.cls)), bigD = gd.some(g => BD().isBig(g.cls));
    const sa = slots(ga.length, aC, faceA, B.naval, bigA), sd = slots(gd.length, dC, faceD, B.naval, bigD);
    const bs = { id: B.id, B, rid, mode, naval: !!B.naval, att: B.att, defOwners: (B.defOwners || []).slice(), dir, aC, dC, anchor: A, figs: [], figOf: {}, dead: new Set(), shown: 0, gone: false, standing: false };
    const mk = (g, slot, sideKey, face) => {
      const cls = B.naval ? 'ship' : g.cls;
      const obj = BD().fig(cls, colorOf(g.owner), BD().lookOf(g.owner), B.naval ? SSC : BSC);
      obj.rotation.order = 'YXZ';
      obj.scale.setScalar(0.01); obj.visible = false;
      const p = landSafe(slot, sideKey === 'a' ? aC : dC, B.naval);
      const f = { obj, ids: g.ids, cls, owner: g.owner, side: sideKey, alive: true, base: p, face: Math.atan2(face.x, face.z) + (cls === 'ship' ? -Math.PI / 2 : 0), ph: Math.random() * 6 };
      obj.rotation.y = f.face;
      bs.figs.push(f); for (const id of g.ids) bs.figOf[id] = f;
      return f;
    };
    ga.forEach((g, i) => mk(g, sa[i], 'a', faceA));
    gd.forEach((g, i) => mk(g, sd[i], 'd', faceD));
    bs.unidle = BD().onFrame((dt, t) => { // breathing and bobbing while they stand
      if (bs.gone) return false;
      for (const f of bs.figs) {
        if (!f.alive || f.busy) continue;
        if (f.cls === 'ship') { f.obj.position.y = 0.3 + Math.sin(t * 1.7 + f.ph) * 0.3; f.obj.rotation.z = Math.sin(t * 1.3 + f.ph) * 0.05; }
        else if (f.placed) f.obj.position.y = f.base.y + Math.abs(Math.sin(t * 2.4 + f.ph)) * 0.32;
      }
      return true;
    });
    scenes[B.id] = bs;
    return bs;
  }
  const BATTLE_PITCH = 0.8; // a lower, closer camera for battles; the earlier tilt comes back afterwards
  function restorePitch(bs, back) { // `back`: also step back to show the whole territory
    if (!bs || bs.pitch0 == null) return;
    const p = bs.pitch0; bs.pitch0 = null;
    if (BD().userCamAge() > 1.5 && Math.abs(BD().camState().pitch - BATTLE_PITCH) < 0.02) {
      BD().camSet({ pitch: p, dist: Math.max(320, bs.dist0 || 0) }, 2.5); // the earlier tilt and height come back
      if (back) BD().focus(bs.rid, { dist: 380, rate: 2.5 });
    }
  }
  function disposeBattle(bs) {
    if (!bs || bs.gone) return;
    bs.gone = true;
    if (bs.unidle) bs.unidle();
    for (const f of bs.figs) BD().dropFig(f.obj);
    delete scenes[bs.id];
    if (live === bs) live = null;
  }
  // the battle bar under the top HUD
  function hudHtml(bs, roundNo) {
    const side = sideIds(bs.B);
    const pips = (ids, owner) => {
      const c = colorOf(owner); const alive = ids.filter(id => !bs.dead.has(id)).length;
      const n = Math.min(ids.length, 24);
      let h = '<div class="pp" style="--c:' + c + '">'; for (let i = 0; i < n; i++) h += '<i class="' + (i >= Math.ceil(alive * n / Math.max(1, ids.length)) ? 'dead' : '') + '"></i>'; h += '</div>';
      return { h, alive };
    };
    const A = pips(side.a, bs.att), dOwner = bs.rid === 'noricum' ? 'watch' : (bs.defOwners[0] || 'rebels'), D = pips(side.d, dOwner);
    const dn = bs.rid === 'noricum' ? 'The Watch' : bs.defOwners.map(nameOf).join(' & ') || 'Defenders';
    return '<div class="sd a">' + crest(bs.att) + '<span class="nm">' + esc(nameOf(bs.att)) + '</span>' + A.h + '<span class="n">' + A.alive + '</span></div>' +
      '<div class="mid">' + icon(bs.naval ? 'anchor' : 'swords') + '<small>' + esc(R().reg(bs.rid).name) + (roundNo ? ' · ' + ROMAN(roundNo) : '') + '</small></div>' +
      '<div class="sd d">' + crest(dOwner) + '<span class="nm">' + esc(dn) + '</span>' + D.h + '<span class="n">' + D.alive + '</span></div>';
  }
  let hudFor = null;
  function hudShow(bs, roundNo) { if (!bhud) return; hudFor = bs.id; bhud.innerHTML = hudHtml(bs, roundNo); bhud.classList.remove('hide'); }
  function hudHide(bs) { if (!bhud || (bs && hudFor !== bs.id)) return; hudFor = null; bhud.classList.add('hide'); }
  SC.hudHide = () => hudHide();
  // figures take the field: defenders step out from the garrison, attackers arrive (from a march, or marching in)
  async function deploy(bs, fromMarch) {
    const A = bs.anchor, dur = T(bs.mode === 'brief' ? 0.32 : 0.45);
    bs.figs.forEach((f, i) => {
      const o = f.obj; o.visible = true;
      const start = f.side === 'd' ? { x: A.x + (f.base.x - A.x) * 0.25, z: A.z + (f.base.z - A.z) * 0.25 }
        : fromMarch && f.marched ? { x: o.position.x, z: o.position.z } : { x: f.base.x + bs.dir.x * 18, z: f.base.z + bs.dir.z * 18 };
      const s0 = f.side === 'a' && fromMarch && f.marched ? 1 : 0.01;
      f.busy = true;
      BD().tween(dur + i * 0.02, k => {
        const e = BD().easeOut(k);
        o.position.set(start.x + (f.base.x - start.x) * e, (f.cls === 'ship' ? 0.3 : BD().gyW(start.x + (f.base.x - start.x) * e, start.z + (f.base.z - start.z) * e)) + Math.abs(Math.sin(k * Math.PI * 3)) * 1.0, start.z + (f.base.z - start.z) * e);
        o.scale.setScalar(Math.max(0.01, s0 + (1 - s0) * Math.min(1, k * 1.6)));
        o.rotation.y = f.face;
      }).then(() => { f.busy = false; f.placed = true; o.position.set(f.base.x, f.base.y, f.base.z); });
    });
    bs.standing = true;
    await W(bs.mode === 'brief' ? 0.36 : 0.5);
  }
  function strikeFx(bs, e, dur, full) {
    if (bs.gone) return;
    const fa = bs.figOf[e.a], fd = bs.figOf[e.d];
    if (fa && fa.alive) {
      const tgt = fd ? fd.base : fa.side === 'a' ? bs.dC : bs.aC;
      const dx = tgt.x - fa.base.x, dz = tgt.z - fa.base.z, d = Math.hypot(dx, dz) || 1;
      const reach = Math.min(d * 0.42, BD().isMounted(fa.cls) ? 15 : fa.cls === 'ship' ? 19 : 11);
      fa.busy = true;
      BD().tween(dur, k => {
        if (bs.gone) return;
        const s = Math.sin(Math.PI * k);
        fa.obj.position.x = fa.base.x + dx / d * reach * s; fa.obj.position.z = fa.base.z + dz / d * reach * s;
        fa.obj.position.y = fa.base.y + s * (fa.cls === 'ship' ? 0 : 1.3);
        fa.obj.rotation.x = s * 0.18;
      }).then(() => { if (bs.gone) return; fa.busy = false; fa.obj.position.set(fa.base.x, fa.base.y, fa.base.z); fa.obj.rotation.x = 0; });
    }
    BD().wait(dur * 0.48).then(() => {
      if (bs.gone || !fd) return;
      const at = { x: fd.base.x + (fa ? (fa.base.x - fd.base.x) * 0.12 : 0), y: fd.base.y + 5.2, z: fd.base.z + (fa ? (fa.base.z - fd.base.z) * 0.12 : 0) };
      if (e.hit && !e.block) { BD().burstAt(at, bs.naval ? 'splash' : 'hit', { scale: full ? 1.7 : 1.2 }); if (full) BD().shake(0.25, 0.18); }
      else if (e.hit && e.block) { BD().burstAt(at, 'block', { scale: full ? 1.7 : 1.2 }); if (full) emblem({ x: at.x, y: at.y + 6, z: at.z }, chip('shield', null, '#3d6fb0', 'sm'), { dur: 0.8, rise: 10 }); }
      else BD().burstAt({ x: at.x, y: fd.base.y, z: at.z }, bs.naval ? 'wake' : 'whiff', { scale: 1.6 });
      if (e.kill && full) emblem({ x: at.x, y: at.y + 8, z: at.z }, chip('skull', null, '#a5262c', 'sm'), { dur: 0.9, rise: 12 });
    });
  }
  function fall(bs, f) {
    if (!f.alive) return;
    f.alive = false; f.busy = true;
    const o = f.obj, y0 = o.position.y;
    if (f.cls === 'ship') {
      BD().burstAt(f.base, 'splash', { scale: 2.2 });
      BD().tween(T(1.1), k => { if (bs.gone) return; o.rotation.z = k * 0.6; o.position.y = 0.3 - k * 9; }).then(() => { o.visible = false; });
      return;
    }
    BD().tween(T(0.34), k => { if (bs.gone) return; o.rotation.x = -1.45 * BD().easeIn(k); o.position.y = y0 - 0.6 * k; })
      .then(() => { if (bs.gone) return; BD().burstAt({ x: o.position.x, y: f.base.y, z: o.position.z }, 'fall', { scale: 1.8 }); return BD().wait(T(0.7)); })
      .then(() => BD().tween(T(0.5), k => { if (bs.gone) return; o.position.y = f.base.y - 0.6 - 6 * k; o.scale.setScalar(Math.max(0.01, 1 - k * 0.6)); }))
      .then(() => { o.visible = false; });
  }
  function applyDeaths(bs, rd) {
    for (const du of rd) { if (du.deadA) bs.dead.add(du.a); if (du.deadD) bs.dead.add(du.d); }
    for (const f of bs.figs) if (f.alive && f.ids.every(id => bs.dead.has(id))) fall(bs, f);
  }
  async function playRound(bs, rd, roundNo, quick) {
    if (!rd || bs.gone) return;
    const full = !quick && bs.mode !== 'brief';
    const k = quick ? 0.55 : full ? 1 : 0.7;
    if (!anim()) { applyDeaths(bs, rd); hudShow(bs, roundNo); return; }
    sfx('clash');
    let tEnd = 0;
    rd.forEach((du, i) => {
      let t = i * 0.07 * k;
      for (const e of du.ev) { const tt = t; BD().wait(T(tt)).then(() => strikeFx(bs, e, T(0.32 * k), full)); t += 0.3 * k; }
      tEnd = Math.max(tEnd, t);
    });
    await W(tEnd + 0.05);
    applyDeaths(bs, rd);
    hudShow(bs, roundNo);
    await W(0.32 * k);
  }
  function resultPlaque(bs, result) {
    const rn = esc(R().reg(bs.rid).name);
    if (result === 'att') {
      if (isHouse(bs.att)) return plaque({ title: 'Victory', sub: 'House ' + esc(nameOf(bs.att)) + ' takes ' + rn, color: colorOf(bs.att), gl: 'laurel', crests: crest(bs.att, 'lg') });
      return plaque({ title: bs.att === 'rebels' || bs.att === 'barbarians' ? 'Overrun' : 'Breakthrough', sub: esc(Who(bs.att)) + ' ' + vb(bs.att, 'win') + ' at ' + rn, color: '#c0392b', gl: FIC[bs.att] || 'axe', crests: crest(bs.att, 'lg') });
    }
    if (result === 'retreat') return plaque({ title: 'Retreat', sub: esc(Who(bs.att)) + ' ' + vb(bs.att, 'fall') + ' back from ' + rn, color: '#8b7b66', gl: 'retreat', crests: crest(bs.att, 'lg') });
    const d = bs.rid === 'noricum' ? ['watch'] : bs.defOwners.length ? bs.defOwners : ['rebels'];
    return plaque({ title: bs.rid === 'noricum' ? 'The Watch holds' : 'Held', sub: (d.length > 1 ? esc(d.map(nameOf).join(' & ')) + ' hold ' : esc(Who(d[0])) + ' ' + vb(d[0], 'hold') + ' ') + rn, color: colorOf(d[0]), gl: 'shield', crests: d.slice(0, 2).map(o => crest(o, 'lg')).join('') });
  }
  async function endBattle(bs, result) {
    if (!bs || bs.gone) return;
    const viewer = X && X.viewer ? X.viewer() : null;
    const brief = bs.mode === 'brief';
    // any fallen left standing (rounds skipped while fast-forwarding) go down now
    const B = findBattle(bs.id) || bs.B;
    bs.B = B;
    if (B && B.rounds) { for (let i = bs.shown; i < B.rounds.length; i++) applyDeaths(bs, B.rounds[i]); bs.shown = B.rounds.length; }
    hudShow(bs, B && B.rounds ? B.rounds.length : 0);
    if (anim()) {
      const winSide = result === 'att' ? 'a' : result === 'def' ? 'd' : null;
      const vMine = viewer && (bs.att === viewer || bs.defOwners.includes(viewer));
      const vWon = vMine && ((result === 'att' && bs.att === viewer) || (result !== 'att' && bs.defOwners.includes(viewer) && result !== 'retreat') || (result === 'retreat' && bs.defOwners.includes(viewer)));
      sfx(vMine ? (vWon ? 'fanfare' : 'fail') : 'drum');
      for (const f of bs.figs) {
        if (!f.alive) continue;
        if (winSide && f.side === winSide) { // the winners cheer
          f.busy = true; const ph = Math.random() * 0.2;
          BD().tween(T(0.75), k => { if (bs.gone) return; const kk = Math.max(0, k - ph); f.obj.position.y = (f.cls === 'ship' ? 0.3 : f.base.y) + Math.abs(Math.sin(kk * Math.PI * 2.5)) * (f.cls === 'ship' ? 1.1 : 3.8); }).then(() => { f.busy = false; });
        } else if (result === 'retreat' && f.side === 'a') { // the attackers turn and go
          f.busy = true; f.obj.rotation.y = f.face + Math.PI;
          const sx = f.obj.position.x, sz = f.obj.position.z;
          BD().tween(T(0.9), k => { if (bs.gone) return; const x = sx + bs.dir.x * 34 * k, z = sz + bs.dir.z * 34 * k; f.obj.position.set(x, f.cls === 'ship' ? 0.3 : BD().gyW(x, z) + Math.abs(Math.sin(k * 14)) * 1.0, z); f.obj.scale.setScalar(Math.max(0.01, 1 - k * 0.7)); });
        }
      }
      const winner = result === 'att' ? bs.att : result === 'def' ? (bs.rid === 'noricum' ? 'watch' : bs.defOwners[0]) : null;
      if (winner) BD().burstAt({ x: (bs.aC.x + bs.dC.x) / 2, y: bs.dC.y + 8, z: (bs.aC.z + bs.dC.z) / 2 }, 'sparkle', { color: colorOf(winner), scale: 1.6 });
      emblem({ x: (bs.aC.x + bs.dC.x) / 2, y: Math.max(bs.aC.y, bs.dC.y) + 14, z: (bs.aC.z + bs.dC.z) / 2 }, resultPlaque(bs, result), { dur: brief ? 1.6 : 2.4, rise: 6 });
      await W(brief ? 0.85 : 1.25);
      for (const f of bs.figs) if (f.alive || f.obj.visible) {
        f.busy = true; const o = f.obj, y0 = o.position.y, s0 = o.scale.x;
        BD().tween(T(0.4), k => { if (bs.gone) return; o.scale.setScalar(Math.max(0.01, s0 * (1 - k))); o.position.y = y0 - k * 3; });
      }
      await W(0.38);
    }
    restorePitch(bs, bs.mode !== 'brief');
    hudHide(bs);
    disposeBattle(bs);
  }
  // fast-forward or a battle off screen: no figures, just a flash where it happened
  function quietBattle(rid) { BD().flash(rid, 0.9); BD().burst(rid, 'clash'); }

  // ------------------------------------------------------------------ choosing how much of a battle to show
  function battleMode(B) {
    if (!anim()) return 'none';
    if (live && live.id === B.id) return 'live';
    const v = X && X.viewer ? X.viewer() : null, s = S();
    const ah = s.houses[B.att];
    if (B.status === 'await' && ah && ah.ctrl === 'human' && (!X.isLocal || X.isLocal(B.att))) return 'live';
    const mine = v && (B.att === v || (B.defOwners || []).includes(v));
    const major = mine || B.region === 'noricum' || B.invasion || B.status === 'await';
    if (!seen(B.region) && !camOK(major)) return 'none';
    return major ? 'full' : 'brief';
  }
  function nextFx(list, i, pred, stop) { for (let j = i + 1; j < list.length; j++) { const e = list[j]; if (pred(e)) return j; if (stop && stop(e)) return -1; } return -1; }
  const stopAt = e => e.type === 'move' || e.type === 'turn' || e.type === 'battleStart' || e.type === 'invasion';
  function unitOf(id) { const s = S(); if (s.units[id]) return s.units[id]; for (const B of [s.battle, s.lastBattle].concat(s.battles || [])) if (B && B.roster && B.roster[id]) return B.roster[id]; return null; }
  function moveFigs(ids, max) { // the classes a marching column shows: the commonest kinds first, at most max
    const us = ids.map(unitOf).filter(Boolean);
    if (!us.length) return ['inf'];
    return BD().stackFigs(us.concat(us, us)).slice(0, Math.min(max, us.length));
  }
  function hideOrigin(e) { // the stack a column leaves vanishes while it marches, if the whole stack goes
    const from = e.path[0], ps = BD().piecesAt(from);
    for (const p of ps) if (p.owner === e.owner || (p.owner === 'watch')) { if (p.units && p.units.length && p.units.every(id => e.units.includes(id))) hidePiece(p.key); }
  }
  const W3 = p => ({ x: p.x, y: p.y, z: p.z });

  // ------------------------------------------------------------------ the set pieces, one per kind of event
  const H = {};
  H.turn = async e => {
    const s = S(), h = s.houses[e.h]; if (!h || h.ctrl === 'human' || P.quietTurn) return;
    if (X.status) X.status(null); // the bar names the house now moving
    const cap = capOf(e.h);
    if (cap && camOK() && P.sp <= 1) BD().focus(cap, { dist: Math.max(380, Math.min(BD().camState().dist, 700)) });
    Object.keys(s.regions).filter(r => s.regions[r].owner === e.h).forEach((r, k) => BD().wait(k * 0.02).then(() => BD().flash(r, 0.8)));
    if (cap) BD().ring(cap, h.color, { r1: 44, dur: T(1.0) });
    const c = s.chars[h.caesar];
    await heraldShow({ title: 'House ' + h.name, sub: (c ? c.name + ' · ' : '') + (h.ctrl === 'online' ? 'Online player' : 'CPU · ' + h.ctrl), color: h.color, crest: h.name[0], round: s.round, dur: 1.05 / P.sp });
  };
  H.roundEnd = async e => {
    if (X.status) X.status('The board acts · end of round ' + ROMAN(e.round));
    sfx('bell');
    await heraldShow({ title: 'End of Round ' + e.round, sub: 'The board acts: invasions, revolts and the Watch', gl: 'hourglass', color: '#b0852c', dur: 1.4 / P.sp });
  };
  H.move = async (e, list, i) => {
    const s = S(), v = X.viewer();
    const ids = e.units || [], first = unitOf(ids[0]);
    if (!first || !e.path || e.path.length < 2) return;
    const spy = first.type === 'SIC';
    if (spy && !GM().allSpies && e.owner !== v) return;
    const ship = R().UNITS[first.type] && R().UNITS[first.type].kind === 'ship';
    const dest = e.path[e.path.length - 1];
    const j = nextFx(list, i, x => x.type === 'battleStart' && x.region === dest && x.att === e.owner, x => x.type === 'move' || x.type === 'turn');
    const B = j >= 0 ? findBattle(list[j].battle) : null;
    const mine = e.owner === v;
    if (!P.human) { if (camOK() && !seen(dest)) BD().frame([e.path[0], dest], { min: 260, max: 760, pad: 60 }); }
    else if (B && !seen(dest)) BD().focusIfFar(dest);
    if (!P.human && !camOK() && !seen(dest) && !seen(e.path[0])) return; // nobody is looking
    hideOrigin(e);
    const mode = B ? battleMode(B) : 'none';
    if (B && mode !== 'none') { // the column halts before the enemy line and becomes the attack
      const bs = prepareBattle(B, mode);
      const objs = bs.figs.filter(f => f.side === 'a').map(f => { f.marched = true; f.obj.visible = true; return f.obj; });
      const pts = e.path.slice(0, -1).concat([W3(bs.aC)]);
      const m = BD().march({ pts, objs, keep: true, fsc: FSC, sea: ship, std: isHouse(e.owner) && !ship, speed: P.sp, dur: Math.max(0.7, Math.min(1.8, 0.45 * e.path.length)) });
      await m.done;
      bs.marched = true;
      return;
    }
    const cls = spy ? ['spy'] : ship ? Array(Math.min(3, ids.length)).fill('ship') : moveFigs(ids, mine || P.human ? 6 : 4);
    const color = colorOf(e.owner), look = BD().lookOf(e.owner);
    const m = BD().march({ pts: e.path, figs: cls.map(c => ({ cls: c, color, look })), sea: ship, std: isHouse(e.owner) && !ship && !spy, speed: P.sp, dur: P.human ? Math.max(0.6, Math.min(1.4, 0.42 * e.path.length)) : undefined });
    temp(() => m.figs.forEach(f => BD().dropFig(f)));
    await m.done;
    if (!ship && !spy) BD().burst(dest, 'dust');
  };
  H.battleStart = async (e, list, i) => {
    const B = findBattle(e.battle);
    if (!B) { if (anim()) quietBattle(e.region); return; }
    let bs = scenes[B.id];
    const mode = bs ? bs.mode : battleMode(B);
    if (mode === 'none') { if (anim()) quietBattle(e.region); return; }
    if (!bs) bs = prepareBattle(B, mode);
    if (!bs) return;
    if (mode === 'live') live = bs;
    const field = [W3(bs.aC), W3(bs.dC)];
    if (mode === 'live') { if (BD().userCamAge() > 1.5) { bs.pitch0 = BD().camState().pitch; bs.dist0 = BD().camState().dist; BD().frame(field, { min: 125, max: 240, pad: 34, screenY: 0.36, rate: 4, pitch: BATTLE_PITCH, lift: true }); } }
    else if (camOK(mode === 'full')) { bs.pitch0 = BD().camState().pitch; bs.dist0 = BD().camState().dist; BD().frame(field, { min: 130, max: mode === 'brief' ? 260 : 220, pad: 40, screenY: 0.56, pitch: BATTLE_PITCH, lift: true }); }
    suppress(bs.rid, [bs.att, 'watch'].concat(bs.defOwners));
    const mid = { x: (bs.aC.x + bs.dC.x) / 2, y: Math.max(bs.aC.y, bs.dC.y), z: (bs.aC.z + bs.dC.z) / 2 };
    sfx('clash');
    BD().burstAt(mid, 'battle');
    BD().glow(bs.rid, 'threat', 0.8, T(1.6));
    if (mode !== 'brief') {
      const dOwner = bs.rid === 'noricum' ? 'watch' : bs.defOwners[0] || 'rebels';
      emblem({ x: mid.x, y: mid.y + (mode === 'live' ? 9 : 15), z: mid.z }, plaque({ title: (bs.naval ? 'Sea battle of ' : 'Battle of ') + esc(R().reg(bs.rid).name), color: '#e0bd65', crests: crest(bs.att), gl: bs.naval ? 'anchor' : 'swords', crests2: crest(dOwner), sub: esc(Who(bs.att)) + ' ' + vb(bs.att, 'attack') + ' · ' + (bs.rid === 'noricum' ? 'the Watch defends' : bs.defOwners.length > 1 ? esc(bs.defOwners.map(nameOf).join(' & ')) + ' defend' : bs.defOwners.length ? esc(who(bs.defOwners[0])) + ' ' + vb(bs.defOwners[0], 'defend') : 'the garrison defends') }), { dur: 1.9, rise: 5 });
    }
    hudShow(bs, 0);
    await deploy(bs, bs.marched);
  };
  H.battleRound = async e => {
    const bs = scenes[e.battle]; if (!bs) return;
    const B = findBattle(e.battle) || bs.B; bs.B = B;
    while (bs.shown < (e.n || 0) && B.rounds && bs.shown < B.rounds.length) {
      const idx = bs.shown++;
      if (bs.mode === 'brief' && idx >= 2) { applyDeaths(bs, B.rounds[idx]); hudShow(bs, idx + 1); continue; }
      await playRound(bs, B.rounds[idx], idx + 1, bs.mode === 'brief' ? idx >= 1 : idx >= 4);
    }
  };
  H.battleEnd = async e => {
    const bs = scenes[e.battle];
    if (bs) await endBattle(bs, e.result);
    else if (anim()) { BD().flash(e.region, 1.0); BD().floatText(e.region, e.result === 'att' ? (isHouse(e.att) ? 'Victory' : 'Overrun') : e.result === 'retreat' ? 'Retreat' : 'Held', e.result === 'att' ? '#ffe08a' : '#e8e1d4'); }
  };
  H.claim = async e => {
    const s = S();
    if (!anim()) return;
    if (!P.human && !camOK() && !seen(e.region)) { BD().sweepNow(s, e.region, e.from); return; }
    const color = colorOf(e.h), big = e.prev && isHouse(e.prev);
    if (big) look(e.region);
    BD().sweepNow(s, e.region, e.from, T(1.1));
    const pl = BD().plant(e.region, color, { dur: T(0.4) });
    if (pl) temp(pl.remove);
    BD().wait(T(0.42)).then(() => BD().burst(e.region, 'claim', { color }));
    sfx('drum');
    emblem(e.region, big ? plaque({ title: 'Captured', sub: esc(R().reg(e.region).name) + ' falls to House ' + esc(nameOf(e.h)), color, gl: 'flag', crests: crest(e.h), crests2: crest(e.prev, 'fallen') }) : chip('flag', esc(R().reg(e.region).name), color), { dur: big ? 2.2 : 1.5, h: 34 });
    await W(big ? 1.0 : 0.6);
  };
  H.city = async e => {
    if (!anim()) return;
    const s = S(), st = s.regions[e.region], owner = st && st.owner;
    if (!P.human) look(e.region);
    BD().syncCity(s, e.region);
    BD().ring(e.region, colorOf(owner), { r1: 36, dur: T(1.0) });
    BD().beam(e.region, '#ffe6a0', { dur: T(1.1), h: 40, r: 7, a: 0.5 });
    sfx('drum');
    emblem(e.region, chip('hammer', 'City founded', colorOf(owner)), { dur: 1.9, h: 30 });
    await W(P.human ? 0.6 : 0.8);
  };
  H.invest = async e => {
    if (!anim()) return;
    const s = S(), st = s.regions[e.region]; if (!st || !st.city) return;
    if (!P.human && !camOK() && !seen(e.region)) { BD().syncCity(s, e.region); return; }
    BD().syncCity(s, e.region);
    BD().burst(e.region, 'coins'); sfx('coin');
    BD().glow(e.region, 'gold', 0.8, T(1.2));
    emblem(e.region, chip('up', st.city.size + '<small style="opacity:.7">/' + st.city.max + '</small>', colorOf(st.owner)), { dur: 1.5, h: 28 });
    await W(P.human ? 0.3 : 0.45);
  };
  function rise(where, cls, owner, n, opt) { // a few figures climb out of the ground around a place, then fold into the stack
    opt = opt || {};
    const A = BD().toW(where); if (!A) return;
    const k0 = Math.random() * 6;
    for (let k = 0; k < n; k++) {
      const a = k0 + k / n * Math.PI * 2, rr = n === 1 ? 0 : opt.r || 6;
      const x = A.x + Math.cos(a) * rr, z = A.z + Math.sin(a) * rr, y = BD().gyW(x, z);
      const g = fig(cls, owner, 0.85); g.rotation.y = Math.atan2(x - A.x, z - A.z) || 0; g.scale.setScalar(0.01);
      const hold = T(opt.hold != null ? opt.hold : 0.55);
      BD().wait(T(k * 0.06)).then(() => BD().tween(T(0.38), q => { g.position.set(x, y - 3 * (1 - BD().easeOut(q)), z); g.scale.setScalar(Math.max(0.01, BD().easeBack(q))); }))
        .then(() => { BD().burstAt({ x, y, z }, 'trail', { scale: 2 }); return BD().wait(hold); })
        .then(() => opt.stay ? null : BD().tween(T(0.3), q => { g.position.set(x + (A.x - x) * q, y, z + (A.z - z) * q); g.scale.setScalar(Math.max(0.01, 1 - q)); }))
        .then(() => { if (!opt.stay) dropFig(g); });
    }
  }
  H.recruit = async e => {
    if (!anim()) return;
    const v = X.viewer();
    if (e.spy && !GM().allSpies && e.h !== v) return;
    if (!P.human && !camOK() && !seen(e.region)) return;
    const owner = e.watch ? 'watch' : e.h, color = e.watch ? '#9a4cc2' : colorOf(e.h);
    const U = R().UNITS[e.utype] || { name: e.utype, short: e.utype };
    if (e.spy) { BD().burst(e.region, 'smoke'); emblem(e.region, chip('dagger', '+' + (e.n || 1), '#3b2a4a'), { dur: 1.4, h: 22 }); await W(0.4); return; }
    BD().beam(e.region, color, { dur: T(1.15), h: 58, r: 4.5 });
    const cls = BD().UCLS[e.utype] || 'inf';
    if (cls !== 'ship') rise(e.region, cls, owner, Math.min(4, e.n || 1));
    sfx('muster');
    emblem(e.region, chip(X.unitIcon ? X.unitIcon(e.utype) : 'helmet', '+' + (e.n || 1) + ' ' + esc(U.name || U.short), color), { dur: 1.7, h: 24 });
    if (e.heir) emblem(e.region, plaque({ title: esc(e.heir), sub: 'joins the Imperial Watch', color: '#7d3a9a', gl: 'tower' }), { dur: 2.2, h: 46 });
    await W(P.human ? 0.4 : 0.55);
  };
  H.disband = async e => {
    if (!anim() || !e.region) return;
    BD().burst(e.region, 'dust');
    emblem(e.region, chip('minus', String(e.n || 1), '#6b6259'), { dur: 1.3, h: 22 });
    await W(0.25);
  };
  H.marriage = async e => {
    if (!anim()) return;
    const v = X.viewer(), mine = e.h === v || e.giver === v;
    if (e.commoner) {
      const cap = capOf(e.h); if (!cap) return;
      if (!P.human && !camOK() && !seen(cap)) return;
      if (!P.human) look(cap);
      BD().burst(cap, 'petals', { scale: 0.6 });
      sfx('chime');
      emblem(cap, plaque({ title: 'A wedding', sub: esc(e.a) + ' weds ' + esc(e.b) + ', a commoner', color: colorOf(e.h), mid: '<div class="rings"><i></i><i></i></div>' }), { dur: 2.1, h: 30 });
      await W(mine ? 1.0 : 0.75);
      return;
    }
    const ca = capOf(e.giver), cb = capOf(e.h); if (!ca || !cb) return;
    if (!P.human && !camOK(mine) && !seen(ca) && !seen(cb)) return;
    if (!P.human || !(seen(ca) && seen(cb))) frameOn([ca, cb], { pad: 90, min: 300, max: 1150, major: mine });
    await W(0.3);
    const arc = BD().arc(ca, cb, '#ffd25a', { dur: T(1.0), width: 1.3 }); if (arc) temp(arc.remove);
    BD().ring(ca, colorOf(e.giver), { r1: 30, dur: T(0.8) });
    sfx('chime');
    await W(1.0);
    BD().burst(cb, 'petals'); BD().ring(cb, colorOf(e.h), { r1: 40, dur: T(0.9) });
    BD().glow(cb, 'gold', 0.8, T(1.6)); BD().glow(ca, 'gold', 0.6, T(1.6));
    const top = arc ? arc.point(0.5) : null;
    emblem(top ? { x: top.x, y: top.y + 4, z: top.z } : cb, plaque({ title: 'Marriage alliance', sub: e.joins ? esc(e.groom) + ' weds ' + esc(e.bride) + ' and joins her house' : esc(e.bride) + ' weds ' + esc(e.groom), color: '#e0bd65', crests: crest(e.giver), mid: '<div class="rings"><i></i><i></i></div>', crests2: crest(e.h) }), { dur: 2.5 });
    await W(mine ? 1.3 : 1.0);
    if (arc) arc.fade(T(0.7));
  };
  H.birth = async e => {
    if (!anim()) return;
    const cap = capOf(e.h); if (!cap || (!P.human && !seen(cap) && !camOK())) return;
    if (!seen(cap) && e.h === X.viewer()) look(cap);
    const kids = e.kids || [], sons = kids.filter(g => g !== 'f').length, dau = kids.length - sons;
    const part = (n, one, many) => n ? (n === 1 ? 'a ' + one : n + ' ' + many) : '';
    const what = [part(sons, 'son', 'sons'), part(dau, 'daughter', 'daughters')].filter(Boolean).join(' and ');
    BD().burst(cap, 'sparkle', { color: [1, 0.95, 0.8], scale: 1.3 });
    BD().burst(cap, 'petals', { scale: 0.7 });
    BD().ring(cap, colorOf(e.h), { r1: 24, dur: T(0.9) });
    const icons = kids.map(g => '<b style="background:' + (g === 'f' ? '#c2607e' : '#3d6fb0') + '">' + (g === 'f' ? '♀' : '♂') + '</b>').join('');
    emblem(cap, plaque({ title: kids.length === 1 ? (sons ? 'A son is born' : 'A daughter is born') : 'Heirs are born', sub: 'House ' + esc(nameOf(e.h)) + ' is blessed with ' + what, color: colorOf(e.h), crests: crest(e.h), mid: '<span class="kids">' + icons + '</span>' }), { dur: 2.0, h: 34 });
    sfx('chime');
    await W(0.7);
  };
  H.death = async e => {
    if (!anim()) return;
    const where = e.region || capOf(e.h); if (!where) return;
    const mine = e.h === X.viewer();
    if (!P.human && !camOK(mine) && !seen(where)) return;
    look(where, { major: mine });
    const kill = e.cause === 'assassinated';
    BD().burst(where, kill ? 'smoke' : 'ash');
    if (mine && !reduced()) BD().screenSat(0.3, T(0.6)).then(() => BD().screenSat(1.07, T(1.3)));
    sfx(kill ? 'stab' : 'toll');
    emblem(where, plaque({ title: esc(e.name), sub: (kill ? 'Murdered by a Sicarius' : e.cause === 'watch' ? 'Falls with the Imperial Watch' : 'Dies of natural causes') + ' · Round ' + ROMAN(Math.max(1, S().round)), color: kill ? '#a5262c' : '#6e6258', gl: kill ? 'dagger' : 'skull', crests: crest(e.h) }), { dur: 2.1, h: 30 });
    await W(mine ? 1.2 : 0.8);
  };
  H.succession = async e => {
    if (!anim()) return;
    const cap = capOf(e.h); if (!cap || (!P.human && !camOK() && !seen(cap))) return;
    BD().beam(cap, '#ffd25a', { dur: T(1.3), h: 56, r: 4 });
    sfx('fanfare');
    emblem(cap, plaque({ title: esc(e.name), sub: 'becomes Caesar of House ' + esc(nameOf(e.h)), color: colorOf(e.h), gl: 'crown', crests: crest(e.h), c2: '#ffe08a' }), { dur: 2.1, h: 52 });
    await W(e.h === X.viewer() ? 1.1 : 0.85);
  };
  H.fealty = async e => {
    if (!anim()) return;
    const s = S(), a = capOf(e.h), b = capOf(e.to);
    const mine = e.h === X.viewer() || e.to === X.viewer();
    if (a && b) frameOn([a, b], { pad: 90, min: 300, max: 1150, major: true });
    await W(0.3);
    const arc = a && b ? BD().arc(a, b, colorOf(e.to), { dur: T(0.9), width: 1.2 }) : null; if (arc) temp(arc.remove);
    sfx('fanfare');
    await W(0.9);
    for (const rid of Object.keys(s.regions)) if (s.regions[rid].owner === e.h) BD().sweepNow(s, rid, b, T(1.3));
    if (b) { BD().ring(b, colorOf(e.to), { r1: 48, dur: T(1.0) }); BD().burst(b, 'sparkle', { color: colorOf(e.to) }); }
    const top = arc ? arc.point(0.5) : null;
    emblem(top ? { x: top.x, y: top.y + 4, z: top.z } : (a || b), plaque({ title: 'An oath of fealty', sub: 'House ' + esc(nameOf(e.h)) + ' kneels to House ' + esc(nameOf(e.to)), color: colorOf(e.to), crests: crest(e.h), mid: '<span class="gl">' + icon('hand') + '</span>', crests2: crest(e.to, 'lg') }), { dur: 2.6 });
    await W(mine ? 1.4 : 1.1);
    if (arc) arc.retract(T(0.6));
  };
  H.truce = async e => {
    if (!anim()) return;
    const a = capOf(e.a), b = capOf(e.b); if (!a || !b) return;
    const mine = e.a === X.viewer() || e.b === X.viewer();
    if (!mine && !camOK() && !seen(a) && !seen(b)) return;
    frameOn([a, b], { pad: 90, min: 300, max: 1150, major: mine });
    await W(0.25);
    const arc = BD().arc(a, b, '#d6efc4', { dur: T(0.8), width: 0.9 }); if (arc) temp(arc.remove);
    await W(0.8);
    sfx('bell');
    const top = arc ? arc.point(0.5) : null;
    emblem(top ? { x: top.x, y: top.y + 4, z: top.z } : a, plaque({ title: 'Truce', sub: 'Houses ' + esc(nameOf(e.a)) + ' and ' + esc(nameOf(e.b)), color: '#7ea05e', crests: crest(e.a), mid: '<span class="gl">' + icon('hand') + '</span>', crests2: crest(e.b) }), { dur: 2.1 });
    await W(0.8);
    if (arc) arc.fade(T(0.6));
  };
  H.truceBroken = async e => {
    if (!anim()) return;
    const a = capOf(e.a), b = capOf(e.b); if (!a || !b) return;
    const mine = e.a === X.viewer() || e.b === X.viewer();
    if (!mine && !camOK() && !seen(a) && !seen(b)) return;
    frameOn([a, b], { pad: 90, min: 300, max: 1150, major: mine });
    const arc = BD().arc(a, b, '#ff5a3c', { dur: T(0.5), width: 1.1 }); if (arc) temp(arc.remove);
    await W(0.55);
    const top = arc ? arc.point(0.5) : null;
    if (top) BD().burstAt(top, 'hit', { scale: 2 });
    if (!reduced()) BD().shake(0.8, 0.4);
    sfx('clash');
    emblem(top ? { x: top.x, y: top.y + 4, z: top.z } : a, plaque({ title: 'War', sub: 'House ' + esc(nameOf(e.a)) + ' breaks faith with House ' + esc(nameOf(e.b)), color: '#c0392b', crests: crest(e.a), mid: '<span class="gl">' + icon('swords') + '</span>', crests2: crest(e.b) }), { dur: 2.1 });
    if (arc) arc.fade(T(0.35));
    await W(0.9);
  };
  H.gift = async e => {
    if (!anim()) return;
    const a = capOf(e.from), b = capOf(e.to); if (!a || !b) return;
    const mine = e.from === X.viewer() || e.to === X.viewer();
    if (!mine && !camOK() && !seen(a) && !seen(b)) return;
    frameOn([a, b], { pad: 90, min: 300, max: 1150, major: mine }); // the player sees where their gold lands
    await W(0.2);
    const arc = BD().arc(a, b, '#ffcf4a', { dur: T(0.8), width: 0.8 }); if (arc) temp(arc.remove);
    sfx('coin');
    await W(0.8);
    BD().burst(b, 'coins');
    emblem(b, plaque({ title: 'A gift of ' + e.amt + ' denarii', sub: 'From ' + esc(who(e.from)) + ' to ' + esc(who(e.to)), color: '#c9a227', crests: crest(e.from), mid: '<span class="gl">' + icon('coin') + '</span>', crests2: crest(e.to) }), { dur: 2.0, h: 30 });
    if (arc) arc.retract(T(0.5));
    await W(0.4);
  };
  const REL_COL = { christianity: '#fff1c4', imperial: '#d63b2b', zoroastrianism: '#ff9a2e', baal: '#9b1d2e' };
  H.convert = async e => {
    if (!anim()) return;
    const cap = capOf(e.h); if (!cap || (!P.human && !camOK() && !seen(cap))) return;
    if (!P.human) look(cap);
    const c = REL_COL[e.religion] || '#ffe08a', ic = root.IMP_ICONS.REL_ICON[e.religion] || 'temple';
    BD().beam(cap, c, { dur: T(1.4), h: 64, r: 5 });
    BD().burst(cap, 'sparkle', { color: c });
    sfx('bell');
    emblem(cap, plaque({ title: esc((R().RELIGIONS[e.religion] || {}).name || e.religion), sub: 'House ' + esc(nameOf(e.h)) + ' converts', color: c, gl: ic, crests: crest(e.h) }), { dur: 2.2, h: 40 });
    await W(1.0);
  };
  H.sacrifice = async e => {
    if (!anim()) return;
    const where = e.region || capOf(e.h); if (!where) return;
    look(where, { major: e.h === X.viewer() });
    BD().burst(where, 'fire', { scale: 1.1 }); BD().burst(where, 'embers'); BD().beam(where, '#9b1d2e', { dur: T(1.3), h: 60, r: 5 });
    BD().glow(where, 'scorch', 0.6, T(2.4));
    if (!reduced()) BD().screenTint('#5a0d06', 0.18, T(1.2));
    sfx('fire');
    emblem(where, plaque({ title: 'Given to Baal-Hammon', sub: (e.name ? esc(e.name) + ' is sacrificed' : 'A child is sacrificed') + ' · a War Elephant answers', color: '#9b1d2e', gl: 'horns', c2: '#ffb38a', crests: crest(e.h) }), { dur: 2.4, h: 36 });
    await W(0.9);
  };
  const MISSION_T = { assassinate: 'Assassination', killunit: 'A unit is slain', sabotage: 'Sabotage', steal: 'Ships stolen', counterspy: 'Agent slain', turn: 'Agent turned', turncoat: 'Turncoats', bribe: 'Bribery' };
  H.spy = async e => {
    if (!anim()) return;
    const v = X.viewer(); if (!(GM().allSpies || e.h === v || e.victim === v)) return;
    look(e.region, { major: e.h === v || e.victim === v });
    BD().burst(e.region, e.ok ? 'smoke' : 'spy', { scale: 1.2 });
    const target = e.victim ? who(e.victim) : null;
    let sub;
    if (e.ok) sub = e.mission === 'assassinate' && e.tname ? esc(e.tname) + (e.victim ? ' of ' + esc(who(e.victim)) : '') + ' is murdered' : 'A Sicarius of ' + esc(who(e.h)) + ' strikes' + (target ? ' ' + esc(target) : '');
    else sub = 'A Sicarius of ' + esc(who(e.h)) + ' fails' + (e.mission === 'assassinate' && e.tname ? ' to reach ' + esc(e.tname) : target ? ' against ' + esc(target) : '');
    if (e.caught) sub += ' · the Sicarius is caught';
    emblem(e.region, plaque({ title: e.ok ? (MISSION_T[e.mission] || 'The deed is done') : 'Foiled', sub, color: e.ok ? '#5b1d6e' : '#6b6259', gl: e.caught ? 'eye' : 'dagger', crests: crest(e.h), c2: e.ok ? '#e6b8ff' : '#e8e1d4' }), { dur: 2.2, h: 30 });
    sfx(e.ok ? 'stab' : 'fail');
    await W(0.8);
  };

  H.sack = async e => {
    if (!anim()) return;
    const s = S(), v = X.viewer(), mine = e.prev === v || e.by === v;
    if (!P.human && !camOK(mine) && !seen(e.region)) { BD().syncCity(s, e.region); return; }
    look(e.region, { major: mine });
    BD().syncCity(s, e.region); BD().cityShake(e.region);
    BD().burst(e.region, 'sack'); BD().burst(e.region, 'embers');
    BD().glow(e.region, 'scorch', 1, T(2.2));
    if (!reduced()) BD().shake(0.5, 0.4);
    if (e.prev === v) BD().screenTint('#7a1a08', 0.22, T(1.3));
    sfx('fire');
    const by = e.by ? (isHouse(e.by) ? 'House ' : 'the ') + esc(nameOf(e.by)) : '';
    emblem(e.region, plaque({ title: 'Sacked', sub: (by ? 'by ' + by : '') + (e.before != null ? (by ? ' · ' : '') + 'output ' + e.before + ' → ' + e.after : ''), color: '#d0452f', gl: 'fire', c2: '#ffb48a' }), { dur: 2.3, h: 30 });
    if (e.loot) emblem(e.region, chip('coin', '+' + e.loot, colorOf(e.by), 'sm'), { dur: 1.7, h: 58 });
    await W(mine ? 1.3 : 0.9);
  };
  H.revolt = async e => {
    if (!anim()) return;
    const s = S(), st = s.regions[e.region], owner = st && st.owner, mine = owner === X.viewer();
    if (!camOK(mine) && !seen(e.region)) return;
    look(e.region, { major: mine });
    BD().glow(e.region, 'revolt', 1, T(2.2)); BD().burst(e.region, 'revolt');
    rise(e.region, 'rebel', 'rebels', 3, { r: 8, hold: 0.9 });
    sfx('horn');
    emblem(e.region, plaque({ title: 'Revolt!', sub: esc(R().reg(e.region).name) + ' rises against House ' + esc(nameOf(owner)), color: '#c0392b', gl: 'pitchfork', c2: '#ffb0a0' }), { dur: 2.3, h: 30 });
    await W(mine ? 1.4 : 1.0);
  };
  H.invasion = async (e, list, i) => {
    if (!anim()) return;
    const f = e.faction, F = FAC()[f] || {};
    const j = nextFx(list, i, x => x.type === 'battleStart' && x.region === e.region && x.att === f, x => x.type === 'invasion' || x.type === 'turn');
    const B = j >= 0 ? findBattle(list[j].battle) : null;
    const ap = approachOf(f, e.region), from = ap ? BD().mapW(ap[0], ap[1]) : null;
    if (from) frameOn([from, e.region], { pad: 60, min: 260, max: 720, major: true }); else focusOn(e.region, { dist: 520, major: true });
    await W(0.45);
    sfx('horn');
    if (f === 'huns') { if (from) BD().burstAt(from, 'storm', { scale: 1.2 }); if (!reduced()) BD().screenTint('#5a0d06', 0.24, T(1.8)); }
    BD().glow(e.region, 'threat', 1, T(2.6));
    emblem(from || e.region, plaque({ title: f === 'huns' ? 'The Huns strike' : 'Invasion!', sub: f === 'huns' ? (e.n === 1 ? 'A lone rider falls' : e.n + ' riders fall') + ' upon Noricum' : (e.n === 1 ? 'A ' + esc(ADJ[f] || nameOf(f)) + ' warband crosses' : e.n + ' ' + esc(ADJ[f] || nameOf(f)) + ' warbands cross') + ' into ' + esc(R().reg(e.region).name), color: '#c0392b', gl: FIC[f] || 'axe', big: f === 'huns', crests: crest(f) }), { dur: 2.6, h: 26 });
    if (!from) { await W(0.8); return; }
    const mode = B ? battleMode(B) : 'none';
    if (B && mode !== 'none') {
      const bs = prepareBattle(B, mode);
      const objs = bs.figs.filter(x => x.side === 'a').map(x => { x.marched = true; x.obj.visible = true; return x.obj; });
      if (f === 'huns') BD().campShow(null, false);
      const m = BD().march({ pts: [from, W3(bs.aC)], objs, keep: true, fsc: FSC, speed: P.sp, dur: 1.7 });
      await m.done;
      bs.marched = true;
      return;
    }
    const n = Math.min(8, e.n || 5), cls = f === 'huns' ? 'hun' : f === 'persians' ? 'cav' : 'barb';
    if (f === 'huns') BD().campShow(null, false);
    const m = BD().march({ pts: [from, e.region], figs: Array.from({ length: n }, (_, k) => ({ cls: k === 0 && f === 'huns' ? 'king' : cls, color: colorOf(f), look: 'foreign' })), speed: P.sp, dur: 1.7 });
    temp(() => m.figs.forEach(g => BD().dropFig(g)));
    await m.done;
  };
  H.invasionResult = async e => {
    if (!anim()) return;
    if (e.left) { emblem(e.region, chip(FIC[e.faction] || 'axe', e.left + (e.left === 1 ? ' rides on' : ' ride on'), '#c0392b'), { dur: 2.0, h: 36 }); await W(0.5); }
  };
  H.horde = async e => {
    if (!anim()) return;
    const cp = BD().campPos(); if (!cp) return;
    const cw = BD().mapW(cp[0], cp[1]);
    frameOn([cw, 'noricum'], { pad: 70, min: 260, max: 700, major: true });
    await W(0.45);
    sfx('horn'); sfx('rumble');
    BD().burstAt(cw, 'storm', { scale: 1.4 });
    await BD().campShow(e.n, true);
    emblem(cw, plaque({ title: 'The Huns gather', sub: e.n + ' warriors · ' + e.groups + ' Steppe King' + (e.groups > 1 ? 's' : '') + ' · they strike Noricum at the end of round ' + e.round, color: '#c0392b', gl: 'horse', big: true, c2: '#ffc6a8' }), { dur: 2.9, h: 34 });
    BD().glow('noricum', 'threat', 1, T(2.6));
    await W(1.5);
  };
  H.withdraw = async e => {
    if (!anim()) return;
    if (!camOK() && !seen(e.region)) return;
    const ap = approachOf(e.faction, e.region);
    for (const p of BD().piecesAt(e.region)) if (p.owner === e.faction) hidePiece(p.key);
    emblem(e.region, chip('coin', 'They ride home', '#6e5a3a'), { dur: 1.7, h: 30 });
    if (ap) {
      const cls = e.faction === 'huns' ? 'hun' : 'barb';
      const m = BD().march({ pts: [e.region, BD().mapW(ap[0], ap[1])], figs: [0, 1, 2].map(() => ({ cls, color: colorOf(e.faction), look: 'foreign' })), speed: P.sp, dur: 1.3 });
      temp(() => m.figs.forEach(g => BD().dropFig(g)));
    }
    await W(0.6);
  };
  H.respawn = async e => {
    if (!anim()) return;
    const s = S(), list = (e.lost || []).concat(e.back || []);
    const show = list.filter(r => seen(r)).slice(0, 8);
    for (const rid of list) BD().sweepNow(s, rid, null, T(1.0));
    for (const rid of show) { rise(rid, 'rebel', 'rebels', 1, { hold: 0.5 }); emblem(rid, chip('pitchfork', null, colorOf('rebels'), 'sm'), { dur: 1.4, h: 22 }); }
    if (show.length) await W(0.7);
  };
  H.eliminated = async e => {
    if (!anim()) return;
    const s = S(), h = s.houses[e.h]; if (!h) return;
    const cap = h.capital;
    focusOn(cap, { dist: 560, major: true });
    await W(0.45);
    sfx('fail');
    BD().burst(cap, 'ash', { scale: 1.5 }); BD().burst(cap, 'smoke', { scale: 1.4 });
    if (!reduced()) BD().screenSat(0.25, T(0.8)).then(() => BD().screenSat(1.07, T(1.4)));
    emblem(cap, plaque({ title: 'House ' + esc(h.name) + ' falls', sub: h.out === 'line' ? 'Its bloodline is extinct' : 'It holds no land', color: '#6e6258', crests: crest(e.h, 'lg fallen'), big: true }), { dur: 3.0, h: 30 });
    await W(2.0);
  };
  H.victory = async e => {
    if (!anim()) return;
    const s = S(), h = s.houses[e.h]; if (!h) return;
    const cap = capOf(e.h) || h.capital;
    if (BD().userCamAge() > 2) BD().home();
    await W(0.6);
    sfx('fanfare');
    const bloc = Object.keys(s.regions).filter(r => { const o = s.regions[r].owner; return o && (o === e.h || (s.houses[o] && s.houses[o].liege === e.h)) && s.regions[r].city; }).slice(0, 16);
    bloc.forEach((r, k) => BD().wait(T(k * 0.07)).then(() => BD().beam(r, '#ffd25a', { dur: T(2.4), h: 90, r: 5 })));
    for (let w = 0; w < 4; w++) BD().wait(T(0.4 + w * 0.55)).then(() => BD().burst(cap, 'fireworks', { colors: [h.color, '#ffd25a', '#ffffff'] }));
    emblem(cap, plaque({ title: 'Imperator', sub: 'House ' + esc(h.name) + ' rules the Empire', color: '#e0bd65', gl: 'laurel', crests: crest(e.h, 'lg'), big: true }), { dur: 4.2, h: 44 });
    await W(3.0);
  };
  H.proposal = async e => {
    const s = S(), v = X.viewer(), p = e.p;
    if (p.to === v && s.houses[v] && s.houses[v].ctrl === 'human' && X.toast) X.toast({ icon: 'scroll', title: 'An envoy arrives', text: R().describeProposal(s, p), color: '#2f5fc4', action: 'Answer', onClick: () => X.openDiplomacy && X.openDiplomacy() });
    if (anim() && (p.to === v || p.from === v)) { const a = capOf(p.from), b = capOf(p.to); if (a && b) { const arc = BD().arc(a, b, '#9cc4ff', { dur: T(0.7), width: 0.6, sparkle: true }); if (arc) { temp(arc.remove); arc.done.then(() => arc.retract(T(0.5))); } } }
  };
  H.reply = async e => {
    const s = S(), v = X.viewer();
    if (e.p.from === v && X.toast) X.toast({ icon: e.accept ? 'check' : 'close', title: 'House ' + s.houses[e.p.to].name + (e.accept ? ' accepts' : ' declines'), text: R().describeProposal(s, e.p) + (e.reason ? ' · ' + e.reason + '.' : ''), color: e.accept ? '#2b7a4b' : '#a5262c' });
  };

  // ------------------------------------------------------------------ playing a batch of events
  function defeatToast(e) {
    const v = X.viewer(), B = findBattle(e.battle);
    if (B && v && e.att !== v && B.defOwners && B.defOwners.includes(v) && X.toast) {
      const won = e.result === 'att';
      X.toast({ icon: 'swords', title: (won ? 'Defeat at ' : 'Repulsed at ') + R().reg(e.region).name, text: X.hname(e.att) + (won ? ' broke your army.' : ' was thrown back.'), color: won ? '#a5262c' : '#2b7a4b', action: 'Report', onClick: () => X.openBattleReport(e.battle) });
    }
  }
  function offstage(e) { // nothing is animated: keep the toasts and any standing battle in step
    if (e.type === 'proposal' || e.type === 'reply') H[e.type](e);
    else if (e.type === 'battleRound') {
      const bs = scenes[e.battle]; if (!bs) return;
      const B = findBattle(e.battle) || bs.B; bs.B = B;
      while (bs.shown < (e.n || 0) && B.rounds && bs.shown < B.rounds.length) applyDeaths(bs, B.rounds[bs.shown++]);
      hudShow(bs, bs.shown);
    } else if (e.type === 'battleEnd') {
      const bs = scenes[e.battle]; if (bs) { hudHide(bs); disposeBattle(bs); }
      defeatToast(e);
    }
  }
  SC.play = async function (fx, opts) {
    opts = opts || {};
    const st = GM().settings;
    P = { sp: opts.human ? Math.max(1, st.speed || 0) : (st.speed || 0), human: !!opts.human, follow: !opts.human && !!st.follow, quietTurn: !!opts.quietTurn };
    try {
      for (let i = 0; i < fx.length; i++) {
        const e = fx[i];
        if (e.type === 'appr') continue;
        if (!anim()) { offstage(e); continue; }
        const h = H[e.type];
        if (h) { try { await h(e, fx, i); } catch (err) { console.error(err); } }
        if (e.type === 'battleEnd') defeatToast(e);
      }
    } finally { cleanupBatch(); }
  };
  // ------------------------------------------------------------------ the player's own battle stands on the board while its panel is open
  SC.ensureLive = function () {
    const s = S(), B = s && s.battle; if (!B) return;
    if (live && live.id === B.id && !live.gone) return;
    const bs = scenes[B.id] || prepareBattle(B, 'live'); if (!bs) return;
    live = bs; bs.mode = 'live';
    bs.dead = deadUpTo(B, (B.rounds || []).length); bs.shown = (B.rounds || []).length;
    for (const f of bs.figs) {
      f.obj.visible = true; f.obj.scale.setScalar(1); f.obj.position.set(f.base.x, f.base.y, f.base.z); f.obj.rotation.y = f.face; f.placed = true; f.busy = false;
      if (f.ids.every(id => bs.dead.has(id))) { f.alive = false; f.obj.visible = false; }
    }
    supp[bs.rid] = true; BD().suppress(bs.rid, [bs.att, 'watch'].concat(bs.defOwners));
    hudShow(bs, bs.shown);
    if (BD().userCamAge() > 1.5) { if (bs.pitch0 == null) bs.pitch0 = BD().camState().pitch; BD().frame([W3(bs.aC), W3(bs.dC)], { min: 125, max: 240, pad: 34, screenY: 0.36, rate: 4, pitch: BATTLE_PITCH, lift: true }); }
  };
  SC.endLive = function () {
    if (!live) return;
    const B = findBattle(live.id);
    if (B && B.status !== 'done' && S().battle && S().battle.id === live.id) return; // still being fought
    const bs = live;
    hudHide(bs); BD().suppress(bs.rid, null); delete supp[bs.rid];
    if (bs.pitch0 != null && BD().userCamAge() > 1.5) { const p = bs.pitch0; bs.pitch0 = null; BD().camSet({ pitch: p }, 2.5); BD().focus(bs.rid, { dist: 380, rate: 2.5 }); } // step back to see the territory
    disposeBattle(bs);
  };
  SC.liveId = () => (live && !live.gone ? live.id : null);
  SC.reset = function () { // a new or loaded game: clear every scene
    for (const id in scenes) disposeBattle(scenes[id]);
    live = null; hudHide();
    for (const rid in supp) { BD().suppress(rid, null); delete supp[rid]; }
    for (const f of temps) { try { f(); } catch (e) { /* ignore */ } } temps.clear();
    for (const k of hidden) BD().hidePiece(k, false); hidden.clear();
  };
  SC.init = function (ctx) { X = ctx; injectCss(); };
  SC._H = H;
  root.IMP_SCENES = SC;
})(typeof window !== 'undefined' ? window : globalThis);
