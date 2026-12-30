/* Imperium — interface: HUD, selection, panels, modals, chronicle, toasts, setup, sounds, effect playback. */
(function (root) {
  'use strict';
  const R = root.IMP_RULES, AI = root.IMP_AI, BD = root.IMP_BOARD, IC = root.IMP_ICONS;
  const icon = IC.icon;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const U = {};
  let GM = null;
  const S = () => GM.S;
  const UN = R.UNITS;
  let sel = null;           // { rid, ids: [unitIds] }
  let reach = null;
  let modal = null;          // { kind, render }
  let chronFilter = 'all', chronLast = 0, chronRound = -1, chronViewer = undefined, chronStick = true;
  let lastCard = 0;

  // ------------------------------------------------------------------ small helpers
  function hydrate(el) { (el || document).querySelectorAll('[data-i]').forEach(e => { if (!e.dataset.done) { e.insertAdjacentHTML('afterbegin', icon(e.dataset.i)); e.dataset.done = '1'; } }); }
  const glyph = t => icon(IC.UNIT_ICON[t] || 'helmet');
  const hcol = o => o === 'watch' ? '#5b1d6e' : BD.ownerColor(S(), o);
  function hname(o, bare) {
    const h = S().houses[o];
    if (h) return (bare ? '' : 'House ') + h.name;
    if (o === 'watch') return 'Imperial Watch';
    return R.FACTIONS[o] ? R.FACTIONS[o].name : '—';
  }
  function crest(o, cls) {
    const h = S().houses[o];
    const inner = h ? h.name[0] : icon(o === 'rebels' ? 'pitchfork' : o === 'watch' ? 'tower' : o === 'huns' ? 'horse' : 'axe');
    return '<span class="crest ' + (cls || 'sm') + '" style="background:' + hcol(o) + '">' + inner + '</span>';
  }
  const active = () => GM.S ? R.active(GM.S) : null;
  const viewer = () => GM.viewer;
  const canAct = () => GM.canAct();
  const me = () => S().houses[active()];
  const typeName = t => R.TYPE_INFO[t].name;
  const TYPE_ICON = { legendary: 'star', revered: 'laurel', competent: 'check', lazy: 'hourglass', stupid: 'minus', insane: 'bolt' };
  function medal(t, sm) { return '<span class="medal type-' + t + '"' + (sm ? ' style="width:38px;height:38px"' : '') + '>' + icon(TYPE_ICON[t]) + '</span>'; }
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v);
  async function act(cmd) {
    const r = await GM.act(cmd);
    if (r && !r.ok && r.err) toast({ icon: 'close', title: 'Not possible', text: r.err, color: '#a5262c' });
    return r || { ok: false };
  }
  U.act = act;

  // ------------------------------------------------------------------ extra styles
  const css = document.createElement('style');
  css.textContent = `
  .banner{position:fixed;left:50%;top:34%;transform:translate(-50%,-50%);z-index:12;text-align:center;pointer-events:none;animation:bn var(--d,1.6s) ease-in-out forwards}
  .banner h1{font:900 clamp(30px,5.4vw,58px)/1 var(--serif);color:#f7e3ad;letter-spacing:.08em;text-shadow:0 3px 0 #4a3008,0 0 30px rgba(0,0,0,.7)}
  .banner p{font:600 clamp(15px,2vw,20px) var(--serif);color:#f2e6c8;letter-spacing:.2em;margin:8px 0 0;text-shadow:0 2px 8px rgba(0,0,0,.8)}
  .banner .bar{height:3px;width:min(520px,70vw);margin:12px auto 0;background:linear-gradient(90deg,transparent,var(--bc,#e0bd65),transparent)}
  @keyframes bn{0%{opacity:0;transform:translate(-50%,-40%) scale(.96)}15%{opacity:1;transform:translate(-50%,-50%)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-58%)}}
  .afloat{position:fixed;z-index:13;font:900 18px var(--sans);pointer-events:none;animation:af 1.8s ease-out forwards;text-shadow:0 1px 2px rgba(0,0,0,.4)}
  @keyframes af{0%{opacity:0;transform:translateY(6px)}15%{opacity:1}100%{opacity:0;transform:translateY(-26px)}}
  .ri{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-width:52px;height:48px;padding:0 6px;border-radius:10px;background:var(--marble2);position:relative;transition:.15s;color:var(--ink)}
  .ri:hover{background:#fff;color:var(--tyr)}
  .ri svg{width:20px;height:20px}
  .ri small{font:800 10px/1 var(--sans);letter-spacing:.04em;color:var(--muted);text-transform:uppercase}
  .ri .ct{position:absolute;top:-6px;right:-5px;min-width:20px;height:20px;border-radius:10px;background:var(--green);color:#fff;font:800 12px/20px var(--sans);padding:0 5px;box-shadow:0 0 0 2px #fff}
  .ri.alert .ct{background:var(--red)}
  .ri.zero{opacity:.4}
  .wait{display:flex;align-items:center;gap:10px;padding:0 14px;height:48px;font-weight:700}
  .spin{width:18px;height:18px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--tyr);animation:sp 0.9s linear infinite}
  @keyframes sp{to{transform:rotate(360deg)}}
  .hb{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;align-items:center}
  .bars{display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:700;color:var(--muted)}
  .bars .b{display:flex;align-items:center;gap:6px}
  .bars .b i{display:block;height:6px;border-radius:3px;background:var(--c)}
  .bars .b span{width:26px}
  .uc{display:flex;flex-direction:column;gap:8px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px}
  .uc .top{display:flex;gap:8px;align-items:center}
  .uc .gl{width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--tyr);color:#fff;flex:none}
  .uc .gl svg{width:24px;height:24px}
  .stepper{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:9px;overflow:hidden;background:#fff}
  .stepper button{width:32px;height:34px;display:grid;place-items:center}
  .stepper button:hover{background:var(--marble2)}
  .stepper b{min-width:28px;text-align:center}
  .tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
  .tabs button{height:36px;padding:0 12px;border-radius:9px;background:var(--marble2);font-weight:700;display:inline-flex;gap:6px;align-items:center}
  .tabs button.on{background:var(--tyr);color:#fff}
  .hcard{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;border-top:4px solid var(--hc)}
  .hcard.out{opacity:.5}
  .acts{display:flex;flex-wrap:wrap;gap:5px}
  .acts .btn{height:32px;font-size:13px;padding:0 9px}
  .form{display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:var(--marble);border-radius:10px;padding:8px}
  .prop{display:flex;gap:10px;align-items:center;padding:10px;border-radius:10px;background:#fff;border:1px solid var(--line)}
  .prop p{margin:0;flex:1;font-size:14px}
  .oddsbar{height:10px;border-radius:5px;background:#f3d3cf;overflow:hidden}
  .oddsbar i{display:block;height:100%;background:var(--green)}
  .lin{display:flex;gap:6px;flex-wrap:wrap}
  .lin span{font-size:12px;padding:2px 8px;border-radius:9px;background:var(--marble2)}
  .ctx{font-size:13px;color:var(--muted)}
  .mission{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:10px;background:var(--marble)}
  .bigstat{font:900 30px var(--serif);color:var(--tyr)}
  .tbl{border-collapse:collapse;width:100%;font-size:14px}
  .tbl td,.tbl th{padding:5px 6px;border-bottom:1px solid var(--line);text-align:left}
  .tbl th{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
  .tipline{display:flex;gap:6px;align-items:center}
  .tipline svg{width:14px;height:14px}
  .seat{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:var(--marble)}
  `;
  document.head.appendChild(css);

  // ------------------------------------------------------------------ sounds (WebAudio synthesis)
  const SFX = (function () {
    let ctx = null;
    const C = () => { if (!ctx) { try { ctx = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { ctx = null; } } if (ctx && ctx.state === 'suspended') ctx.resume(); return ctx; };
    function tone(f, t0, dur, type, vol, f2) {
      const c = C(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain(); o.type = type || 'sine';
      o.frequency.setValueAtTime(f, c.currentTime + t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, c.currentTime + t0 + dur);
      g.gain.setValueAtTime(0.0001, c.currentTime + t0); g.gain.exponentialRampToValueAtTime(vol || 0.15, c.currentTime + t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
      o.connect(g); g.connect(c.destination); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + dur + 0.05);
    }
    function noise(t0, dur, freq, vol, q) {
      const c = C(); if (!c) return;
      const n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
      const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1.2;
      const g = c.createGain(); g.gain.value = vol || 0.3; s.connect(f); f.connect(g); g.connect(c.destination); s.start(c.currentTime + t0);
    }
    const P = {
      clash: () => { noise(0, 0.18, 2400, 0.35, 0.8); tone(1900, 0, 0.25, 'triangle', 0.06, 1500); noise(0.09, 0.15, 3200, 0.22); },
      drum: () => { tone(110, 0, 0.35, 'sine', 0.35, 50); noise(0, 0.08, 400, 0.15); },
      coin: () => { tone(1320, 0, 0.12, 'triangle', 0.09); tone(1760, 0.07, 0.22, 'triangle', 0.08); },
      horn: () => { tone(147, 0, 0.9, 'sawtooth', 0.08, 140); tone(220, 0.05, 0.85, 'sawtooth', 0.05, 214); },
      bell: () => { tone(880, 0, 0.9, 'sine', 0.12); tone(1320, 0, 0.6, 'sine', 0.05); },
      fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.5, 'triangle', 0.1)); },
      fail: () => { tone(330, 0, 0.35, 'triangle', 0.1, 200); tone(247, 0.18, 0.5, 'triangle', 0.08, 150); },
      fire: () => { noise(0, 0.7, 700, 0.25, 0.6); },
      click: () => { tone(700, 0, 0.05, 'square', 0.03); },
      chime: () => { [1046, 1318, 1568].forEach((f, i) => tone(f, i * 0.09, 0.7, 'sine', 0.07)); },
      toll: () => { tone(196, 0, 1.6, 'sine', 0.16, 190); tone(392, 0, 1.0, 'sine', 0.05); },
      stab: () => { noise(0, 0.12, 3800, 0.25, 2); tone(520, 0.02, 0.3, 'triangle', 0.06, 180); },
      rumble: () => { noise(0, 1.3, 120, 0.5, 0.7); tone(55, 0, 1.2, 'sine', 0.25, 40); },
      muster: () => { tone(392, 0, 0.16, 'triangle', 0.08); tone(523, 0.12, 0.28, 'triangle', 0.08); }
    };
    return { play: k => { if (GM && GM.settings.sound && P[k]) try { P[k](); } catch (e) { /* audio unavailable */ } }, unlock: () => C() };
  })();
  U.sfx = SFX.play;

  // ------------------------------------------------------------------ toasts, banners, tooltips
  function toast(t) {
    const box = $('toasts');
    const d = document.createElement('div'); d.className = 'toast';
    d.innerHTML = '<span class="ti" style="background:' + (t.color || '#64173f') + '">' + icon(t.icon || 'scroll') + '</span><div><b>' + esc(t.title || '') + '</b>' + (t.text ? '<div style="font-size:14px;opacity:.9">' + esc(t.text) + '</div>' : '') + '</div>' + (t.action ? '<button class="btn" style="margin-left:auto;height:32px">' + esc(t.action) + '</button>' : '');
    if (t.onClick) { d.style.cursor = 'pointer'; d.onclick = () => { t.onClick(); d.remove(); }; }
    box.appendChild(d);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 420); }, t.ms || 5200);
  }
  U.toast = toast;
  function banner(title, sub, color, dur) {
    const d = document.createElement('div'); d.className = 'banner';
    d.style.setProperty('--d', (dur || 1.6) + 's'); if (color) d.style.setProperty('--bc', color);
    d.innerHTML = '<h1>' + esc(title) + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '<div class="bar"></div>';
    document.body.appendChild(d);
    return new Promise(res => setTimeout(() => { d.remove(); res(); }, (dur || 1.6) * 1000));
  }
  U.banner = banner;
  function apprFloat(v, why) {
    const r = $('stAppr').getBoundingClientRect();
    const d = document.createElement('div'); d.className = 'afloat';
    d.style.left = (r.left + r.width / 2 - 20 + (Math.random() * 30 - 15)) + 'px'; d.style.top = (r.bottom + 4) + 'px';
    d.style.color = v >= 0 ? '#2b7a4b' : '#a5262c'; d.textContent = sign(v) + ' ' + why;
    document.body.appendChild(d); setTimeout(() => d.remove(), 1900);
  }
  const tipEl = () => $('tip');
  function showTip(html, x, y) {
    const t = tipEl(); t.innerHTML = html; t.classList.remove('hidden');
    const w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.min(root.innerWidth - w - 8, x + 16) + 'px'; t.style.top = Math.min(root.innerHeight - h - 8, y + 14) + 'px';
  }
  const hideTip = () => tipEl().classList.add('hidden');

  // ------------------------------------------------------------------ init
  U.init = function (game) {
    GM = game;
    hydrate();
    BD.onPick = onPick; BD.onHover = onHover; BD.onBadge = onBadge;
    if (root.IMP_SCENES) root.IMP_SCENES.init({ viewer, sfx: SFX.play, toast, hname, hcol, openBattleReport: id => openBattleReport(id), openDiplomacy: () => openDiplomacy(), unitIcon: t => IC.UNIT_ICON[t] || 'helmet', isLocal: hid => GM.localHuman(hid), status: t => { const rb = $('ribbon'); if (!rb) return; if (t) rb.innerHTML = '<div class="wait">' + icon('hourglass') + '<span class="spin"></span>' + esc(t) + '</div>'; else ribbon(); } });
    BD.setQuality(GM.settings.quality || 'auto');
    softwareNotice();
    $('modalX').onclick = closeModal;
    $('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal' && modal && !modal.sticky) closeModal(); });
    $('bDyn').onclick = () => openDynasty();
    $('bDip').onclick = () => openDiplomacy();
    $('bWatch').onclick = () => openWatch();
    $('bChron').onclick = () => $('chron').classList.toggle('collapsed');
    $('bMenu').onclick = () => openMenu();
    document.querySelectorAll('#chronTabs button').forEach(b => b.onclick = () => { chronFilter = b.dataset.f; document.querySelectorAll('#chronTabs button').forEach(x => x.classList.toggle('on', x === b)); chronicle(true); });
    { // follow new entries unless the reader has scrolled back
      const cl = $('chronList'), nearEnd = () => cl.scrollTop + cl.clientHeight >= cl.scrollHeight - 40;
      cl.addEventListener('wheel', e => { if (e.deltaY < 0) chronStick = false; }, { passive: true });
      cl.addEventListener('touchstart', () => { chronStick = false; }, { passive: true });
      cl.addEventListener('pointerdown', e => { if (e.offsetX > cl.clientWidth) chronStick = false; });
      cl.addEventListener('keydown', () => { chronStick = false; });
      cl.addEventListener('scroll', () => { if (nearEnd()) chronStick = true; }, { passive: true });
    }
    $('chronList').addEventListener('click', e => {
      const it = e.target.closest('.ce'); if (!it) return;
      const ent = S().log.find(x => x.n === +it.dataset.n); if (!ent) return;
      if (ent.battle) openBattleReport(ent.battle);
      else if (ent.region) BD.focus(ent.region);
    });
    // stat tooltips
    for (const [id, fn] of [['stDen', tipDen], ['stAppr', tipAppr], ['stTax', tipTax], ['stRel', tipRel]]) {
      $(id).addEventListener('pointerenter', e => { if (GM.S) showTip(fn(), e.clientX, e.clientY + 30); });
      $(id).addEventListener('pointerleave', hideTip);
    }
    document.querySelectorAll('#nav [data-tip]').forEach(b => { b.addEventListener('pointerenter', e => showTip('<b>' + esc(b.dataset.tip) + '</b>', e.clientX - 120, e.clientY + 20)); b.addEventListener('pointerleave', hideTip); });
    root.addEventListener('keydown', e => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') { if (pend) hidePop(); else if (modal && !modal.sticky) closeModal(); else setSel(null); }
      else if (e.key === 'Enter' && pend && !modal) { e.preventDefault(); U.confirmMove(); }
      else if (e.key.toLowerCase() === 'c' && !modal) $('chron').classList.toggle('collapsed');
      else if (e.key.toLowerCase() === 'n' && !modal && canAct()) cycleReady();
    });
    document.addEventListener('pointerdown', () => SFX.unlock(), { once: true });
    if (root.innerWidth < 900) $('chron').classList.add('collapsed');
    // the board centres its camera moves on the part of the screen the chronicle leaves free
    const insets = () => { const c = $('chron'); BD.setInsetRight(!GM.tutorial && root.innerWidth >= 1000 && c && !c.classList.contains('collapsed') && !$('hud').classList.contains('hidden') ? c.offsetWidth + 20 : 0); };
    new MutationObserver(insets).observe($('chron'), { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(insets).observe($('hud'), { attributes: true, attributeFilter: ['class'] });
    root.addEventListener('resize', insets);
    U.updateInsets = insets; insets();
    { // keep side panels clear of the (wrapping) top bar
      const top = $('top'), setTop = () => document.documentElement.style.setProperty('--topH', (top.offsetHeight || 56) + 'px');
      if (root.ResizeObserver) { const topObs = new ResizeObserver(setTop); topObs.observe(top); }
      root.addEventListener('resize', setTop); setTop();
    }
  };

  // ------------------------------------------------------------------ top bar
  function topBar() {
    const s = S(), hid = viewer() || active(), h = s.houses[hid];
    if (!h) return;
    const cr = $('crest'); cr.style.background = h.color; cr.textContent = h.name[0];
    $('houseName').textContent = 'House ' + h.name + (h.playerName ? ' · ' + h.playerName : '');
    const act0 = active();
    $('roundTxt').innerHTML = 'Round ' + s.round + (act0 && act0 !== hid ? ' · <b style="color:' + s.houses[act0].color + ';font:inherit;display:inline">' + esc(s.houses[act0].name) + '</b> to move' : (h.alive ? (GM.localHuman(hid) ? ' · your turn' : ' · CPU ' + h.ctrl + ' moving') : ''));
    if (!h.alive) $('roundTxt').innerHTML = 'Round ' + s.round + ' · your house has fallen';
    $('den').textContent = h.denarii;
    const pr = R.settle(s, hid, true);
    const dd = $('denDelta'); dd.textContent = (pr.net >= 0 ? '+' : '−') + Math.abs(pr.net) + ' next turn'; dd.style.color = pr.after < 0 ? '#a5262c' : pr.net >= 0 ? '#2b7a4b' : '#a5262c';
    $('appr').textContent = h.approval;
    const st = R.standing(h.approval);
    $('standing').textContent = st.name;
    const bar = $('apprBar').firstChild; const k = Math.max(0, Math.min(100, (h.approval + 50) / 1.5));
    bar.style.width = k + '%'; bar.style.background = h.approval >= 50 ? (h.approval > 70 ? '#c79a1d' : '#2b7a4b') : h.approval > 20 ? '#cc6b1f' : '#a5262c';
    const tp = $('taxPips'); const levels = R.TAX_ORDER; const cur = h.forcedToken ? 'token' : h.tax;
    const mine = canAct() && hid === act0;
    tp.innerHTML = levels.map(l => '<button data-l="' + l + '" class="' + (l === cur ? 'on' : '') + '"' + (!mine || h.forcedToken ? ' disabled' : '') + ' aria-label="' + R.TAXES[l].name + ' taxes">' + R.TAXES[l].name[0] + '</button>').join('');
    tp.querySelectorAll('button').forEach(b => b.onclick = async () => { await act({ type: 'setTax', house: hid, level: b.dataset.l }); SFX.play('coin'); });
    const rel = h.religion; $('relIc').innerHTML = icon(IC.REL_ICON[rel] || 'sun');
    $('relName').textContent = R.RELIGIONS[rel] ? R.RELIGIONS[rel].name : '—';
    const c = s.chars[h.caesar];
    $('caesarTxt').textContent = c ? c.name + ' · ' + typeName(c.type) : '';
    // nav badges
    const pend = R.pendingFor(s, hid).length;
    setBadge('bDip', pend, true);
    const unmarried = c && c.alive && !c.spouse, dz = lineDanger(hid);
    setBadge('bDyn', unmarried || dz ? '!' : 0, true);
    $('bDyn').classList.toggle('warn', !!((unmarried || dz) && mine));
    $('bDyn').classList.toggle('danger', !!(dz && dz.level > 1 && mine));
    $('bDyn').dataset.tip = dz ? dz.title + (dz.risk ? ' · ' + dz.risk + '% death risk next turn' : '') : 'Dynasty';
    const hordeSoon = s.horde.length && s.horde.some(x => x.arrive === s.round);
    setBadge('bWatch', hordeSoon ? '!' : 0, true);
    $('bWatch').classList.toggle('warn', !!hordeSoon);
  }
  function setBadge(id, v) {
    const b = $(id); let e = b.querySelector('.badge');
    if (!v) { if (e) e.remove(); return; }
    if (!e) { e = document.createElement('span'); e.className = 'badge'; b.appendChild(e); }
    e.textContent = v;
  }
  function tipDen() {
    const s = S(), hid = viewer() || active(), pr = R.settle(s, hid, true), m = pr.maint;
    const L = ['<b>Treasury</b>', 'Taxes: ' + pr.base + ' from ' + pr.lines.length + ' cities (' + R.TAXES[pr.level].name + ')' + (pr.pct ? ', ' + (pr.pct > 0 ? '+' : '') + pr.pct + '%' : '') + ' = <b>+' + pr.gross + '</b>'];
    if (pr.toLiege) L.push('Tribute to emperor: −' + pr.toLiege);
    if (pr.stimulus) L.push('Stimulus from emperor: +' + pr.stimulus);
    L.push('Units ' + m.units + ' / ' + m.cap + ' free' + (m.over ? ' → upkeep −' + pr.upkeep + (pr.emperorPays ? ' (emperor pays ' + pr.emperorPays + ')' : '') : ''));
    L.push('Next turn: <b>' + (pr.net >= 0 ? '+' : '−') + Math.abs(pr.net) + '</b> → ' + pr.after + (pr.after < 0 ? ' <b style="color:#ff8a80">units will desert</b>' : ''));
    return L.join('<br>');
  }
  function tipAppr() {
    const s = S(), h = s.houses[viewer() || active()], st = R.standing(h.approval);
    return '<b>Approval ' + h.approval + ' · ' + st.name + '</b><br>Free upkeep +' + st.free + (st.revolt ? '<br>Revolt risk each turn: ' + st.revolt + '% (' + st.rebels[0] + ' levies, ' + st.rebels[1] + ' archers)' : '<br>No revolt risk') + '<br>Taxes this turn: ' + sign(R.settle(s, h.id, true).appr);
  }
  function tipTax() { return '<b>Taxes</b><br>' + R.TAX_ORDER.map(l => R.TAXES[l].name + ': ' + sign(R.TAXES[l].d) + ' per city, approval ' + sign(R.TAXES[l].appr)).join('<br>'); }
  function tipRel() { const h = S().houses[viewer() || active()]; const r = R.RELIGIONS[h.religion]; const c = S().chars[h.caesar]; return '<b>' + (r ? r.name : '') + '</b><br>' + (r ? esc(r.text) : '') + (c ? '<br><br><b>' + esc(c.name) + '</b>, ' + typeName(c.type) + ' Caesar, reign turn ' + c.reign : ''); }

  // ------------------------------------------------------------------ ribbon: what can I do now?
  function readyStacks() {
    const s = S(), hid = active(); const out = {};
    for (const k in s.units) { const u = s.units[k]; if (u.owner !== hid || u.watch || u.garrison || u.ship || u.mv <= 0 || u.type === 'SIC') continue; out[u.loc] = true; }
    return Object.keys(out);
  }
  function foundable() { const s = S(), hid = active(); if (s.houses[hid].denarii < R.buildCost) return []; return R.ownedRegions(s, hid).filter(r => !s.regions[r].city && r !== 'noricum' && !R.occupied(s, r, hid)); }
  function investable() { const s = S(), hid = active(); if (s.houses[hid].denarii < R.investCost) return []; return R.citiesOf(s, hid).filter(r => !s.regions[r].city.revolt && s.regions[r].city.size < s.regions[r].city.max); }
  function deploySpots() { const s = S(), hid = active(); return R.citiesOf(s, hid).filter(r => R.deployable(s, r, hid)); }
  function readySpies() { const s = S(), hid = active(); return Object.values(s.units).filter(u => u.owner === hid && u.type === 'SIC' && !u.acted && (u.mv > 0 || R.spyOptions(s, hid, u.id).length)); }
  const cyc = {};
  function cycleList(key, list) { if (!list.length) return null; cyc[key] = ((cyc[key] == null ? -1 : cyc[key]) + 1) % list.length; return list[cyc[key]]; }
  function cycleReady() { const r = cycleList('army', readyStacks()); if (r) { setSel(r); BD.focus(r); } }
  function ribbon() {
    const rb = $('ribbon'); const s = S();
    if (s.phase === 'over') { rb.innerHTML = '<div class="wait">' + icon('laurel') + 'The war is over</div>'; return; }
    if (!canAct()) {
      const a = active(), h = s.houses[a];
      const remote = GM.isRemote && GM.isRemote(a);
      rb.innerHTML = '<div class="wait">' + crest(a) + '<span class="spin"></span>' + esc('House ' + h.name) + (h.ctrl === 'human' ? (remote ? ' (online player)' : '') : ' (CPU ' + h.ctrl + ')') + ' is moving</div>' +
        (h.ctrl !== 'human' ? '<button class="rb" id="rbFast" title="Skip animations this turn">' + icon('ff') + '</button>' : '');
      const f = $('rbFast'); if (f) f.onclick = () => { GM.skipAnim = true; };
      return;
    }
    const pend = R.pendingFor(s, active()).length, c = s.chars[me().caesar];
    const items = [
      { k: 'army', i: 'helmet', l: 'Armies', n: s.round === 1 ? 0 : readyStacks().length, f: cycleReady, tip: s.round === 1 ? 'No marching on the first turn' : 'Armies that can still move (N)' },
      { k: 'city', i: 'hammer', l: 'Found', n: foundable().length, f: () => { const r = cycleList('city', foundable()); if (r) { setSel(r); BD.focus(r); } }, tip: 'Territories where you can found a city (10)' },
      { k: 'inv', i: 'up', l: 'Invest', n: investable().length, f: () => { const r = cycleList('inv', investable()); if (r) { setSel(r); BD.focus(r); } }, tip: 'Cities that can grow (3 per point)' },
      { k: 'rec', i: 'users', l: 'Recruit', n: deploySpots().length + 1, f: () => openRecruit(), tip: 'Raise troops at your capital, a full city, or Noricum' },
      { k: 'spy', i: 'dagger', l: 'Sicarii', n: readySpies().length, f: () => { const u = cycleList('spy', readySpies()); if (u) { setSel(u.loc, [u.id]); BD.focus(u.loc); } }, tip: 'Sicarii ready for a mission' },
      { k: 'dip', i: 'scroll', l: 'Envoys', n: pend, f: () => openDiplomacy(), alert: true, tip: 'Offers awaiting your answer' }
    ];
    const dz = lineDanger(active());
    if ((c && !c.spouse) || dz) items.push({ k: 'wed', i: dz && dz.level > 1 ? 'skull' : 'ring', l: 'Marry', n: dz && dz.risk ? dz.risk + '%' : 1, f: () => openDynasty(), alert: true, tip: dz ? dz.title + (dz.risk ? ': ' + dz.risk + '% chance Caesar dies next turn' : '') : 'Caesar is unmarried: no heirs will be born' });
    rb.innerHTML = items.map(it => '<button class="ri' + (it.n ? '' : ' zero') + (it.alert && it.n ? ' alert' : '') + '" data-k="' + it.k + '" data-tip="' + esc(it.tip) + '">' + icon(it.i) + '<small>' + it.l + '</small>' + (it.n ? '<span class="ct">' + it.n + '</span>' : '') + '</button>').join('') +
      '<button id="endTurn">' + icon('hourglass') + 'End turn</button>';
    rb.querySelectorAll('.ri').forEach(b => {
      const it = items.find(x => x.k === b.dataset.k);
      b.onclick = () => { SFX.play('click'); it.f(); };
      b.addEventListener('pointerenter', e => showTip(esc(b.dataset.tip), e.clientX - 60, e.clientY - 70));
      b.addEventListener('pointerleave', hideTip);
    });
    const et = $('endTurn');
    const idle = !items.some(it => it.n && (it.k === 'army' || it.k === 'dip' || it.k === 'wed'));
    et.classList.toggle('ready', idle);
    et.onclick = endTurn;
  }
  async function endTurn() {
    const s = S(), hid = active();
    const pr = R.settle(s, hid, true);
    if (pr.after < 0) {
      const ok = await confirmBox('Bankrupt', 'Your treasury will be short by ' + (-pr.after) + ' denarii. Unpaid units will desert (cheapest first). End the turn anyway?', 'Let them desert', 'skull');
      if (!ok) return;
      setSel(null);
      return act({ type: 'endTurn', house: hid, force: true });
    }
    setSel(null);
    await act({ type: 'endTurn', house: hid });
  }
  function confirmBox(title, text, yes, ic) {
    return new Promise(res => {
      openModal(title, ic || 'info', '<p style="font-size:16px;margin:0 0 14px">' + esc(text) + '</p><div class="row"><button class="btn pri" id="cbYes">' + esc(yes || 'Confirm') + '</button><button class="btn" id="cbNo">Cancel</button></div>', b => {
        // resolve before closing: closing fires onClose, which would otherwise answer "no" first
        b.querySelector('#cbYes').onclick = () => { res(true); closeModal(); };
        b.querySelector('#cbNo').onclick = () => { res(false); closeModal(); };
      }, { kind: 'confirm', onClose: () => res(false) });
    });
  }

  // ------------------------------------------------------------------ hint line
  function hint() {
    const hn = $('hint'); const s = S();
    let t = '';
    if (s.phase === 'over' || !canAct()) t = '';
    else if (sel && sel.ids.length && reach) {
      const n = Object.keys(reach).length;
      t = n ? icon('target') + 'Choose a glowing territory — ' + legendText() : (s.round === 1 ? icon('info') + 'No marching or attacks on the first turn.' : icon('info') + 'These units cannot move further this turn.');
    } else if (s.round === 1) t = icon('info') + 'First turn: found cities, recruit, set taxes and seek marriages. Armies march from round 2.';
    else t = icon('info') + 'Click a territory or army. Drag to pan, scroll to zoom, right-drag to tilt.';
    hn.innerHTML = t; hn.classList.toggle('hidden', !t);
  }
  const KIND = {
    move: { i: 'boot', c: '#3f7d4a', t: 'march' }, land: { i: 'anchor', c: '#2a6fb0', t: 'land' }, attack: { i: 'swords', c: '#b8322a', t: 'attack' },
    claim: { i: 'flag', c: '#b98914', t: 'claim' }, capture: { i: 'crown', c: '#c8641a', t: 'capture' }, embark: { i: 'anchor', c: '#2a6fb0', t: 'embark' },
    sail: { i: 'ship', c: '#2a6fb0', t: 'sail' }, naval: { i: 'swords', c: '#b8322a', t: 'sea battle' }
  };
  function legendText() { const ks = [...new Set(Object.values(reach).map(o => o.kind))]; return ks.map(k => '<span style="color:' + lighten(KIND[k].c) + '">' + KIND[k].t + '</span>').join(' · '); }
  function lighten(c) { return { '#3f7d4a': '#8fe0a0', '#2a6fb0': '#9fd0ff', '#b8322a': '#ff8a7a', '#b98914': '#ffd76a', '#c8641a': '#ffb070' }[c] || c; }

  // ------------------------------------------------------------------ selection & map interaction
  function myMovable(rid) {
    const s = S(), hid = active();
    const us = Object.values(s.units).filter(u => u.loc === rid && u.owner === hid && !u.watch && !u.garrison);
    const sea = R.reg(rid).type === 'sea';
    if (sea) return us.filter(u => R.isShip(u) && u.mv > 0).map(u => u.id);
    return us.filter(u => !u.ship && u.type !== 'SIC' && u.mv > 0).map(u => u.id);
  }
  function setSel(rid, ids) {
    if (typeof hidePop === 'function' && pend) hidePop();
    sel = rid ? { rid, ids: ids || (canAct() ? myMovable(rid) : []) } : null;
    BD.setSelected(rid, null);
    applyHighlights(); panel(); hint(); BD.refreshBadges();
  }
  U.setSel = setSel;
  U.selected = () => sel ? { rid: sel.rid, ids: sel.ids.slice() } : null;
  const oddsCache = {}; let mkText = {};
  function applyHighlights() {
    reach = null;
    if (!sel || !canAct() || !sel.ids.length) { if (pend) hidePop(); BD.setHighlights(null); BD.setMarkers([]); return; }
    const s = S(), hid = active();
    sel.ids = sel.ids.filter(id => s.units[id] && s.units[id].owner === hid);
    reach = R.reach(s, hid, sel.ids); mkText = {};
    if (pend && !reach[pend.rid]) hidePop();
    const hm = {}, mk = [];
    const types = sel.ids.map(id => s.units[id].type);
    for (const rid in reach) {
      const o = reach[rid]; hm[rid] = o.kind;
      let text = '';
      if (o.kind === 'attack' || o.kind === 'naval') {
        const defs = R.hostileHere(s, hid, rid, o.kind === 'naval');
        const key = s.logSeq + '|' + rid + '|' + types.join(',');
        if (oddsCache[key] == null) oddsCache[key] = AI.simWin(s, hid, types, defs, rid, 160);
        text = Math.round(oddsCache[key] * 100) + '%';
      }
      mk.push({ rid, icon: KIND[o.kind].i, color: KIND[o.kind].c, text }); mkText[rid] = text;
    }
    BD.setHighlights(hm, true); BD.setMarkers(mk);
  }
  // A click on a land the selected army can reach does not move it at once: a small card asks first
  // (click the land again, press Enter, or press the card's button), and offers to select the units there instead.
  let pend = null;
  function hidePop() { pend = null; const p = $('mvPop'); if (p) p.classList.add('hidden'); }
  U.hideMovePop = hidePop;
  function showPop(rid, ev) {
    const s = S(), o = reach[rid], K = KIND[o.kind], n = sel.ids.length;
    const verb = { move: 'March', land: 'Land', attack: 'Attack', claim: 'Claim', capture: 'Capture', embark: 'Embark', sail: 'Sail', naval: 'Attack' }[o.kind] || 'Go';
    const odds = (o.kind === 'attack' || o.kind === 'naval') ? (mkText[rid] ? mkText[rid] + ' to win' : '') : '';
    const fromName = R.reg(sel.rid).name, mineThere = canAct() && myMovable(rid).length;
    let p = $('mvPop'); if (!p) { p = document.createElement('div'); p.id = 'mvPop'; document.body.appendChild(p); }
    p.style.setProperty('--c', K.c);
    p.innerHTML = '<div class="mvh">' + icon(K.i) + '<b>' + verb + ' ' + esc(R.reg(rid).name) + '</b>' + (odds ? '<span class="odds">' + odds + '</span>' : '') + '</div>' +
      '<div class="ctx">' + n + ' unit' + (n > 1 ? 's' : '') + ' from ' + esc(fromName) + '</div>' +
      '<div class="row"><button class="btn pri" data-go>' + icon(K.i) + verb + '</button>' + (mineThere ? '<button class="btn" data-pick>' + icon('target') + 'Select the army here</button>' : '') + '<button class="btn" data-x>Cancel</button></div>';
    p.classList.remove('hidden');
    const W = p.offsetWidth, H = p.offsetHeight, x = ev && ev.clientX != null ? ev.clientX : innerWidth / 2, y = ev && ev.clientY != null ? ev.clientY : innerHeight / 2;
    p.style.left = Math.max(8, Math.min(innerWidth - W - 8, x - W / 2)) + 'px';
    p.style.top = Math.max(8, Math.min(innerHeight - H - 8, y + 18)) + 'px';
    pend = { rid };
    p.querySelector('[data-go]').onclick = () => doMove(rid);
    const pk = p.querySelector('[data-pick]'); if (pk) pk.onclick = () => { hidePop(); SFX.play('click'); setSel(rid); };
    p.querySelector('[data-x]').onclick = () => hidePop();
    SFX.play('click');
  }
  async function doMove(rid) {
    hidePop();
    if (!(sel && reach && reach[rid] && canAct())) return;
    const ids = sel.ids.slice(), kind = reach[rid].kind;
    SFX.play(kind === 'attack' || kind === 'naval' ? 'clash' : 'drum');
    const r = await act({ type: 'move', house: active(), units: ids, to: rid });
    if (r.ok) {
      const left = ids.filter(id => S().units[id] && S().units[id].loc === rid && S().units[id].mv > 0);
      if (!S().battle) setSel(rid, left.length ? left : undefined);
    }
  }
  U.confirmMove = () => { if (pend) doMove(pend.rid); };
  async function onPick(rid, ev) {
    hideTip();
    if (modal) return;
    if (!rid) { hidePop(); setSel(null); return; }
    if (sel && reach && reach[rid] && canAct()) {
      if (pend && pend.rid === rid) return doMove(rid); // a second click on the same land confirms
      return showPop(rid, ev);
    }
    hidePop();
    SFX.play('click');
    setSel(rid);
  }
  function onBadge(rid, key, ev) {
    if (modal) return;
    const p = BD.pieces()[key];
    // a click on one of your own armies always selects it; any other badge behaves like a click on its land
    const own = p && canAct() && p.owner === active();
    if (!own && sel && reach && reach[rid] && canAct()) return onPick(rid, ev);
    hidePop();
    let ids;
    if (p && canAct() && p.owner === active()) {
      const s = S();
      if (p.kind === 'spy') ids = p.units.slice(0, 1);
      else if (p.kind === 'fleet') ids = p.units.filter(id => s.units[id].mv > 0);
      else ids = p.units.filter(id => s.units[id].mv > 0 && !s.units[id].watch && !s.units[id].garrison);
    }
    SFX.play('click');
    setSel(rid, ids);
    BD.setSelected(rid, key);
  }
  function onHover(rid, x, y, key) {
    BD.setHover(rid);
    if (!rid || modal) { hideTip(); return; }
    showTip(regionTip(rid), x, y);
  }
  function regionTip(rid) {
    const s = S(), r = R.reg(rid), st = s.regions[rid];
    const L = ['<b>' + esc(r.name) + '</b>'];
    if (r.type === 'land') {
      if (rid === 'noricum') L.push('Imperial Watch post · deploy point for all');
      else if (st.owner) L.push('<span class="tipline">' + crest(st.owner) + ' ' + esc(hname(st.owner)) + '</span>');
      else L.push(r.kind === 'fringe' ? 'Barbarian lands' : 'Unclaimed');
      if (st.city) L.push(icon(st.city.capitalOf ? 'crown' : 'coin') + ' Output ' + st.city.size + '/' + st.city.max + (st.city.revolt ? ' · <b style="color:#ff8a80">in revolt</b>' : ''));
      if (R.EXEMPT.includes(rid)) L.push('<i>Need not be settled for victory</i>');
    } else L.push('Sea zone');
    const by = {};
    for (const k in s.units) { const u = s.units[k]; if (u.loc !== rid || u.ship) continue; if (u.type === 'SIC' && !(GM.allSpies || u.owner === viewer())) continue; const key = u.watch ? 'watch' : u.owner; (by[key] = by[key] || []).push(u.type); }
    for (const o in by) {
      const cnt = {}; by[o].forEach(t => cnt[t] = (cnt[t] || 0) + 1);
      L.push('<span class="tipline">' + crest(o) + ' ' + Object.keys(cnt).map(t => cnt[t] + ' ' + UN[t].short).join(', ') + '</span>');
    }
    if (reach && reach[rid]) { const o = reach[rid]; const m = BD.HL; L.push('<b style="color:' + lighten(KIND[o.kind].c) + '">' + icon(KIND[o.kind].i) + ' Click to ' + KIND[o.kind].t + '</b>'); }
    return L.join('<br>');
  }

  // ------------------------------------------------------------------ selection panel
  function chipFor(u, on, extra) {
    const t = UN[u.type], col = hcol(u.watch ? 'watch' : u.owner);
    const mvMax = u.type === 'SIC' ? R.SIC_LV[u.lvl].mv : t.mv;
    let pips = '';
    if (extra !== 'enemy') { pips = '<span class="mv">'; for (let i = 0; i < mvMax; i++) pips += '<i class="' + (i < u.mv ? '' : 'u') + '"></i>'; pips += '</span>'; }
    const lbl = u.type === 'SIC' ? 'S' + u.lvl : t.short;
    return '<button class="chip' + (on ? '' : ' off') + (extra === 'enemy' ? ' spent' : '') + '" data-u="' + u.id + '" title="' + esc(t.name + ' · ATK ' + t.atk + ' / DEF ' + t.def + (u.type === 'SIC' ? ' · level ' + u.lvl : ' · MV ' + t.mv) + (u.fresh ? ' · raised this turn' : '')) + '"><span class="g" style="background:' + col + '">' + glyph(u.type) + '</span>' + lbl + pips + '</button>';
  }
  function panel() {
    const P = $('panel'); const s = S();
    if (!sel || !s) { P.classList.add('hidden'); return; }
    const rid = sel.rid, r = R.reg(rid), st = s.regions[rid], hid = active(), mine = canAct();
    const own = st.owner;
    let sub = '';
    if (r.type === 'sea') sub = 'Sea zone';
    else if (rid === 'noricum') sub = 'Imperial Watch post';
    else if (own) sub = crest(own) + ' ' + esc(hname(own)) + (s.houses[own].skipped ? ' (absent)' : '');
    else sub = r.kind === 'fringe' ? 'Barbarian lands' : unitsHere(rid).some(u => u.owner === 'rebels') ? 'Rebel-held' : 'Unclaimed';
    const tags = [];
    if (st.city && st.city.capitalOf) tags.push('<span class="tag gold">' + icon('crown') + 'Capital of ' + esc(s.houses[st.city.capitalOf].name) + '</span>');
    if (st.city && st.city.revolt) tags.push('<span class="tag red">' + icon('fire') + 'Revolt</span>');
    if (r.type === 'land' && R.deployable(s, rid, hid) && (own === hid || rid === 'noricum')) tags.push('<span class="tag green">' + icon('users') + 'Deploy point</span>');
    if (R.EXEMPT.includes(rid)) tags.push('<span class="tag">Exempt from victory</span>');
    if (r.coastal) tags.push('<span class="tag blue">' + icon('anchor') + 'Coastal</span>');
    if (own && R.occupied(s, rid, own) && st.city) tags.push('<span class="tag red">Occupied — no taxes</span>');
    let html = '<div class="ph"><span style="color:var(--gold)">' + icon(r.type === 'sea' ? 'ship' : st.city ? 'city' : 'flag') + '</span><div><h2>' + esc(r.name) + '</h2><div class="sub owner">' + sub + '</div></div><button class="x" id="pX" aria-label="Close">' + icon('close') + '</button></div><div class="pb">';
    if (tags.length) html += '<div class="tags">' + tags.join('') + '</div>';
    // city
    if (r.type === 'land' && rid !== 'noricum') {
      if (st.city) {
        let pips = '<div class="pips">'; for (let i = 0; i < st.city.max; i++) pips += '<i class="' + (i < st.city.size ? 'f' : '') + '"></i>'; pips += '</div>';
        html += '<div class="sec"><h4>' + icon('coin') + 'City output ' + st.city.size + ' / ' + st.city.max + '</h4>' + pips;
        if (mine && own === hid && !st.city.revolt && st.city.size < st.city.max) {
          const room = st.city.max - st.city.size, can = Math.min(room, Math.floor(me().denarii / R.investCost));
          html += '<div class="row" style="margin-top:8px"><button class="btn" data-a="inv1"' + (can < 1 ? ' disabled' : '') + '>' + icon('up') + 'Invest +1 <small>' + R.investCost + '</small></button>' + (can > 1 ? '<button class="btn" data-a="invN">' + icon('up') + '+' + can + ' <small>' + can * R.investCost + '</small></button>' : '') + '</div>';
        }
        html += '</div>';
      } else if (mine && own === hid) {
        const occ = R.occupied(s, rid, hid);
        html += '<div class="sec"><h4>' + icon('hammer') + 'No city</h4><button class="btn pri" data-a="found"' + (me().denarii < R.buildCost || occ ? ' disabled' : '') + '>' + icon('hammer') + 'Found a city <small>' + R.buildCost + '</small></button><div class="ctx" style="margin-top:6px">A city pays taxes, cannot revert to rebels, and is needed for victory' + (R.EXEMPT.includes(rid) ? ' (not here)' : '') + '.</div></div>';
      } else if (own === hid) html += '<div class="ctx">Unsettled — reverts to rebels if left empty at round end.</div>';
    }
    // forces
    const groups = {};
    for (const u of unitsHere(rid)) {
      if (u.type === 'SIC' && !(GM.allSpies || u.owner === viewer() || spySees(u))) continue;
      const key = u.watch ? 'watch' : u.owner; (groups[key] = groups[key] || []).push(u);
    }
    const order = Object.keys(groups).sort((a, b) => (a === hid ? -1 : b === hid ? 1 : 0));
    if (!order.length) html += '<div class="ctx">No forces here.</div>';
    for (const o of order) {
      const us = groups[o];
      const isMine = mine && o === hid;
      html += '<div class="sec"><h4>' + crest(o) + esc(hname(o)) + ' · ' + us.length + '</h4><div class="chips">';
      for (const u of us) {
        if (u.ship) continue;
        html += chipFor(u, isMine ? sel.ids.includes(u.id) : true, isMine ? '' : 'enemy');
        if (R.isShip(u)) { const cg = R.cargoOf(s, u); for (const c of cg) html += '<span style="display:inline-flex;align-items:center;gap:2px;color:var(--muted)">⟵' + chipFor(c, isMine ? sel.ids.includes(c.id) : true, isMine ? '' : 'enemy') + '</span>'; }
      }
      html += '</div>';
      if (mine && o !== hid && s.houses[o]) { // attack an army already standing here (after a truce, say)
        const can = R.attackHereUnits(s, hid, rid, o), picked = can.filter(id => sel.ids.includes(id)), n = (picked.length ? picked : can).length;
        if (n) html += '<div class="row" style="margin-top:6px"><button class="btn danger" data-atk="' + o + '" title="Your units here that have not moved this turn attack this army where it stands. There is no retreat.">' + icon('swords') + 'Attack here with ' + n + '</button>' + (R.truce(s, hid, o) ? '<span class="ctx">breaks your truce</span>' : '') + '</div>';
      }
      if (isMine && canAct()) { // take, where it stands, land that nobody defends (an army that marched in under a truce, say)
        const can = R.seizeHereUnits(s, hid, rid), n = can.length;
        if (n) html += '<div class="row" style="margin-top:6px"><button class="btn danger" data-seize title="Your units here that have not moved this turn take the territory where they stand, as if they had just marched in.">' + icon(st.city ? 'fire' : 'flag') + (st.city ? 'Take and sack ' : 'Take ') + esc(R.reg(rid).name) + '</button>' + (own && R.truce(s, hid, own) ? '<span class="ctx">breaks your truce</span>' : '') + '</div>';
      }
      if (isMine) {
        const disb = us.filter(u => sel.ids.includes(u.id) && !u.watch && !u.garrison).length;
        html += '<div class="row" style="margin-top:6px">' + (s.round > 1 ? '<button class="btn" data-a="all">' + icon('check') + 'Select ready</button>' : '') + (disb ? '<button class="btn danger" data-a="disband">' + icon('close') + 'Disband ' + disb + '</button>' : '') + '</div>';
      }
      html += '</div>';
    }
    // sicarius missions
    const spy = sel.ids.length === 1 && s.units[sel.ids[0]] && s.units[sel.ids[0]].type === 'SIC' ? s.units[sel.ids[0]] : null;
    if (spy && mine) html += spyPanel(spy);
    // deploy
    if (mine && R.deployable(s, rid, hid) && (own === hid || rid === 'noricum')) html += '<button class="btn pri" data-a="recruit">' + icon('users') + 'Recruit here</button>';
    if (mine && rid === 'noricum') html += '<div class="ctx">Units sent to Noricum serve the Imperial Watch for good. They cost no upkeep, cannot leave, and their deaths cost you no approval.</div>';
    html += '</div>';
    P.innerHTML = html; P.classList.remove('hidden');
    P.querySelector('#pX').onclick = () => setSel(null);
    P.querySelectorAll('[data-u]').forEach(b => b.onclick = () => toggleUnit(b.dataset.u));
    const on = (a, f) => { const b = P.querySelector('[data-a="' + a + '"]'); if (b) b.onclick = f; };
    on('inv1', async () => { if ((await act({ type: 'invest', house: hid, region: rid, n: 1 })).ok) SFX.play('coin'); });
    on('invN', async () => { const n = Math.min(st.city.max - st.city.size, Math.floor(me().denarii / R.investCost)); if ((await act({ type: 'invest', house: hid, region: rid, n })).ok) SFX.play('coin'); });
    on('found', async () => { if ((await act({ type: 'buildCity', house: hid, region: rid })).ok) SFX.play('drum'); });
    on('all', () => { sel.ids = myMovable(rid); applyHighlights(); panel(); hint(); });
    on('disband', async () => { const ids = sel.ids.filter(id => s.units[id] && !s.units[id].watch); if (await confirmBox('Disband', 'Disband ' + ids.length + ' unit(s)? They are gone for good.', 'Disband', 'close')) { await act({ type: 'disband', house: hid, units: ids }); setSel(rid); } });
    on('recruit', () => openRecruit(rid));
    P.querySelectorAll('[data-m]').forEach(b => b.onclick = () => runMission(spy, b));
    const sz = P.querySelector('[data-seize]');
    if (sz) sz.onclick = async () => {
      const o = st.owner, can = R.seizeHereUnits(s, hid, rid);
      const msg = (o ? 'Take ' + R.reg(rid).name + ' from ' + hname(o) : 'Claim ' + R.reg(rid).name) + (st.city ? ' and sack its city (output ' + st.city.size + ' → ' + Math.max(1, Math.floor(st.city.size / 2)) + ')' : '') + '. ' + can.length + ' unit(s) here spend their move.' + (o && R.truce(s, hid, o) ? ' This breaks your truce with them.' : '');
      if (!(await confirmBox('Take ' + R.reg(rid).name, msg, 'Take it', st.city ? 'fire' : 'flag'))) return;
      const r = await act({ type: 'seizeHere', house: hid, units: can, region: rid });
      if (r.ok) SFX.play('drum');
    };
    P.querySelectorAll('[data-atk]').forEach(b => b.onclick = async () => {
      const o = b.dataset.atk, can = R.attackHereUnits(s, hid, rid, o), picked = can.filter(id => sel.ids.includes(id)), ids = picked.length ? picked : can;
      const msg = ids.length + ' unit(s) will attack the army of ' + hname(o) + ' in ' + R.reg(rid).name + ', with no retreat.' + (R.truce(s, hid, o) ? ' This breaks your truce with them.' : '');
      if (!(await confirmBox('Attack here', msg, 'Attack', 'swords'))) return;
      const r = await act({ type: 'attackHere', house: hid, units: ids, region: rid, target: o });
      if (r.ok) SFX.play('clash');
    });
  }
  U.panel = () => panel();
  function spySees(u) { return Object.values(S().units).some(x => x.owner === viewer() && x.type === 'SIC' && x.loc === u.loc); }
  function unitsHere(rid) { const s = S(); return Object.values(s.units).filter(u => u.loc === rid); }
  function toggleUnit(id) {
    const s = S(), u = s.units[id]; if (!u || !canAct() || u.owner !== active()) return;
    if (u.watch || u.garrison) return;
    SFX.play('click');
    const cur = sel.ids.map(x => s.units[x]).filter(Boolean);
    const cls = x => x.type === 'SIC' ? 'spy' : x.ship ? 'cargo' : R.isShip(x) ? 'ship' : 'land';
    if (u.type === 'SIC' || cur.some(x => cls(x) !== cls(u))) sel.ids = [id];
    else if (sel.ids.includes(id)) sel.ids = sel.ids.filter(x => x !== id);
    else sel.ids.push(id);
    applyHighlights(); panel(); hint();
  }

  // ------------------------------------------------------------------ Sicarius missions
  const MISSION = {
    assassinate: { i: 'skull', t: 'Assassinate', d: 'Murder a member of a ruling family. Caesar: −20 approval to them; an heir: −10.' },
    killunit: { i: 'dagger', t: 'Kill a unit', d: 'Quietly eliminate one enemy unit here.' },
    sabotage: { i: 'fire', t: 'Sabotage', d: 'City output −1.' },
    steal: { i: 'ship', t: 'Steal a ship', d: 'Seize an enemy ship in an adjacent sea; troops aboard die.' },
    counterspy: { i: 'eye', t: 'Kill a Sicarius', d: 'Hunt down an enemy agent here.' },
    turn: { i: 'hand', t: 'Turn a Sicarius', d: 'Make an enemy agent yours (two success rolls).' },
    turncoat: { i: 'swords', t: 'Turncoat attack', d: 'Strike a foreign army here before it forms up, then fight it with no retreat.' }
  };
  function spyPanel(spy) {
    const s = S(), hid = active(), L = R.SIC_LV[spy.lvl];
    const opts = R.spyOptions(s, hid, spy.id);
    let h = '<div class="sec"><h4>' + icon('dagger') + 'Sicarius · level ' + spy.lvl + '</h4>';
    h += '<div class="ctx">Success ' + (L.ok - 1) + '% · escapes unseen ' + (L.safe - 1) + '%' + (spy.acted ? ' · <b>has acted this turn</b>' : '') + '</div>';
    if (!opts.length && !spy.acted) h += '<div class="ctx">No targets here. Move him next to enemies, cities or ships.</div>';
    const seen = {};
    for (const o of opts) {
      const key = o.mission + (o.target || '') + (o.sea || '');
      if (seen[key]) continue; seen[key] = 1;
      const M = MISSION[o.mission];
      let field = '';
      if (o.mission === 'assassinate') {
        const cs = R.charsOf(s, o.target, c => c.role !== 'watch');
        field = '<select data-f="char">' + cs.map(c => '<option value="' + c.id + '">' + esc(c.name) + ' (' + (c.role === 'caesar' ? 'Caesar' : c.role === 'spouse' ? 'spouse' : 'heir') + ')</option>').join('') + '</select>';
      } else if (o.mission === 'killunit') {
        const us = unitsHere(spy.loc).filter(x => x.owner !== hid && x.type !== 'SIC' && s.houses[x.owner]);
        field = '<select data-f="unit">' + us.map(x => '<option value="' + x.id + '">' + esc(hname(x.owner, true) + ' ' + UN[x.type].name) + '</option>').join('') + '</select>';
      } else if (o.mission === 'steal') {
        const us = Object.values(s.units).filter(x => x.loc === o.sea && R.isShip(x) && x.owner !== hid && s.houses[x.owner]);
        field = '<select data-f="unit">' + us.map(x => '<option value="' + x.id + '">' + esc(hname(x.owner, true) + ' ' + UN[x.type].name + ' (' + R.reg(o.sea).name + ')') + '</option>').join('') + '</select>';
      } else if (o.mission === 'counterspy' || o.mission === 'turn') {
        const us = unitsHere(spy.loc).filter(x => x.type === 'SIC' && x.owner !== hid);
        field = '<select data-f="unit">' + us.map(x => '<option value="' + x.id + '">' + esc(hname(x.owner, true) + ' Sicarius L' + x.lvl) + '</option>').join('') + '</select>';
      } else if (o.mission === 'turncoat') {
        const mineN = unitsHere(spy.loc).filter(x => x.owner === hid && x.type !== 'SIC' && !x.ship).length;
        const foes = [...new Set(unitsHere(spy.loc).filter(x => x.type !== 'SIC' && s.houses[x.owner] && x.owner !== hid && R.mayAttack(s, hid, x.owner)).map(x => x.owner))];
        field = '<select data-f="target">' + foes.map(f => '<option value="' + f + '">' + esc(hname(f)) + '</option>').join('') + '</select> <label class="ctx">units <input type="number" data-f="n" min="1" max="' + mineN + '" value="' + mineN + '" style="width:64px"></label>';
      }
      const chance = o.mission === 'turn' ? Math.round(Math.pow((L.ok - 1) / 100, 2) * 100) : L.ok - 1;
      h += '<div class="mission"><div class="row"><b>' + icon(M.i) + ' ' + M.t + '</b><span class="ctx" style="margin-left:auto">' + chance + '%</span></div><div class="ctx">' + M.d + '</div><div class="row">' + field +
        '<button class="btn pri" data-m="' + o.mission + '" data-t="' + (o.target || '') + '" data-s="' + (o.sea || '') + '"' + (spy.acted ? ' disabled' : '') + '>Go</button></div></div>';
    }
    return h + '</div>';
  }
  async function runMission(spy, b) {
    const box = b.closest('.mission');
    const v = f => { const e = box.querySelector('[data-f="' + f + '"]'); return e ? e.value : undefined; };
    const cmd = { type: 'spy', house: active(), unit: spy.id, mission: b.dataset.m, target: b.dataset.t || v('target'), sea: b.dataset.s || undefined, char: v('char'), targetUnit: v('unit'), n: +(v('n') || 1) };
    const r = await act(cmd);
    if (r.ok) { SFX.play(r.success ? 'clash' : 'fail'); toast({ icon: 'dagger', title: r.success ? 'Mission accomplished' : 'Mission failed', text: r.caught ? 'Your Sicarius was caught.' : 'He was not seen.', color: r.success ? '#2b7a4b' : '#a5262c' }); }
  }

  // ------------------------------------------------------------------ modal plumbing
  function openModal(title, ic, html, bind, opts) {
    opts = opts || {}; if (pend) hidePop();
    const prevClose = modal && modal.onClose;
    modal = { kind: opts.kind, render: opts.render, sticky: !!opts.sticky, onClose: opts.onClose };
    if (prevClose && opts.kind !== 'confirm') { /* replaced */ }
    $('modalTitle').textContent = title; $('modalIc').innerHTML = '<span style="color:var(--gold)">' + icon(ic) + '</span>';
    const body = $('modalBody'); body.innerHTML = html;
    $('modalX').classList.toggle('hidden', !!opts.sticky);
    $('modal').classList.remove('hidden');
    $('modal').classList.toggle('dock', !!opts.dock); // docked: a panel along the bottom that leaves the board in view
    $('modalBox').style.width = opts.dock ? '' : opts.wide ? 'min(1080px,96vw)' : '';
    hideTip();
    if (bind) bind(body);
  }
  function closeModal() {
    const m = modal; modal = null; $('modal').classList.add('hidden'); $('modal').classList.remove('dock');
    if (m && m.onClose) m.onClose();
    GM.kick && GM.kick();
  }
  U.closeModal = closeModal;
  U.modalOpen = () => !!modal;
  U.modalKind = () => modal && modal.kind;
  function rerender() { if (modal && modal.render) { const b = $('modalBody'), st = b.scrollTop; modal.render(); b.scrollTop = st; } }

  // ------------------------------------------------------------------ recruit
  function openRecruit(spot) {
    const s = S(), hid = active();
    if (!canAct()) return;
    let cur = spot || deploySpots()[0] || 'noricum';
    const q = {}; let lvl = 1, sea = null;
    const render = () => {
      const s = S(), h = s.houses[hid];
      const spots = deploySpots().concat(['noricum']);
      if (!spots.includes(cur)) cur = spots[0];
      const r = R.reg(cur), m = R.maintenance(s, hid);
      const nextCost = R.maintCost(m.over + 1) - R.maintCost(m.over);
      let html = '<div class="tabs">' + spots.map(x => '<button data-sp="' + x + '" class="' + (x === cur ? 'on' : '') + '">' + icon(x === 'noricum' ? 'tower' : s.regions[x].city && s.regions[x].city.capitalOf ? 'crown' : 'city') + esc(R.reg(x).name) + '</button>').join('') + '</div>';
      html += '<div class="row" style="margin-bottom:12px;gap:14px"><span class="bigstat">' + icon('coin') + ' ' + h.denarii + '</span><span class="ctx">' + (cur === 'noricum' ? 'Watch troops cost no upkeep and their deaths cost no approval, but they can never leave Noricum.' : 'Units ' + m.units + ' / ' + m.cap + ' upkeep-free · the next unit beyond that costs ' + (m.units >= m.cap ? nextCost : 0) + ' per turn') + '</span></div>';
      const ships = r.coastal && cur !== 'noricum';
      if (ships && r.seaAdj.length > 1) html += '<div class="row" style="margin-bottom:10px"><span class="ctx">Ships launch into</span><select id="rcSea">' + r.seaAdj.map(z => '<option value="' + z + '"' + (z === sea ? ' selected' : '') + '>' + esc(R.reg(z).name) + '</option>').join('') + '</select></div>';
      html += '<div class="grid2">';
      const types = R.BUYABLE.filter(t => UN[t].kind === 'land' || ships);
      for (const t of types) {
        const u = UN[t], cost = R.unitCost(s, hid, t), n = q[t] || 1;
        html += '<div class="uc"><div class="top"><span class="gl">' + glyph(t) + '</span><div><b>' + u.name + '</b><div class="ctx">' + (u.kind === 'ship' ? 'Carries ' + u.cap + ' · ' : '') + 'Move ' + u.mv + '</div></div><span style="margin-left:auto;font-weight:800">' + icon('coin') + cost + '</span></div>' +
          '<div class="bars"><div class="b" style="--c:#b8322a"><span>ATK</span><i style="width:' + u.atk + '%"></i>' + u.atk + '</div><div class="b" style="--c:#2a6fb0"><span>DEF</span><i style="width:' + u.def + '%"></i>' + u.def + '</div></div>' +
          '<div class="row"><span class="stepper"><button data-q="' + t + '" data-d="-1">' + icon('minus') + '</button><b>' + n + '</b><button data-q="' + t + '" data-d="1">' + icon('plus') + '</button></span><button class="btn pri" data-buy="' + t + '"' + (cost * n > h.denarii ? ' disabled' : '') + '>Recruit <small>' + cost * n + '</small></button></div></div>';
      }
      if (cur !== 'noricum') {
        const L = R.SIC_LV[lvl], cost = R.unitCost(s, hid, 'SIC', lvl);
        html += '<div class="uc"><div class="top"><span class="gl" style="background:#24201e">' + glyph('SIC') + '</span><div><b>Sicarius</b><div class="ctx">Assassin · moves ' + L.mv + '</div></div><span style="margin-left:auto;font-weight:800">' + icon('coin') + cost + '</span></div>' +
          '<div class="row">' + [1, 2, 3, 4, 5].map(l => '<button class="btn" data-lv="' + l + '" style="width:36px;padding:0;justify-content:center;' + (l === lvl ? 'background:var(--tyr);color:#fff' : '') + '">' + l + '</button>').join('') + '</div>' +
          '<div class="ctx">Success ' + (L.ok - 1) + '% · escape ' + (L.safe - 1) + '%</div><button class="btn pri" data-buy="SIC"' + (cost > h.denarii ? ' disabled' : '') + '>Recruit <small>' + cost + '</small></button></div>';
      }
      html += '</div>';
      $('modalBody').innerHTML = html;
      const B = $('modalBody');
      B.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { cur = b.dataset.sp; sea = null; render(); });
      B.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const t = b.dataset.q; q[t] = Math.max(1, Math.min(20, (q[t] || 1) + +b.dataset.d)); render(); });
      B.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { lvl = +b.dataset.lv; render(); });
      const ss = B.querySelector('#rcSea'); if (ss) { if (!sea) sea = ss.value; ss.onchange = () => { sea = ss.value; }; }
      B.querySelectorAll('[data-buy]').forEach(b => b.onclick = async () => {
        const t = b.dataset.buy;
        const r = await act({ type: 'recruit', house: hid, region: cur, utype: t, n: t === 'SIC' ? 1 : (q[t] || 1), lvl, sea: UN[t] && UN[t].kind === 'ship' ? (sea || undefined) : undefined });
        if (r.ok) { SFX.play('drum'); q[t] = 1; }
        rerender();
      });
    };
    openModal('Recruit', 'users', '', null, { kind: 'recruit', render, wide: true });
    render();
  }
  U.openRecruit = openRecruit;

  // ------------------------------------------------------------------ dynasty
  function succOrder(hid) { return R.succLine(S(), hid); }
  // Is the house one death from ending? level 2: an unmarried Caesar with no heir who may die next turn;
  // level 1: no heir yet (still safe), or an unmarried first heir who would rule alone (unmarried siblings leave the court)
  function lineDanger(hid) {
    const s = S(), h = s.houses[hid], c = h && s.chars[h.caesar]; if (!c || !c.alive) return null;
    const risk = R.deathThreshold((c.reign || 0) + 1), heirs = R.succLine(s, hid);
    if (!heirs.length && !c.spouse) return risk
      ? { level: 2, risk, who: c, title: 'Your line hangs on ' + c.name, text: c.name + ' has no heir and a ' + risk + '% chance of dying next turn. If that happens, House ' + h.name + ' falls. Marry now: ask every house, or marry a commoner (−20 approval).' }
      : { level: 1, risk, who: c, title: 'No heir yet', text: c.name + ' is safe next turn, but from the third turn of a reign a Caesar may die each turn. Marry soon so heirs are born.' };
    const h1 = heirs[0];
    if (risk >= 10 && h1 && !h1.spouse && R.canMarry(h1)) return { level: 1, risk, who: h1, title: 'Marry ' + h1.name + ' before Caesar dies', text: 'If ' + c.name + ' dies (' + risk + '% next turn), ' + h1.name + ' takes the throne and unmarried brothers and sisters leave the court. Married now, ' + h1.name + '\'s children are born the day of the succession.' };
    return null;
  }
  U.lineDanger = lineDanger;
  // every match one character could make with the CPU houses, best odds first (CPUs answer at once)
  function matchesFor(cid) {
    const s = S(), ch = s.chars[cid], hid = ch.house, out = [];
    const last = x => !R.charsOf(s, x.house, y => y.role === 'heir' && y !== x).length;
    for (const k of s.order) {
      const t = s.houses[k]; if (k === hid || !t.alive || t.ctrl === 'human') continue;
      let list = [];
      if (ch.gender === 'm') list = R.charsOf(s, k, x => R.canGive(x)).map(b => ({ bride: b, groom: ch, mover: b }));
      else {
        if (R.canHost(s, ch)) list = R.charsOf(s, k, R.canJoin).map(g => ({ bride: ch, groom: g, mover: g, home: 'bride' }));
        else if (R.canGive(ch)) list = list.concat(R.charsOf(s, k, x => x.gender === 'm' && R.canMarry(x)).map(g => ({ bride: ch, groom: g, mover: ch })));
      }
      for (const m of list) {
        m.to = k; m.odds = m.mover.house === hid ? 1 : last(m.mover) ? (AI.warmth(t.ctrl) ? AI.warmth(t.ctrl).only : 0) : (AI.warmth(t.ctrl) ? AI.warmth(t.ctrl).yes : 0.7);
        m.rank = R.rank(m.mover.type);
      }
      list = list.filter(m => m.odds > 0).sort((a, b) => b.odds - a.odds || b.rank - a.rank);
      if (list.length) out.push(list[0]);
    }
    return out.sort((a, b) => b.odds - a.odds || b.rank - a.rank);
  }
  async function askAll(cid) {
    const list = matchesFor(cid), hid = S().chars[cid].house;
    if (!list.length) { toast({ icon: 'ring', title: 'No match to ask for', text: 'No CPU house has an unmarried partner for ' + S().chars[cid].name + ' that it would give. Marry a commoner, or ask a human house through Diplomacy.' }); return; }
    for (const m of list) {
      const cmd = { type: 'propose', house: hid, to: m.to, kind: 'marriage', bride: m.bride.id, groom: m.groom.id }; if (m.home) cmd.home = 'bride';
      const r = await GM.act(cmd);
      if (r && r.ok && S().chars[cid].spouse) return;
    }
    if (!S().chars[cid].spouse) toast({ icon: 'ring', color: '#a5262c', title: 'Every house said no', text: 'Try again next turn, when children may have been born, or marry a commoner (−20 approval).' });
  }
  // ------------------------------------------------------------------ marriage proposals, spelled out
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
  function roleOf(s, c, viewer) {
    const own = c.house === viewer ? 'your ' : 'House ' + esc(s.houses[c.house].name) + '\'s ';
    if (c.role === 'caesar') return (c.house === viewer ? 'your ' : 'House ' + esc(s.houses[c.house].name) + '\'s ') + (c.gender === 'f' ? 'Empress' : 'Caesar');
    const i = R.succLine(s, c.house).indexOf(c);
    return own + (c.gender === 'f' ? 'daughter' : 'son') + (i >= 0 ? ', ' + (ORD[i] || (i + 1) + 'th') + ' in line' : '');
  }
  function marriageView(s, p, viewer) {
    const br = s.chars[p.bride], gr = s.chars[p.groom]; if (!br || !gr) return esc(R.describeProposal(s, p));
    const mover = p.home === 'bride' ? gr : br, home = p.home === 'bride' ? br.house : gr.house;
    const person = c => '<div class="mp type-' + c.type + '">' + crest(c.house) + '<div><b>' + esc(c.name) + '</b><small>' + roleOf(s, c, viewer) + '</small><span class="tchip">' + typeName(c.type) + '</span></div></div>';
    const W = [];
    if (mover.house === viewer) {
      const line = R.succLine(s, viewer), only = line.length === 1 && line[0] === mover;
      W.push('<b>' + esc(mover.name) + '</b> would leave your house for House ' + esc(s.houses[home].name) + (line[0] === mover ? ': your <b>first in line</b> to the throne' : '') + (only ? ', and your <b>only heir</b>. If your Caesar then dies, your house falls' : '') + '.');
    } else W.push('<b>' + esc(mover.name) + '</b> would leave House ' + esc(s.houses[mover.house].name) + ' and join ' + (home === viewer ? 'your house' : 'House ' + esc(s.houses[home].name)) + '.');
    for (const c of [br, gr]) if (c.house !== viewer && (c.type === 'insane' || c.type === 'stupid')) W.push('<b>' + esc(c.name) + '</b> is <b>' + typeName(c.type) + '</b>.');
    const no = R.childForbid(br.type, gr.type).filter(t => t === 'legendary' || t === 'revered' || t === 'competent');
    if (no.length) W.push('Their children can never be ' + no.map(typeName).join(' or ') + ' (a child\'s type is limited by both parents).');
    const warn = (mover.house === viewer && R.succLine(s, viewer)[0] === mover) || [br, gr].some(c => c.house !== viewer && (c.type === 'insane' || c.type === 'stupid'));
    return '<div class="mprop">' + person(br) + '<div class="mring">' + icon('ring') + '</div>' + person(gr) + '</div>' +
      '<div class="mnote' + (warn ? ' warn' : '') + '">' + W.join(' ') + ' Alliance: +3 approval to each house; they may not attack each other while the couple lives.</div>';
  }
  U.marriageView = marriageView;
  function personCard(c, actions) {
    const ti = R.TYPE_INFO[c.type];
    const role = c.role === 'caesar' ? 'Caesar' : c.role === 'spouse' ? (c.gender === 'f' ? 'Wife' : 'Husband') + (c.origin && c.origin !== c.house && S().houses[c.origin] ? ' · of House ' + S().houses[c.origin].name : c.origin === 'commoner' ? ' · commoner' : '') : c.role === 'watch' ? 'Imperial Watch' : (c.gender === 'f' ? 'Daughter' : 'Son');
    return '<div class="card type-' + c.type + '"><div class="person">' + medal(c.type) + '<div><b>' + esc(c.name) + '</b><div class="ctx">' + role + (c.spouse && c.role !== 'spouse' && S().chars[c.spouse] ? ' · married to ' + esc(S().chars[c.spouse].name) : '') + '</div><span class="tchip">' + ti.name + '</span></div></div>' +
      (actions ? '<div class="acts">' + actions + '</div>' : '') + '</div>';
  }
  function openDynasty() {
    const hid = viewer() || active();
    const render = () => {
      const s = S(), h = s.houses[hid], c = s.chars[h.caesar];
      const mine = canAct() && hid === active();
      let html = '';
      if (c) {
        const ti = R.TYPE_INFO[c.type], risk = R.deathThreshold((c.reign || 0) + 1);
        html += '<div class="card type-' + c.type + '" style="flex-direction:row;gap:16px;align-items:center;flex-wrap:wrap">' + medal(c.type) +
          '<div style="flex:1;min-width:200px"><h3 style="font-size:22px">' + esc(c.name) + '</h3><div class="ctx">' + (c.gender === 'f' ? 'Empress' : 'Caesar') + ' of House ' + esc(h.name) + ' · reign turn ' + c.reign + '</div><span class="tchip">' + ti.name + '</span></div>' +
          '<dl class="kv"><dt>Income</dt><dd>' + sign(ti.pct) + '%</dd><dt>Free upkeep</dt><dd>+' + ti.maint + '</dd><dt>Death risk next turn</dt><dd style="color:' + (risk >= 35 ? '#a5262c' : 'inherit') + '">' + risk + '%</dd></dl></div>';
        const dz = lineDanger(hid);
        if (dz) html += '<div class="card" style="margin-top:12px;border-color:' + (dz.level > 1 ? '#a5262c' : '#d79a3a') + ';background:' + (dz.level > 1 ? '#fbe9e6' : '#fdf3e2') + '"><h3 style="color:' + (dz.level > 1 ? '#a5262c' : '#8a5a12') + '">' + icon('skull') + esc(dz.title) + '</h3><div class="ctx">' + esc(dz.text) + '</div>' +
          (mine && dz.who.role === 'heir' ? '<div class="acts"><button class="btn pri" data-a="askall" data-c="' + dz.who.id + '">' + icon('ring') + 'Ask every house for ' + esc(dz.who.name) + '</button></div>' : '') + '</div>';
        if (c.spouse && s.chars[c.spouse]) html += '<h4 style="margin:14px 0 6px" class="sec">Spouse</h4>' + personCard(s.chars[c.spouse]);
        else {
          html += '<div class="card" style="margin-top:12px;border-color:#e3aaa3"><h3>' + icon('ring') + (c.gender === 'f' ? 'The Empress is unmarried' : 'Caesar is unmarried') + '</h3><div class="ctx">' + (c.gender === 'f' ? 'No children can be born until she marries. An unmarried son of another house can join her house in a marriage alliance, which binds the two houses in peace (+3 approval each); marrying a commoner costs −20 approval.' : 'No children can be born until Caesar marries. A marriage alliance binds two houses in peace (+3 approval each); marrying a commoner costs −20 approval.') + '</div>' +
            (mine ? '<div class="acts"><button class="btn pri" data-a="askall" data-c="' + c.id + '" title="Propose to every CPU house that has a match, likeliest first, until one says yes">' + icon('ring') + 'Ask every house</button><button class="btn" data-a="seek">' + icon('scroll') + (c.gender === 'f' ? 'Choose a husband' : 'Choose a bride') + '</button><button class="btn" data-a="commoner" data-c="' + c.id + '">' + icon('ring') + 'Marry a commoner <small>−20</small></button></div>' : '') + '</div>';
        }
      }
      const order = succOrder(hid);
      html += '<h4 style="margin:16px 0 6px" class="sec">' + icon('child') + 'Heirs in order of succession</h4>';
      if (!order.length) html += '<div class="ctx">No heirs. If Caesar dies the house falls.</div>';
      html += '<div class="grid2">';
      order.forEach((x, i) => {
        let a = '';
        if (mine) {
          if (R.canMarry(x)) a += '<button class="btn" data-a="commoner" data-c="' + x.id + '">' + icon('ring') + 'Commoner <small>−20</small></button>';
          if (R.canGive(x) || (x.gender === 'm' && !x.spouse)) a += '<button class="btn" data-a="offer" data-c="' + x.id + '">' + icon('scroll') + 'Alliance</button>';
          if (!x.spouse && R.canMarry(x) && i === 0) a += '<button class="btn" data-a="askall" data-c="' + x.id + '" title="Propose to every CPU house that has a match, likeliest first">' + icon('ring') + 'Ask all</button>';
          if (!x.spouse) a += '<button class="btn" data-a="watch" data-c="' + x.id + '">' + icon('tower') + 'To the Watch</button>';
          if (h.religion === 'baal') a += '<button class="btn danger" data-a="sacrifice" data-c="' + x.id + '">' + icon('fire') + 'Sacrifice</button>';
        }
        html += personCard(x, a).replace('<div class="card', '<div data-ord="' + (i + 1) + '" class="card');
      });
      html += '</div>';
      const others = R.charsOf(s, hid, x => x.role === 'spouse' && (!c || x.id !== c.spouse));
      if (others.length) html += '<h4 style="margin:16px 0 6px" class="sec">In-laws</h4><div class="grid2">' + others.map(x => personCard(x)).join('') + '</div>';
      const watch = Object.values(s.chars).filter(x => x.alive && x.role === 'watch' && x.house === hid);
      if (watch.length) html += '<h4 style="margin:16px 0 6px" class="sec">' + icon('tower') + 'Serving in the Imperial Watch</h4><div class="grid2">' + watch.map(x => personCard(x)).join('') + '</div>';
      const past = Object.values(s.chars).filter(x => x.house === hid && x.role === 'dead').sort((a, b) => (a.died || 0) - (b.died || 0));
      if (past.length) html += '<h4 style="margin:16px 0 6px" class="sec">' + icon('skull') + 'Past Caesars</h4><div class="lin">' + past.map(x => '<span>' + esc(x.name) + ' · ' + typeName(x.type) + ' · †R' + x.died + (x.cause === 'assassinated' ? ' (murdered)' : '') + '</span>').join('') + '</div>';
      // religion
      html += '<h4 style="margin:18px 0 6px" class="sec">' + icon('temple') + 'Faith</h4><div class="grid2">';
      for (const k in R.RELIGIONS) {
        const rg = R.RELIGIONS[k], cur = h.religion === k;
        html += '<div class="card"' + (cur ? ' style="border-color:var(--gold);box-shadow:0 0 0 2px var(--gold2)"' : '') + '><h3>' + icon(IC.REL_ICON[k]) + rg.name + '</h3><div class="ctx">' + esc(rg.text) + '</div>' +
          (cur ? '<span class="tag gold">Your faith</span>' : mine ? '<button class="btn" data-a="convert" data-r="' + k + '"' + (h.denarii < R.convertCost ? ' disabled' : '') + '>Convert <small>' + R.convertCost + '</small></button>' : '') + '</div>';
      }
      html += '</div><h4 style="margin:18px 0 6px" class="sec">' + icon('info') + 'Character types</h4><table class="tbl"><tr><th>Type</th><th>Income</th><th>Free upkeep</th><th>Approval as Caesar</th></tr>' +
        R.TYPES.slice().reverse().map(t => '<tr><td>' + medal(t, true) + ' ' + typeName(t) + '</td><td>' + sign(R.TYPE_INFO[t].pct) + '%</td><td>+' + R.TYPE_INFO[t].maint + '</td><td>' + sign(R.TYPE_INFO[t].appr) + '</td></tr>').join('') + '</table>';
      $('modalBody').innerHTML = html;
      const B = $('modalBody');
      B.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
        const a = b.dataset.a, cid = b.dataset.c;
        if (a === 'seek' || a === 'offer') { openDiplomacy({ marry: cid || (c && c.id) }); return; }
        if (a === 'askall') { b.disabled = true; await askAll(cid); if (modal && modal.kind === 'dynasty') openDynasty(); return; }
        if (a === 'commoner') { if (await confirmBox('Marry a commoner', 'The people resent it: approval −20. Children are born at once if this is Caesar.', 'Marry', 'ring')) { const r = await act({ type: 'marryCommoner', house: hid, char: cid }); if (r.ok) SFX.play('bell'); } openDynasty(); return; }
        if (a === 'watch') { if (await confirmBox('Join the Imperial Watch', 'This heir leaves the succession for good and brings a unit of Cataphracts to Noricum.', 'Send', 'tower')) await act({ type: 'watch', house: hid, char: cid }); openDynasty(); return; }
        if (a === 'sacrifice') { if (await confirmBox('Sacrifice to Baal-Hammon', 'The child dies; a War Elephant joins you. Approval −5.', 'Sacrifice', 'fire')) { const r = await act({ type: 'sacrifice', house: hid, char: cid }); if (r.ok) SFX.play('fire'); } openDynasty(); return; }
        if (a === 'convert') { if (await confirmBox('Convert', 'Adopt ' + R.RELIGIONS[b.dataset.r].name + ' for ' + R.convertCost + ' denarii?', 'Convert', 'temple')) await act({ type: 'convert', house: hid, religion: b.dataset.r }); openDynasty(); return; }
      });
    };
    openModal('House ' + S().houses[hid].name, 'crown', '', null, { kind: 'dynasty', render, wide: true });
    render();
  }
  U.openDynasty = openDynasty;

  // ------------------------------------------------------------------ diplomacy
  function relation(a, b) {
    const s = S(), ha = s.houses[a], hb = s.houses[b], out = [];
    if (ha.liege === b) out.push('<span class="tag gold">' + icon('crown') + 'Your emperor</span>');
    if (hb.liege === a) out.push('<span class="tag gold">' + icon('crown') + 'Your governor</span>');
    if (ha.liege && ha.liege === hb.liege) out.push('<span class="tag">Fellow governor</span>');
    if (R.marriedAllies(s, a, b)) out.push('<span class="tag green">' + icon('ring') + 'Married</span>');
    if (R.truce(s, a, b)) out.push('<span class="tag blue">' + icon('hand') + 'Truce</span>');
    if (!out.length) out.push('<span class="tag red">' + icon('swords') + 'At war</span>');
    return out.join('');
  }
  function openDiplomacy(opt) {
    opt = opt || {};
    const hid = viewer() || active();
    let form = opt.marry ? { to: null, kind: 'marriage', mine: opt.marry } : null;
    const render = () => {
      const s = S(), h = s.houses[hid], mine = canAct() && hid === active();
      const responder = GM.canRespond ? GM.canRespond(hid) : mine;
      let html = '';
      // pending
      const pend = R.pendingFor(s, hid);
      if (pend.length) {
        html += '<h4 class="sec" style="margin:0 0 8px">' + icon('scroll') + 'Envoys await your answer</h4><div style="display:flex;flex-direction:column;gap:6px;margin-bottom:16px">';
        for (const p of pend) html += '<div class="prop">' + crest(p.from) + (p.kind === 'marriage' ? '<div class="pm"><p><b>House ' + esc(s.houses[p.from].name) + '</b> proposes a marriage:</p>' + marriageView(s, p, hid) + '</div>' : '<p>' + esc(R.describeProposal(s, p)) + '.</p>') + (responder ? '<button class="btn pri" data-yes="' + p.id + '">' + icon('check') + 'Accept</button><button class="btn" data-no="' + p.id + '">' + icon('close') + 'Decline</button>' : '') + '</div>';
        html += '</div>';
      }
      const outp = s.proposals.filter(p => p.from === hid);
      if (outp.length) html += '<div class="ctx" style="margin-bottom:12px">Awaiting reply: ' + outp.map(p => esc(R.describeProposal(s, p))).join('; ') + '</div>';
      // empire status
      const v = R.victoryStatus(s);
      html += '<div class="card" style="margin-bottom:14px;flex-direction:row;align-items:center;gap:14px;flex-wrap:wrap"><span style="color:var(--gold)">' + icon('laurel', '') + '</span><div style="flex:1;min-width:220px"><b>Path to victory</b><div class="ctx">' +
        (v.unified ? 'The Empire is united under House ' + esc(s.houses[v.emperor].name) + '. ' + v.unsettled.length + ' territories still need a city.' : 'Every surviving house must swear to one emperor, and every territory (except the frontier lands and Noricum) must hold a city of that bloc.') +
        '</div></div><button class="btn" data-a="showUnsettled">' + icon('eye') + 'Show unsettled (' + v.unsettled.length + ')</button></div>';
      // houses
      html += '<div class="grid2">';
      const houses = R.HOUSES.map(x => s.houses[x.id]).filter(x => !x.skipped && x.id !== hid);
      for (const o of houses) {
        const c = s.chars[o.caesar];
        const terr = R.ownedRegions(s, o.id).length, cities = R.citiesOf(s, o.id).length, army = R.unitsOf(s, o.id, u => u.type !== 'SIC' && !u.watch).length;
        html += '<div class="hcard' + (o.alive ? '' : ' out') + '" style="--hc:' + o.color + '"><div class="row">' + crest(o.id, '') + '<div><h3>House ' + esc(o.name) + '</h3><div class="ctx">' + (o.ctrl === 'human' ? (o.playerName ? esc(o.playerName) : 'Human') : 'CPU · ' + o.ctrl) + (o.alive ? '' : ' · fallen') + '</div></div></div>';
        if (o.alive) {
          html += '<div class="tags">' + relation(hid, o.id) + (o.liege && o.liege !== hid ? '<span class="tag">Sworn to ' + esc(hname(o.liege)) + '</span>' : '') + '</div>';
          html += '<div class="lin"><span>' + icon('flag') + terr + '</span><span>' + icon('city') + cities + '</span><span>' + icon('helmet') + army + '</span><span>' + icon('coin') + o.denarii + '</span><span>' + icon('laurel') + o.approval + '</span>' + (c ? '<span>' + esc(c.name) + ' · ' + typeName(c.type) + (c.spouse ? '' : ' · unmarried') + '</span>' : '') + '</div>';
          if (mine) {
            const a = [];
            if (!R.truce(s, hid, o.id) && !R.bound(s, hid, o.id)) a.push(['truce', 'hand', 'Truce']);
            if (R.truce(s, hid, o.id)) a.push(['war', 'swords', 'Break truce']);
            a.push(['marriage', 'ring', 'Marriage']);
            a.push(['loan', 'coin', 'Ask loan']);
            a.push(['gift', 'coin', 'Gift']);
            if (!h.liege || h.liege !== o.id) { if (R.canSwear(s, hid, o.id).ok) { a.push(['swear', 'crown', 'Swear fealty']); a.push(['fealtyOffer', 'crown', 'Sell fealty']); } }
            if (!h.liege && o.liege !== hid) a.push(['fealtyDemand', 'crown', 'Demand fealty']);
            if (o.liege === hid) a.push(['tribute', 'scales', 'Tribute']);
            html += '<div class="acts">' + a.map(x => '<button class="btn" data-k="' + x[0] + '" data-to="' + o.id + '">' + icon(x[1]) + x[2] + '</button>').join('') + '</div>';
            if (form && form.to === o.id) html += diploForm(o.id);
          }
        }
        html += '</div>';
      }
      html += '</div>';
      // marriage wizard when the target house is not chosen yet
      if (mine && form && form.kind === 'marriage' && !form.to) html = '<div class="card" style="margin-bottom:14px;border-color:var(--gold)"><b>' + icon('ring') + ' Choose a house for the marriage alliance below.</b></div>' + html;
      // foreign peoples
      html += '<h4 class="sec" style="margin:18px 0 8px">' + icon('axe') + 'Foreign peoples</h4><div class="ctx" style="margin-bottom:8px">Swearing to a foreign people keeps their raiders off your holdings, but every turn you must hand over as many units as you hold cities, or the oath breaks. Your units then fight with them.</div><div class="acts">';
      for (const f of R.FOREIGN) html += '<button class="btn" data-fs="' + f + '"' + (!mine || !R.canSwear(s, hid, f).ok ? ' disabled' : '') + '>' + crest(f) + (h.liege === f ? 'Sworn to the ' : 'Swear to the ') + R.FACTIONS[f].name + '</button>';
      html += '</div>';
      $('modalBody').innerHTML = html;
      const B = $('modalBody');
      B.querySelectorAll('[data-yes],[data-no]').forEach(b => b.onclick = async () => { const yes = !!b.dataset.yes; const r = await act({ type: 'respond', house: hid, pid: b.dataset.yes || b.dataset.no, accept: yes }); if (r.ok) SFX.play(yes ? 'bell' : 'click'); rerender(); });
      B.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => {
        const k = b.dataset.k, to = b.dataset.to;
        if (k === 'truce') { const r = await act({ type: 'propose', house: hid, to, kind: 'truce' }); if (r.ok) SFX.play('bell'); rerender(); return; }
        if (k === 'war') { if (await confirmBox('Break the truce', 'Renounce the truce with House ' + s.houses[to].name + '? Your armies may then attack each other.', 'Break it', 'swords')) await act({ type: 'war', house: hid, to }); openDiplomacy(); return; }
        if (k === 'swear') { if (await confirmBox('Swear fealty', 'Become a governor of House ' + s.houses[to].name + '. You gain +10% income, they cover some upkeep, and you pay tribute. You may only leave by swearing to someone else.', 'Swear', 'crown')) { const r = await act({ type: 'swear', house: hid, to }); if (r.ok) SFX.play('fanfare'); } openDiplomacy(); return; }
        form = { to, kind: k, mine: form && form.mine }; rerender();
      });
      B.querySelectorAll('[data-fs]').forEach(b => b.onclick = async () => { const f = b.dataset.fs; if (await confirmBox('Swear to the ' + R.FACTIONS[f].name, 'Each turn you must send them as many units as you hold cities, or the oath breaks.', 'Swear', 'axe')) await act({ type: 'swear', house: hid, to: f }); openDiplomacy(); });
      // spell out the chosen match under the list: who, whose, what type, who leaves home
      const pairSel = B.querySelector('.form select[name="pair"]'), prev = B.querySelector('.form .mprev');
      if (pairSel && prev) { const show = () => { const v = pairSel.value.split('>'); prev.innerHTML = marriageView(S(), { bride: v[0], groom: v[1], home: v[2] === 'b' ? 'bride' : null }, hid); }; pairSel.onchange = show; show(); }
      const sendBtn = B.querySelector('[data-send]');
      if (sendBtn) sendBtn.onclick = async () => {
        const F = B.querySelector('.form'); const val = n => { const e = F.querySelector('[name="' + n + '"]'); return e ? e.value : undefined; };
        const to = form.to, k = form.kind; let cmd;
        if (k === 'marriage') { const pair = (val('pair') || '').split('>'); cmd = { type: 'propose', house: hid, to, kind: 'marriage', bride: pair[0], groom: pair[1] }; if (pair[2] === 'b') cmd.home = 'bride'; }
        else if (k === 'loan' || k === 'fealtyOffer' || k === 'fealtyDemand') cmd = { type: 'propose', house: hid, to, kind: k, amount: +val('amount') || 0 };
        else if (k === 'gift') cmd = { type: 'gift', house: hid, to, amount: +val('amount') || 0 };
        else if (k === 'tribute') cmd = { type: 'vassalTax', house: hid, gov: to, level: val('level'), amount: +val('amount') || 0 };
        const r = await act(cmd);
        if (r.ok) { SFX.play('bell'); form = null; toast({ icon: 'scroll', title: k === 'gift' ? 'Denarii sent' : k === 'tribute' ? 'Tribute set' : 'Envoy sent', text: k === 'gift' || k === 'tribute' ? '' : 'Awaiting an answer from House ' + s.houses[to].name + '.', color: '#64173f' }); }
        rerender();
      };
      const cx = B.querySelector('[data-cancel]'); if (cx) cx.onclick = () => { form = null; rerender(); };
      const su = B.querySelector('[data-a="showUnsettled"]');
      if (su) su.onclick = () => { const v = R.victoryStatus(S()); const hm = {}; v.unsettled.forEach(r => hm[r] = 'unsettled'); closeModal(); setSel(null); BD.setHighlights(hm, true); BD.home(); toast({ icon: 'laurel', title: v.unsettled.length + ' territories need a city', text: 'Highlighted in gold. Click anywhere to clear.', color: '#b0852c' }); };
    };
    function diploForm(to) {
      const s = S(), k = form.kind;
      let f = '<div class="form">';
      if (k === 'marriage') {
        const myD = R.charsOf(s, hid, x => R.canGive(x)), myS = R.charsOf(s, hid, x => x.gender === 'm' && R.canMarry(x));
        const thD = R.charsOf(s, to, x => R.canGive(x)), thS = R.charsOf(s, to, x => x.gender === 'm' && R.canMarry(x));
        const pairs = []; // [bride, groom, joins]: joins = the groom moves to the bride's house
        for (const d of thD) for (const g of myS) pairs.push([d, g, false]);
        for (const d of myD) for (const g of thS) pairs.push([d, g, false]);
        // an Empress or a daughter first in line may take a son into her own house instead
        const myW = R.charsOf(s, hid, x => R.canHost(s, x)), thW = R.charsOf(s, to, x => R.canHost(s, x));
        for (const w of myW) for (const g of R.charsOf(s, to, R.canJoin)) pairs.push([w, g, true]);
        for (const w of thW) for (const g of R.charsOf(s, hid, R.canJoin)) pairs.push([w, g, true]);
        // the partner who would leave home: a CPU house will not part with its last heir
        const lastHeir = d => !R.charsOf(s, d.house, x => x.role === 'heir' && x !== d).length;
        const mover = p => p[2] ? p[1] : p[0];
        const sure = p => mover(p).house === hid || !lastHeir(mover(p));
        const isMine = p => p[1].id === form.mine || p[0].id === form.mine;
        // best first: their spare child comes to you; then your spare child goes to them; then their only heir; last, your own first heir leaving home
        const myFirst = (R.succLine(s, hid)[0] || {}).id;
        const cost = p => { const m = mover(p); return m.house === hid ? (m.id === myFirst ? 3 : 1) : lastHeir(m) ? 2 : 0; };
        pairs.sort((a, b) => isMine(b) - isMine(a) || cost(a) - cost(b) || (b[0].role === 'caesar' || b[1].role === 'caesar') - (a[0].role === 'caesar' || a[1].role === 'caesar'));
        const anyBride = R.HOUSES.some(x => R.charsOf(s, x.id, c => R.canGive(c) || R.canHost(s, c)).length);
        const who = (c, tag) => esc(c.name) + ' (' + roleOf(s, c, hid) + ' · ' + typeName(c.type) + (tag ? ' · only heir' : '') + ')';
        if (!pairs.length) f += '<span class="ctx">' + (anyBride ? 'No possible match: a daughter weds an unmarried son or Caesar, or an Empress or a daughter first in line takes an unmarried son into her house.' : 'No house has an unmarried daughter yet. Children are born once a Caesar marries, so until then the only match is a commoner (Dynasty panel, −20 approval).') + '</span>';
        else f += '<select name="pair">' + pairs.map(p => '<option value="' + p[0].id + '>' + p[1].id + (p[2] ? '>b' : '') + '">' + (p[2] ? who(p[1], !sure(p)) + ' joins ' + who(p[0], false) + '\'s house' : who(p[0], !sure(p)) + ' weds ' + who(p[1], false)) + '</option>').join('') + '</select><div class="mprev"></div>' +
          (pairs.some(p => !sure(p)) && s.houses[to].ctrl !== 'human' ? '<div class="ctx">' + (AI.warmth(s.houses[to].ctrl) ? (s.houses[to].ctrl === 'easy' ? 'An Easy' : 'A Normal') + ' CPU house seldom gives away its only heir, but may.' : 'A Hard CPU house will not give away its only heir.') + '</div>' : '');
        if (pairs.length) f += '<button class="btn pri" data-send>' + icon('ring') + 'Propose</button>';
      } else if (k === 'tribute') {
        const g = s.houses[to];
        f += '<select name="level">' + Object.keys(R.VASSAL_TAX).map(l => '<option value="' + l + '"' + (g.vassalTax === l ? ' selected' : '') + '>' + (l === 'stimulus' ? 'Stimulus (you pay them)' : l[0].toUpperCase() + l.slice(1) + ' · ' + R.VASSAL_TAX[l] + ' per city') + '</option>').join('') + '</select><input type="number" name="amount" min="0" value="' + (g.stimulus || 5) + '" title="Stimulus amount"><button class="btn pri" data-send>Set</button>';
      } else {
        const lbl = { loan: 'Denarii to borrow', gift: 'Denarii to give', fealtyOffer: 'Price of your oath', fealtyDemand: 'Denarii you offer' }[k];
        f += '<label class="ctx">' + lbl + ' <input type="number" name="amount" min="0" value="' + (k === 'fealtyOffer' || k === 'fealtyDemand' ? 0 : 10) + '"></label><button class="btn pri" data-send>' + icon('scroll') + (k === 'gift' ? 'Send' : 'Propose') + '</button>';
      }
      return f + '<button class="btn" data-cancel>Cancel</button></div>';
    }
    openModal('Diplomacy', 'scroll', '', null, { kind: 'diplo', render, wide: true });
    render();
  }
  U.openDiplomacy = openDiplomacy;

  // ------------------------------------------------------------------ Imperial Watch & invasions
  function openWatch() {
    const render = () => {
      const s = S(), hid = viewer() || active(), mine = canAct() && hid === active();
      const W = s.watch, cmd = W.commander && s.chars[W.commander] && s.chars[W.commander].alive ? s.chars[W.commander] : null;
      const units = Object.values(s.units).filter(u => u.loc === 'noricum' && u.type !== 'SIC' && !R.FOREIGN.includes(u.owner));
      const byO = {}; units.forEach(u => { (byO[u.owner] = byO[u.owner] || []).push(u); });
      let html = '<div class="grid2"><div class="card"><h3>' + icon('tower') + 'The Imperial Watch at Noricum</h3><div class="bigstat">' + units.length + ' <span class="ctx" style="font:600 14px var(--sans)">defenders</span></div>';
      html += Object.keys(byO).map(o => '<div class="tipline">' + crest(o) + ' ' + esc(hname(o, true)) + ': ' + byO[o].length + '</div>').join('') || '<div class="ctx">The passes are unguarded.</div>';
      html += '<div class="ctx" style="margin-top:6px">All houses may deploy land troops here. They never leave, cost no upkeep, and their deaths cost no approval.</div></div>';
      html += '<div class="card"><h3>' + icon('crown') + 'Commander</h3>' + (cmd ? '<div class="person">' + medal(cmd.type) + '<div><b>' + esc(cmd.name) + '</b><div class="ctx">of House ' + esc(s.houses[cmd.house] ? s.houses[cmd.house].name : cmd.house) + ' · ' + W.cmdTurns + ' rounds in command</div></div></div><div class="ctx">Defence ' + sign(R.watchDefMod(s)) + ' for the Watch' + (cmd.type === 'legendary' ? ' · raises 2 Limitanei each round' : cmd.type === 'revered' ? ' · raises 1 Limitanei each round' : '') + ' · death risk next round ' + R.deathThreshold(W.cmdTurns + 1) + '%</div>' : '<div class="ctx">No commander. Send an unmarried heir (with a unit of Cataphracts) from the Dynasty screen. Competent or better: +10 defence; Lazy 0; Stupid −10; Insane −20.</div>') + '</div></div>';
      // horde
      html += '<h4 class="sec" style="margin:16px 0 8px">' + icon('horse') + 'The Huns</h4>';
      if (s.horde.length) html += s.horde.map(x => '<div class="prop">' + crest('huns') + '<p><b>Strikes Noricum at the end of round ' + x.arrive + '</b>: ' + x.groups.map(g => g.size + ' Huns + 1 Steppe King').join(' · ') + (x.extra ? ' · ' + x.extra + ' tributary warriors' : '') + '</p></div>').join('');
      else html += '<div class="ctx">' + (s.round < 3 ? 'From the end of round 3, a Hun horde gathers every round and strikes the following round.' : 'No horde is gathering right now.') + '</div>';
      html += '<table class="tbl" style="margin-top:8px"><tr><th>From round</th><th>Groups</th><th>Each group</th></tr><tr><td>3</td><td>1</td><td rowspan="4">Roll: 1–19 → 1 · 20–50 → 2 · 51–74 → 3 · 75–89 → 5 · 90–100 → 10 Huns (50/50), plus a Steppe King (80/80)</td></tr><tr><td>6</td><td>2</td></tr><tr><td>9</td><td>3</td></tr><tr><td>12+</td><td>4</td></tr></table>';
      // invasions
      html += '<h4 class="sec" style="margin:16px 0 8px">' + icon('axe') + 'Invasions (rolled each round from round 3)</h4><div class="bars" style="gap:6px">';
      const inv = [['franks', 24, 'Franks strike Belgica'], ['goths', 26, 'Goths strike Thracia'], ['persians', 25, 'Persians strike Syria'], ['picts', 14, 'Picts strike Britannia'], [null, 6, 'Quiet year'], ['all', 5, 'All four at once']];
      for (const [f, p, t] of inv) html += '<div class="b" style="--c:' + (f && f !== 'all' ? hcol(f) : f === 'all' ? '#a5262c' : '#8b7b66') + '"><span style="width:34px">' + p + '%</span><i style="width:' + p * 4 + 'px"></i>' + t + '</div>';
      html += '</div><div class="ctx" style="margin-top:6px">Each invasion is 5 warbands (50/50), plus any units sworn houses have sent them. Survivors march on the richest city they can reach, sack it (output halved, owner −20 approval) and go home with the plunder. Persians spare Zoroastrians.</div>';
      const raiders = {}; Object.values(s.units).filter(u => R.FOREIGN.includes(u.owner)).forEach(u => { const k = u.owner + '@' + u.loc; raiders[k] = (raiders[k] || 0) + 1; });
      if (Object.keys(raiders).length) html += '<h4 class="sec" style="margin:14px 0 6px">Raiders in the Empire</h4><div class="acts">' + Object.keys(raiders).map(k => { const [f, l] = k.split('@'); return '<button class="btn" data-go="' + l + '">' + crest(f) + raiders[k] + ' ' + esc(R.FACTIONS[f].name) + ' · ' + esc(R.reg(l).name) + '</button>'; }).join('') + '</div>';
      if (mine) html += '<div class="row" style="margin-top:16px"><button class="btn pri" data-a="rec">' + icon('users') + 'Send troops to Noricum</button><button class="btn" data-a="heir">' + icon('crown') + 'Send an heir to command</button></div>';
      $('modalBody').innerHTML = html;
      const B = $('modalBody');
      B.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { closeModal(); BD.focus(b.dataset.go); setSel(b.dataset.go); });
      const r = B.querySelector('[data-a="rec"]'); if (r) r.onclick = () => openRecruit('noricum');
      const hh = B.querySelector('[data-a="heir"]'); if (hh) hh.onclick = () => openDynasty();
    };
    openModal('Imperial Watch & Invasions', 'tower', '', null, { kind: 'watch', render, wide: true });
    render();
  }

  // ------------------------------------------------------------------ battles
  function stripFor(B, side) {
    const s = S();
    const dead = deadSet(B);
    const ids = side === 'a' ? B.attUnits : B.defUnits;
    return ids.map(id => { const ro = B.roster[id]; if (!ro) return ''; const t = UN[ro.type]; const gone = dead.has(id) || (B.status !== 'done' && !s.units[id]);
      return '<div class="bu' + (gone ? ' dead' : '') + '" data-bu="' + id + '"><span class="g" style="background:' + hcol(ro.owner) + '">' + glyph(ro.type) + '</span>' + esc(t.name) + '<span class="st">' + t.atk + '/' + t.def + '</span></div>'; }).join('');
  }
  function deadSet(B) { const d = new Set(); for (const rd of B.rounds) for (const du of rd) { if (du.deadA) d.add(du.a); if (du.deadD) d.add(du.d); } return d; }
  function duelHtml(B, du) {
    const nm = id => { const ro = B.roster[id]; return ro ? '<span class="g" style="display:inline-grid;place-items:center;width:20px;height:20px;border-radius:5px;color:#fff;background:' + hcol(ro.owner) + '">' + glyph(ro.type) + '</span>' + UN[ro.type].short : '?'; };
    return '<div class="duel">' + du.ev.map(e => {
      // each die shows its roll and the number it had to meet: the striker's Attack, then the target's Defence
      const die = (r, need, ok, tip) => '<span class="die ' + (ok ? 'ok' : 'no') + '" title="' + tip + '">' + r + '<small>≤' + need + '</small></span>';
      let x = nm(e.a) + (e.counter ? ' <i>counter</i>' : '') + ' ' + icon('swords') + die(e.r1, e.need, e.hit, 'Strike: hits on a roll of ' + e.need + ' or lower (its Attack)');
      if (e.hit) x += ' <span style="opacity:.5">→</span> ' + nm(e.d) + ' ' + icon('shield') + die(e.r2, e.needB, e.block, 'Block: blocks on a roll of ' + e.needB + ' or lower (its Defence)') + (e.block ? ' <i>blocked</i>' : ' <b style="color:#a5262c">' + icon('skull') + 'falls</b>');
      else x += ' <i>misses</i>';
      return '<span style="display:inline-flex;align-items:center;gap:3px">' + x + '</span>';
    }).join('<span style="opacity:.4">│</span>') + '</div>';
  }
  function battleHtml(B, live) {
    const s = S(), rn = R.reg(B.region).name;
    const att = B.att, defs = B.defOwners;
    let res = '';
    if (B.status === 'done') {
      const won = B.result === 'att';
      res = '<div class="result" style="color:' + (won ? '#2b7a4b' : B.result === 'retreat' ? '#8b7b66' : '#a5262c') + '">' + (won ? 'Victory for ' + esc(hname(att)) : B.result === 'retreat' ? esc(hname(att)) + ' retreats' : esc(defs.map(o => hname(o)).join(' & ')) + ' hold' + (defs.length > 1 || (!S().houses[defs[0]] && /s$/.test(hname(defs[0]))) ? '' : 's')) + '</div>';
    }
    let html = res + '<div class="bf"><div class="side"><h3>' + crest(att) + esc(hname(att)) + ' <span class="ctx">attacks</span></h3>' + stripFor(B, 'a') + '</div><div class="vs">VS</div><div class="side"><h3>' + defs.map(o => crest(o)).join('') + esc(defs.map(o => hname(o)).join(' & ') || '—') + '</h3>' + stripFor(B, 'd') + '</div></div>';
    if (live && B.status !== 'done') {
      const A = B.attUnits.filter(id => s.units[id]).map(id => s.units[id].type), D = B.defUnits.filter(id => s.units[id]).map(id => s.units[id]);
      const p = AI.simWin(s, att, A, D, B.region, 200);
      html += '<div style="margin:14px 0 6px" class="row"><b>Chance of victory if you fight on: ' + Math.round(p * 100) + '%</b></div><div class="oddsbar"><i style="width:' + Math.round(p * 100) + '%"></i></div>';
      html += '<div class="row" style="margin-top:12px"><button class="btn pri" id="bRound">' + icon('dice') + 'Fight a round</button><button class="btn" id="bAuto">' + icon('ff') + 'Fight to the end</button>' + (B.noRetreat ? '<span class="ctx">No retreat possible</span>' : '<button class="btn" id="bRet">' + icon('retreat') + 'Retreat</button>') + '</div>';
    }
    html += '<div class="ctx" style="margin-top:12px">Each round, units pair off. The attacking side rolls against its <b>Attack</b> in every roll, the defending side against its <b>Defence</b>. A strike hits on a roll at or under that number, then the target blocks on a roll at or under its own. If the strike fails, the target strikes back; a unit that falls strikes back once.</div>';
    const rounds = live ? B.rounds.slice(-1) : B.rounds;
    if (rounds.length) html += '<div id="duels">' + rounds.map((rd, i) => '<div class="ctx" style="font-weight:800;margin-top:4px">Round ' + (live ? B.rounds.length : i + 1) + '</div>' + rd.map(du => duelHtml(B, du)).join('')).join('') + '</div>';
    return html;
  }
  let liveBattle = null;
  U.showBattle = function () {
    const s = S(), B = s.battle;
    if (!B) return;
    liveBattle = B.id;
    if (root.IMP_SCENES) root.IMP_SCENES.ensureLive();
    const render = () => {
      const s = S();
      const B = s.battle && s.battle.id === liveBattle ? s.battle : (s.lastBattle && s.lastBattle.id === liveBattle ? s.lastBattle : null);
      if (!B) { closeModal(); return; }
      $('modalTitle').textContent = 'Battle of ' + R.reg(B.region).name;
      $('modalBody').innerHTML = battleHtml(B, true);
      const done = B.status === 'done';
      modal.sticky = !done; $('modalX').classList.toggle('hidden', !done);
      if (done) {
        $('modalBody').insertAdjacentHTML('beforeend', '<div class="row" style="margin-top:14px"><button class="btn pri" id="bDone">' + icon('check') + 'Continue</button></div>');
        $('bDone').onclick = () => { liveBattle = null; closeModal(); };
        return;
      }
      const h = B.att;
      const go = async type => { $('modalBody').querySelectorAll('button').forEach(b => b.disabled = true); const r = await act({ type, house: h }); if (r.ok) SFX.play(type === 'battleRetreat' ? 'drum' : 'clash'); render(); const d = $('duels'); if (d) d.scrollTop = 1e6; };
      $('bRound').onclick = () => go('battleRound');
      $('bAuto').onclick = () => go('battleAuto');
      const rt = $('bRet'); if (rt) rt.onclick = () => go('battleRetreat');
    };
    openModal('Battle', 'swords', '', null, { kind: 'battle', render, sticky: true, wide: true, dock: true, onClose: () => { liveBattle = null; if (root.IMP_SCENES) root.IMP_SCENES.endLive(); } });
    render();
  };
  function openBattleReport(bid) {
    const s = S(); const B = (s.battles || []).find(b => b.id === bid) || (s.lastBattle && s.lastBattle.id === bid ? s.lastBattle : null);
    if (!B) { toast({ icon: 'info', title: 'Report lost', text: 'Only the last dozen battles are kept in the archive.' }); return; }
    openModal('Battle of ' + R.reg(B.region).name + ' · round ' + B.round0, 'swords', battleHtml(B, false), null, { kind: 'report', wide: true });
    BD.focus(B.region);
  }
  U.openBattleReport = openBattleReport;

  // ------------------------------------------------------------------ chronicle
  function visibleEntry(e) {
    if (e.private && !GM.allSpies && e.private !== viewer()) return false;
    if (chronFilter === 'big') return !!(e.big || e.roundEnd);
    if (chronFilter === 'war') return !!(e.battle || /swords|axe|horse|fire|skull|dagger/.test(e.i));
    if (chronFilter === 'mine') return e.h === viewer();
    return true;
  }
  function chronEntry(e) {
    const s = S();
    if (e.turnStart) { const h = s.houses[e.h]; return '<div class="ce minor" data-n="' + e.n + '" style="border-left-color:' + (h ? h.color : '#999') + ';padding:2px 6px">' + crest(e.h) + '<span style="align-self:center;font-weight:700;color:' + (h ? h.color : '#777') + '">' + esc(h ? h.name : '') + '</span></div>'; }
    if (e.roundEnd) return '<div class="rsep">' + esc('End of round ' + e.r + ' · the board acts') + '</div>';
    const col = e.h && s.houses[e.h] ? s.houses[e.h].color : e.faction && R.FACTIONS[e.faction] ? R.FACTIONS[e.faction].color : '#8b7b66';
    return '<div class="ce' + (e.big ? ' maj' : '') + (e.minor ? ' minor' : '') + '" data-n="' + e.n + '"' + (e.region || e.battle ? ' style="cursor:pointer"' : '') + '><span class="ci" style="background:' + col + '">' + icon(e.i || 'scroll') + '</span><div>' + esc(e.t) + (e.battle ? '<div class="cv">' + icon('eye') + 'Battle report</div>' : '') + '</div></div>';
  }
  function chronicle(full) {
    const s = S(), list = $('chronList');
    if (chronViewer !== viewer()) { full = true; chronViewer = viewer(); }
    if (full) { list.innerHTML = ''; chronLast = 0; chronRound = -1; }
    const ents = s.log.filter(e => e.n > chronLast);
    if (!ents.length) return;
    const start = full ? Math.max(0, ents.length - 350) : 0;
    let html = '';
    for (let i = start; i < ents.length; i++) {
      const e = ents[i];
      if (!visibleEntry(e)) continue;
      if (e.r !== chronRound && !e.roundEnd) { html += '<div class="rsep">ROUND ' + e.r + '</div>'; chronRound = e.r; }
      html += chronEntry(e);
    }
    chronLast = ents[ents.length - 1].n;
    list.insertAdjacentHTML('beforeend', html);
    while (list.children.length > 700) list.firstChild.remove();
    if (full) chronStick = true;
    if (chronStick) list.scrollTop = list.scrollHeight;
  }
  U.chronicleReset = () => { chronLast = 0; chronicle(true); };

  // ------------------------------------------------------------------ refresh
  U.refresh = function () {
    if (!GM.S) return;
    $('hud').classList.remove('hidden');
    if (sel && !canAct()) { sel.ids = []; }
    topBar(); ribbon(); chronicle(); hint();
    if (sel) { applyHighlights(); panel(); } else panel();
    if (modal && modal.render && modal.kind !== 'battle' && modal.kind !== 'confirm') rerender();
    const nc = $('netChip'); if (GM.netStatus) { nc.classList.remove('hidden'); nc.innerHTML = GM.netStatus(); } else nc.classList.add('hidden');
  };
  U.syncBoard = function () {
    const s = S(); if (!s) return;
    BD.sync(s, { viewer: viewer(), active: canAct() ? active() : null, all: !!GM.allSpies });
  };
  U.resetSel = () => { sel = null; reach = null; BD.setSelected(null); BD.setHighlights(null); BD.setMarkers([]); panel(); };

  // ------------------------------------------------------------------ event cards → toasts
  const CARD_COL = { death: '#3a2e26', dynasty: '#7b3fa5', diplo: '#2f5fc4', revolt: '#a5262c', invasion: '#5b3a1c', war: '#a5262c', victory: '#b0852c' };
  U.cards = function () {
    const s = S();
    for (const c of s.cards) {
      if (c.n <= lastCard) continue;
      lastCard = c.n;
      const mineC = c.h && c.h === viewer();
      if (c.kind === 'victory') continue;
      if (!mineC && c.kind === 'dynasty' && !GM.settings.allNews) continue;
      toast({ icon: c.icon, title: c.title, text: c.text, color: mineC ? '#64173f' : CARD_COL[c.kind] || '#3a2e26', ms: mineC ? 7000 : 5200, onClick: c.region ? () => BD.focus(c.region) : null });
    }
  };
  U.skipCards = () => { const s = S(); lastCard = s.cards.length ? s.cards[s.cards.length - 1].n : 0; };

  // ------------------------------------------------------------------ effect playback
  U.playFx = async function (fx, opts) {
    opts = opts || {};
    const view = viewer(), appr = {};
    for (const e of fx) if (e.type === 'appr' && e.h === view) appr[e.why] = (appr[e.why] || 0) + e.v;
    await root.IMP_SCENES.play(fx, opts);
    for (const k in appr) if (appr[k]) apprFloat(appr[k], k);
  };

  // ------------------------------------------------------------------ hot-seat curtain
  U.curtain = function (hid, onGo) {
    const s = S(), h = s.houses[hid], c = s.chars[h.caesar];
    const pend = R.pendingFor(s, hid).length;
    const el = $('curtain');
    el.innerHTML = '<div><div class="crest" style="background:' + h.color + '">' + h.name[0] + '</div><h1>House ' + esc(h.name) + '</h1><p>' + (h.playerName ? esc(h.playerName) + ', the stage is yours. ' : 'Pass the device. ') + 'Round ' + s.round + (c ? ' · ' + esc(c.name) : '') + (pend ? ' · ' + pend + ' envoy' + (pend > 1 ? 's' : '') + ' waiting' : '') + '</p><button class="big pri" id="cGo">' + icon('play') + 'Begin turn</button></div>';
    el.classList.remove('hidden');
    $('cGo').onclick = () => { el.classList.add('hidden'); SFX.play('bell'); onGo(); };
  };
  U.waitScreen = function (text) {
    const el = $('curtain');
    if (!text) { el.classList.add('hidden'); return; }
    el.innerHTML = '<div><div class="spin" style="width:40px;height:40px;margin:0 auto 18px"></div><h1>' + esc(text) + '</h1></div>';
    el.classList.remove('hidden');
  };

  // ------------------------------------------------------------------ turn start helpers
  U.myTurnStarts = async function (hid) {
    const s = S(), h = s.houses[hid];
    SFX.play('bell');
    setSel(null);
    BD.focus(h.capital, { dist: Math.min(Math.max(BD.camState().dist, 420), 760) });
    BD.ring(h.capital, h.color, { r1: 46, dur: 1.1 });
    root.IMP_SCENES.herald({ title: 'Your turn', sub: 'House ' + h.name + (s.chars[h.caesar] ? ' · ' + s.chars[h.caesar].name : ''), color: h.color, crest: h.name[0], round: s.round, dur: 1.6 });
    // envoys wait until the turn banner has played, so the window never covers it
    if (R.pendingFor(s, hid).length) BD.wait(1.9).then(() => { if (!modal && S() === s && R.pendingFor(s, hid).length) openDiplomacy(); });
    const dz = lineDanger(hid), key = dz && dz.who.id + ':' + dz.level;
    if (dz && (dz.level > 1 || !warned.has(key))) { warned.add(key); BD.wait(2.1).then(() => toast({ icon: 'skull', color: dz.level > 1 ? '#a5262c' : '#b0741c', title: dz.title, text: dz.text, action: 'Dynasty', onClick: () => openDynasty(), ms: dz.level > 1 ? 12000 : 8000 })); }
  };
  const warned = new Set();

  // ------------------------------------------------------------------ victory
  U.victory = function () {
    const s = S(); if (modal && modal.kind === 'victory') return;
    const w = s.winner ? s.houses[s.winner] : null;
    SFX.play('fanfare');
    const rows = R.HOUSES.map(x => s.houses[x.id]).filter(h => !h.skipped).sort((a, b) => (b.alive - a.alive) || R.ownedRegions(s, b.id).length - R.ownedRegions(s, a.id).length);
    const html = '<div style="text-align:center"><div style="color:var(--gold);transform:scale(3);margin:20px 0 26px">' + icon('laurel') + '</div><h2 style="font-size:32px">' + (w ? 'Imperium restored' : 'The Empire is no more') + '</h2><p class="ctx" style="font-size:17px">' + (w ? 'House ' + esc(w.name) + ' rules a united Rome. ' + esc(s.chars[w.caesar] ? s.chars[w.caesar].name : '') + ' is hailed sole Augustus in round ' + s.round + '.' : 'Every house has fallen.') + '</p></div>' +
      '<table class="tbl" style="margin-top:14px"><tr><th>House</th><th>Fate</th><th>Lands</th><th>Cities</th><th>Kills</th><th>Sacks</th></tr>' + rows.map(h => '<tr><td>' + crest(h.id) + ' ' + esc(h.name) + '</td><td>' + (h.id === s.winner ? 'Emperor' : !h.alive ? 'Fallen (round ' + h.outRound + ')' : h.liege ? 'Governor' : '—') + '</td><td>' + R.ownedRegions(s, h.id).length + '</td><td>' + R.citiesOf(s, h.id).length + '</td><td>' + h.stats.kills + '</td><td>' + h.stats.sacks + '</td></tr>').join('') + '</table>' +
      '<div class="row" style="margin-top:16px;justify-content:center"><button class="btn pri" id="vNew">' + icon('laurel') + 'New game</button><button class="btn" id="vStay">' + icon('eye') + 'Look at the board</button></div>';
    openModal(w ? 'Victory' : 'The end', 'laurel', html, b => { b.querySelector('#vNew').onclick = () => { closeModal(); GM.toSetup(); }; b.querySelector('#vStay').onclick = closeModal; }, { kind: 'victory', wide: true });
  };

  // ------------------------------------------------------------------ graphics: software-renderer notice and live diagnostics
  const ACCEL_FIX = 'Turn on hardware acceleration and restart the browser. Chrome: Settings → System → "Use graphics acceleration when available". Firefox: Settings → General → Performance → untick "Use recommended performance settings", then tick "Use hardware acceleration when available". Updating the graphics driver can also help.';
  function softwareNotice() {
    const p = BD.perf ? BD.perf() : null; if (!p || !p.software) return;
    try { if (sessionStorage.getItem('impSoftNote')) return; sessionStorage.setItem('impSoftNote', '1'); } catch (e) { /* private mode */ }
    setTimeout(() => toast({ icon: 'info', color: '#a5262c', title: 'Your browser is drawing without the graphics card', text: 'The board will be slow and the computer will work hard. ' + ACCEL_FIX + ' (Menu → Settings shows this again. Click to dismiss.)', ms: 16000, onClick: () => {} }), 1200);
  }
  function gfxLine() {
    const p = BD.perf ? BD.perf() : null; if (!p) return '';
    const pct = Math.round(p.ratio / Math.min(p.dpr, 2) * 100);
    return (p.software ? '<b style="color:#a5262c">Software rendering: no graphics card in use.</b> ' + esc(ACCEL_FIX) + '<br>' : '') +
      esc(p.gpu || 'Unknown graphics') + ' · ' + p.width + '×' + p.height + (pct < 100 ? ' (' + pct + '% resolution)' : '') + ' · ' + (p.quality === 'high' ? 'glow on' : 'glow off') + ' · ' + p.fps + ' fps' + (p.cap < 60 && !p.software && p.fps >= p.cap - 3 ? ' (resting: nothing is moving)' : '');
  }

  // ------------------------------------------------------------------ menu, save/load, settings
  function openMenu() {
    const st = GM.settings;
    const render = () => {
      const speeds = [[0, 'Instant'], [2, 'Fast'], [1, 'Normal'], [0.6, 'Slow']];
      let html = '<div class="grid2"><div class="card"><h3>' + icon('gear') + 'Settings</h3><div class="ctx">CPU animation speed</div><div class="seg">' + speeds.map(([v, n]) => '<button data-sp="' + v + '" class="' + (st.speed === v ? 'on' : '') + '">' + n + '</button>').join('') + '</div>' +
        '<label class="row"><input type="checkbox" id="sFollow"' + (st.follow ? ' checked' : '') + '> Camera follows the action</label><label class="row"><input type="checkbox" id="sSound"' + (st.sound ? ' checked' : '') + '> Sound</label><label class="row"><input type="checkbox" id="sNews"' + (st.allNews ? ' checked' : '') + '> Show every house\'s family news</label>' +
        '<div class="ctx">Graphics</div><div class="seg">' + [['auto', 'Auto'], ['high', 'High'], ['low', 'Low']].map(([v, n]) => '<button data-gq="' + v + '" class="' + ((st.quality || 'auto') === v ? 'on' : '') + '" title="' + (v === 'auto' ? 'Glow and colour grading at a capped resolution; gives up resolution, then glow, if frames come late' : v === 'high' ? 'Every pixel at full resolution, always glow and colour grading' : 'Fewer pixels and no glow, for slow devices') + '">' + n + '</button>').join('') + '</div>' +
        '<div class="ctx" id="gfxInfo" style="font-size:13px">' + gfxLine() + '</div>' +
        '<div class="row"><button class="btn" id="mHome">' + icon('home') + 'Reset camera</button></div></div>';
      html += '<div class="card"><h3>' + icon('save') + 'Save &amp; load</h3>' + (GM.mode === 'client' ? '<div class="ctx">The host keeps the save in online games.</div>' : '<div class="ctx">The game saves itself in this browser after every turn.</div><div class="row"><button class="btn" id="mSave">' + icon('save') + 'Save now</button><button class="btn" id="mExport">' + icon('copy') + 'Export</button><button class="btn" id="mImport">' + icon('arrow') + 'Import</button></div><div id="mIO"></div>') + '</div>';
      html += '<div class="card"><h3>' + icon('book') + 'Rules</h3><div class="ctx">The full rules, tables and the interpretations agreed for this edition.</div><button class="btn" id="mRules">' + icon('book') + 'Open the rules</button></div>';
      html += '<div class="card"><h3>' + icon('flag') + 'Game</h3><div class="ctx">Leave this game and return to the title screen. ' + (GM.mode === 'local' ? 'It stays saved.' : 'Online players will be disconnected.') + '</div><button class="btn danger" id="mQuit">' + icon('close') + 'Quit to title</button></div></div>';
      html += '<div class="ctx" style="margin-top:12px">Keys: drag or WASD pan · scroll or +/− zoom · right-drag or Q/E rotate · N next army · C chronicle · Esc deselect</div>';
      $('modalBody').innerHTML = html;
      const B = $('modalBody');
      B.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { st.speed = +b.dataset.sp; GM.saveSettings(); render(); });
      B.querySelectorAll('[data-gq]').forEach(b => b.onclick = () => { st.quality = b.dataset.gq; BD.setQuality(st.quality); GM.saveSettings(); render(); });
      const gi = B.querySelector('#gfxInfo');
      if (gi) { const tm = setInterval(() => { if (!document.body.contains(gi)) { clearInterval(tm); return; } gi.innerHTML = gfxLine(); }, 1000); }
      B.querySelector('#sFollow').onchange = e => { st.follow = e.target.checked; GM.saveSettings(); };
      B.querySelector('#sSound').onchange = e => { st.sound = e.target.checked; GM.saveSettings(); };
      B.querySelector('#sNews').onchange = e => { st.allNews = e.target.checked; GM.saveSettings(); };
      B.querySelector('#mHome').onclick = () => { BD.home(); closeModal(); };
      B.querySelector('#mRules').onclick = () => openRules();
      B.querySelector('#mQuit').onclick = async () => { if (await confirmBox('Quit to title', 'Leave the current game?', 'Quit', 'close')) GM.toSetup(); };
      const sv = B.querySelector('#mSave'); if (sv) sv.onclick = () => { const ok = GM.save(); toast({ icon: ok ? 'save' : 'close', title: ok ? 'Game saved' : 'Could not save', text: ok ? 'Stored in this browser.' : 'Browser storage is unavailable; use Export.', color: ok ? '#2b7a4b' : '#a5262c' }); };
      const ex = B.querySelector('#mExport'); if (ex) ex.onclick = () => {
        const txt = GM.exportText();
        B.querySelector('#mIO').innerHTML = '<textarea id="mTxt" style="width:100%;height:90px;margin-top:8px;font:12px monospace" readonly></textarea><button class="btn" id="mCopy">' + icon('copy') + 'Copy</button>';
        B.querySelector('#mTxt').value = txt;
        B.querySelector('#mCopy').onclick = async () => { const t = B.querySelector('#mTxt'); t.select(); let ok = false; try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) { try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } } toast({ icon: 'copy', title: ok ? 'Copied' : 'Select the text and copy it', color: '#2b7a4b' }); };
      };
      const im = B.querySelector('#mImport'); if (im) im.onclick = () => {
        B.querySelector('#mIO').innerHTML = '<textarea id="mTxt" style="width:100%;height:90px;margin-top:8px;font:12px monospace" placeholder="Paste an exported game here"></textarea><button class="btn pri" id="mLoad">Load</button>';
        B.querySelector('#mLoad').onclick = () => { const ok = GM.importText(B.querySelector('#mTxt').value); if (!ok) toast({ icon: 'close', title: 'That is not a saved game', color: '#a5262c' }); else closeModal(); };
      };
    };
    openModal('Menu', 'menu', '', null, { kind: 'menu', render, wide: true });
    render();
  }
  U.openMenu = openMenu;

  // ------------------------------------------------------------------ rules reference
  function openRules() {
    const T = (rows, head) => '<div class="scroll"><table>' + (head ? '<tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr>' : '') + rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</table></div>';
    const units = R.BUYABLE.concat(['SIC']).map(t => { const u = UN[t]; return [glyph(t) + ' ' + u.name, u.atk || '—', u.def || '—', t === 'SIC' ? '1–3' : u.mv, t === 'SIC' ? '3–16' : u.cost, u.cap ? 'carries ' + u.cap : t === 'SIC' ? 'missions' : '']; });
    const npc = ['REB', 'LEVY', 'RARCH', 'BARB', 'HUN', 'KING', 'WAR'].map(t => [glyph(t) + ' ' + UN[t].name, UN[t].atk, UN[t].def]);
    const html = '<div class="rules">' +
      '<h3>Goal</h3><p>Unify the Empire. You win when every surviving house is sworn to you (or you are the last one standing) <b>and</b> every territory holds a city of your bloc — except the frontier lands (Hibernia, Caledonia, Frisii, Gepidi, Bohemia, Dacia), Crimea and Noricum. A house falls when it holds no land or its bloodline dies out.</p>' +
      '<h3>A turn</h3><p>Houses move in order: Aurelian, Constantine, Julian, Severus, Theodosius, Maximus, Flavius, Claudius. On round 1 nobody may march or attack.</p><ul><li><b>Automatically at the start of your turn:</b> Caesar ages (death roll from his 3rd turn: 10%, 20%, 35%, 50%, then 75%); a house sworn to a foreign people hands over its quota of units; if approval is below 50, a revolt roll.</li><li><b>You may:</b> set taxes, found cities (10), invest (3 per point of output), recruit, march, sail, fight, send Sicarii, negotiate, marry.</li><li><b>Automatically at the end of your turn:</b> taxes are collected, tribute paid, upkeep paid for units beyond your free allowance, and approval changes. If the treasury goes negative, the cheapest units desert.</li></ul>' +
      '<h3>The board acts (end of each round)</h3><ul><li>Raiders already inside the Empire march one territory toward the richest city they can reach and fight anyone in the way. They sack the first city worth plundering that they enter (output halved, owner −20 approval), then go home with the plunder. A ruin of output 1 holds nothing worth taking; a band that finds nothing to plunder withdraws after two rounds.</li><li>A gathered Hun horde strikes Noricum. From round 3 a new horde gathers each round (1 group from round 3, 2 from 6, 3 from 9, 4 from 12; each group 1–10 Huns plus a Steppe King) and strikes the following round.</li><li>From round 3 an invasion roll: Franks → Belgica (1–24), Goths → Thracia (25–50), Persians → Syria (51–75), Picts → Britannia (76–89), quiet (90–95), all four (96–100).</li><li>The Watch commander ages and, if Legendary or Revered, raises Limitanei. Absent houses send a Limitanei each.</li><li>A claimed territory with no city that is left empty reverts to the rebels. Cleared, unclaimed land left empty also respawns a rebel.</li></ul>' +
      '<h3>Units</h3>' + T(units, ['Unit', 'ATK', 'DEF', 'Move', 'Cost', '']) + '<p>Opponents: ' + npc.map(r => r[0] + ' ' + r[1] + '/' + r[2]).join(' · ') + '.</p>' +
      '<p>Troops deploy only at your first city (capital), at a city at maximum output, or at Noricum (for the Watch). New troops cannot move until your next turn. Ships launch into an adjacent sea; land units embark onto your ships in an adjacent sea (1 move) and land on any adjacent coast.</p>' +
      '<h3>Upkeep</h3><p>You maintain 2 units per territory you hold, plus your standing and Caesar bonuses, for free. Each unit beyond that costs 1 denarius for the 1st–5th, 2 for the 6th–10th, and so on. Watch troops and garrisons cost nothing.</p>' +
      '<h3>Battle</h3><p>Units pair off every round. The attacking side rolls against its attack in every roll it makes, and the side defending the territory against its defence. The attacker strikes first and hits on a d100 roll at or under its attack; the defender then blocks on a roll at or under its defence. If the attacker misses or is blocked, the defender strikes back on a roll at or under its defence, and the attacker blocks on a roll at or under its attack. A unit that is defeated gets one final counter-strike, with the same number. Rounds repeat until one side is destroyed or the attacker retreats to where it came from. Taking a territory with a city sacks it: you gain half its output in loot, its output is halved, and you gain +20 approval (+30 if rebels held it); its former owner loses 4 approval per point of output destroyed, at most 20.</p>' +
      '<h3>Approval</h3>' + T(R.STANDINGS.map(s => [s.name, s.min === -Infinity ? 'below 1' : s.min + '+', '+' + s.free, s.revolt ? s.revolt + '%' : '—', s.rebels ? s.rebels[0] + ' levies, ' + s.rebels[1] + ' archers' : '']), ['Standing', 'From', 'Free upkeep', 'Revolt', 'Rebels']) +
      '<p>A revolt seizes your richest non-capital city. With none to seize, you are forced to collect Token taxes. Kills +1 (+3 against rebels); losses −2 (−4 to rebels); children +1 each; marriage alliance +3; commoner marriage −20; a woman inherits −12; assassination of your Caesar −20, of an heir −10 (cut by 20% if you keep Praetorian Guard).</p>' +
      '<h3>Taxes</h3>' + T(R.TAX_ORDER.map(l => [R.TAXES[l].name, sign(R.TAXES[l].d) + ' per city', sign(R.TAXES[l].appr) + ' approval'])) +
      '<h3>Dynasty</h3><p>Children are rolled when Caesar marries: d100 below 30 gives 1 child, 30–60 gives 2, more gives 3; odd rolls are sons. Character types: 90–100 Legendary, 80–89 Revered, 70–79 Competent, 40–69 Lazy, 20–39 Stupid, 1–19 Insane. Some parent pairings rule out certain children; those results are rerolled. Sons inherit before daughters, the eldest first. Unmarried brothers and sisters leave court when a new Caesar is crowned.</p>' +
      T(R.TYPES.slice().reverse().map(t => [typeName(t), sign(R.TYPE_INFO[t].pct) + '% income', '+' + R.TYPE_INFO[t].maint + ' free upkeep', sign(R.TYPE_INFO[t].appr) + ' approval on accession'])) +
      '<h3>Faith</h3><ul>' + Object.keys(R.RELIGIONS).map(k => '<li><b>' + R.RELIGIONS[k].name + ':</b> ' + esc(R.RELIGIONS[k].text) + '</li>').join('') + '<li>Converting costs ' + R.convertCost + ' denarii.</li></ul>' +
      '<h3>Diplomacy</h3><ul><li><b>Truce:</b> armies may pass through and share territory. Attacking breaks it.</li><li><b>Marriage alliance:</b> the houses may not attack each other while the couple lives. A daughter weds an unmarried son or Caesar of another house and joins his; an Empress, or the daughter first in line, may instead take an unmarried son into her own house.</li><li><b>Fealty:</b> a governor gains +10% income and its emperor\'s house bonus; the emperor pays its over-cap upkeep for up to 5 units and sets its tribute (High 3, Normal 2, Low 1 per paying city, or pays it a stimulus). Neither may attack the other. You may swear only once per turn and leave only by swearing to someone else. Your own governors follow you to your new emperor.</li><li><b>Foreign fealty:</b> each turn hand over units equal to your cities. They stop raiding you and your units join their next invasion.</li><li>Loans, gifts and offers to sell or buy fealty are made by envoy.</li></ul>' +
      '<h3>Sicarii</h3>' + T([1, 2, 3, 4, 5].map(l => ['Level ' + l, (R.SIC_LV[l].ok - 1) + '%', (R.SIC_LV[l].safe - 1) + '%', R.SIC_LV[l].mv, R.SIC_LV[l].cost]), ['', 'Success', 'Escape', 'Move', 'Cost']) +
      '<p>Missions: assassinate a family member, kill a unit, sabotage a city (−1 output), steal a ship from an adjacent sea, kill or turn an enemy Sicarius, or launch a turncoat attack before a battle. A clean success raises his level. A caught Sicarius defects to his victim (or is executed for attacking his own family).</p>' +
      '<h3>The Imperial Watch</h3><p>Any house may station land troops at Noricum. They belong to the Watch from then on: they cost no upkeep, and their deaths cost the house that sent them no approval (an agreed reading: the troops are given to the Watch). Unmarried heirs may join, bringing Cataphracts; the best of them commands. A Competent or better commander gives +10 defence, Lazy 0, Stupid −10, Insane −20. Legendary commanders raise 2 Limitanei each round, Revered 1.</p>' +
      '<h3>House bonuses</h3>' + T(R.HOUSES.map(h => ['<b>' + h.name + '</b> (' + esc(R.reg(h.cap).name) + ')', '<i>' + h.bonus + '</i>', esc(h.bonusText)])) +
      '<h3>Interpretations agreed for this edition</h3><ul><li>Take in place: an army standing in another house\'s territory that no army defends (it marched in under a truce, say) may take it where it stands, as if it had just marched in: the land changes hands and a city there is sacked. Only units that have not moved this turn may; it breaks any truce, and a marriage or an oath of fealty forbids it.</li><li>Attack in place: units that have not moved this turn may attack another house\'s army standing in the same territory (after a truce, say). It is a normal battle with no retreat, and it breaks any truce with that house. Marriage and fealty still forbid it.</li><li>Battles are fought as repeated duels to the end, with a counter-strike for every fallen unit.</li><li>Revolt chances all read "or lower": 20, 30, 40, 50, 70%, automatic below 1.</li><li>A city secures a territory; claimed land without a city reverts to rebels if left empty.</li><li>Hun hordes come every round from round 3; each group rolls its own size and has its own Steppe King.</li><li>Character rolls: above 89 Legendary, above 79 Revered, above 69 Competent, above 39 Lazy, above 19 Stupid, otherwise Insane.</li><li>The opening Caesar is Competent and starts married to a Competent wife; their children are rolled before the first turn, so every house has heirs to marry from the start.</li><li>Praetorian Guard cuts assassination approval penalties by 20%.</li><li>"Settled" means holding a city.</li><li>Governors leave only by swearing to someone else.</li><li>Invaders sack one city, then go home with the plunder; the owner keeps the territory. Ruined cities (output 1) are not raided.</li><li>A sacked city costs its owner 4 approval for each point of output destroyed, at most 20: halving a city of 10 costs 20, a city of 3 costs 8, a city of 2 costs 4, and a city of 1 costs nothing. The sacker still gains +20 (+30 from rebels).</li><li>Retaking your own revolted city counts as a sack.</li><li>An Empress, or the daughter first in line to the throne, may take an unmarried son of another house as husband; he joins her house and their children are hers. Other daughters are given away as brides.</li></ul></div>';
    openModal('Rules of Imperium', 'book', html, null, { kind: 'rules', wide: true });
  }
  U.openRules = openRules;

  // ------------------------------------------------------------------ setup screen
  const CTRL = [['off', 'Off', 'off'], ['human', 'Human', 'users'], ['easy', 'Easy', 'cpu'], ['normal', 'Normal', 'cpu'], ['hard', 'Hard', 'cpu']];
  U.setup = function (cfg, opts) {
    opts = opts || {};
    const box = $('houses');
    const online = opts.online; // 'host' | 'client' | null
    const render = () => {
      box.innerHTML = R.HOUSES.map(h => {
        const p = cfg[h.id];
        const ctrls = online === 'host' ? CTRL.concat([['online', 'Online', 'globe']]) : CTRL;
        const seatInfo = opts.seatInfo ? opts.seatInfo(h.id) : '';
        const ro = online === 'client';
        return '<div class="hc' + (p.ctrl === 'off' ? ' off' : '') + '" style="--hc:' + h.color + '"><div class="row"><span class="crest" style="background:' + h.color + '">' + h.name[0] + '</span><div><h3>' + h.name + '</h3><div class="cap">' + esc(R.reg(h.cap).name) + '</div></div></div>' +
          '<div class="bonus"><b>' + h.bonus + '.</b> ' + esc(h.bonusText) + '</div>' +
          (ro ? '<div class="seat">' + seatInfo + '</div>' : '<div class="seg">' + ctrls.map(c => '<button data-h="' + h.id + '" data-c="' + c[0] + '" class="' + (p.ctrl === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>') +
          (!ro && p.ctrl !== 'off' ? '<div class="rels">' + (p.ctrl === 'human' || p.ctrl === 'online' ? '' : '<button data-h="' + h.id + '" data-r="auto" class="' + (p.religion === 'auto' ? 'on' : '') + '" title="CPU chooses">' + icon('dice') + '</button>') + Object.keys(R.RELIGIONS).map(r => '<button data-h="' + h.id + '" data-r="' + r + '" class="' + (p.religion === r ? 'on' : '') + '" title="' + esc(R.RELIGIONS[r].name + ': ' + R.RELIGIONS[r].text) + '">' + icon(IC.REL_ICON[r]) + '</button>').join('') + '</div>' : '') +
          (!ro && p.ctrl === 'human' ? '<input type="text" data-n="' + h.id + '" placeholder="Player name (optional)" value="' + esc(p.name || '') + '" maxlength="24">' : '') +
          (!ro && seatInfo ? '<div class="seat">' + seatInfo + '</div>' : '') +
          '</div>';
      }).join('');
      box.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const p = cfg[b.dataset.h]; p.ctrl = b.dataset.c; if ((p.ctrl === 'human' || p.ctrl === 'online') && p.religion === 'auto') p.religion = 'christianity'; if (p.ctrl !== 'human' && p.ctrl !== 'online' && p.ctrl !== 'off' && !p.touched) p.religion = 'auto'; render(); if (opts.onChange) opts.onChange(); });
      box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { const p = cfg[b.dataset.h]; p.religion = b.dataset.r; p.touched = true; render(); if (opts.onChange) opts.onChange(); });
      box.querySelectorAll('[data-n]').forEach(i => i.oninput = () => { cfg[i.dataset.n].name = i.value; });
      if (opts.afterRender) opts.afterRender();
      const n = Object.values(cfg).filter(p => p.ctrl !== 'off').length;
      const hum = Object.values(cfg).filter(p => p.ctrl === 'human').length;
      $('setupNote').textContent = online === 'client' ? '' : n < 2 ? 'Choose at least two houses.' : (hum > 1 ? hum + ' human players share this screen (hot-seat).' : hum === 1 ? 'You against ' + (n - 1) + ' CPU house' + (n > 2 ? 's' : '') + '.' : 'CPU houses only — watch them fight.') + ' Absent houses hold their capitals with garrisons.';
      $('bStart').disabled = n < 2;
    };
    render();
    return render;
  };
  U.hydrate = hydrate;
  U.toastErr = t => toast({ icon: 'close', title: t, color: '#a5262c' });
  root.IMP_UI = U;
})(typeof window !== 'undefined' ? window : globalThis);
