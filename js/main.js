/* Imperium — bootstrap and game controller: turn flow, CPU players, hot-seat, online host/guest, saving. */
(function (root) {
  'use strict';
  const R = root.IMP_RULES, AI = root.IMP_AI, BD = root.IMP_BOARD, U = root.IMP_UI, NET = root.IMP_NET;
  const $ = id => document.getElementById(id);
  const store = {
    get(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { root.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { root.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  const SAVE_KEY = 'imperium.save.v1', SET_KEY = 'imperium.settings.v1';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let savedSettings = {}; try { savedSettings = JSON.parse(store.get(SET_KEY) || '{}') || {}; } catch (e) { savedSettings = {}; }

  const GM = {
    S: null, mode: 'local', viewer: null, busy: false, skipAnim: false, allSpies: false, curtainUp: false,
    settings: Object.assign({ speed: 1, follow: true, sound: true, allNews: false }, savedSettings),
    seats: {}, mySeats: [], turnShown: null, pending: 0, lobby: null
  };
  root.IMP_GAME = GM;
  GM.saveSettings = () => store.set(SET_KEY, JSON.stringify(GM.settings));

  // ------------------------------------------------------------------ who controls what
  function localHuman(hid) {
    const h = GM.S && GM.S.houses[hid]; if (!h || h.ctrl !== 'human') return false;
    if (GM.mode === 'local') return true;
    if (GM.mode === 'host') return GM.seats[hid] === 'local';
    return GM.mySeats.includes(hid);
  }
  GM.localHuman = localHuman;
  GM.isRemote = hid => { const h = GM.S.houses[hid]; return h && h.ctrl === 'human' && !localHuman(hid); };
  const localHumans = () => GM.S ? GM.S.order.filter(localHuman) : [];
  GM.canAct = function () {
    const S = GM.S; if (!S || S.phase !== 'play' || GM.busy || GM.curtainUp || S.battle) return false;
    const a = R.active(S);
    return localHuman(a) && GM.viewer === a && !(GM.mode === 'client' && GM.pending);
  };
  GM.canRespond = hid => localHuman(hid) && (GM.mode !== 'local' || (GM.S && R.active(GM.S) === hid));
  GM.netStatus = () => {
    if (GM.mode === 'host') return '<svg class="i" viewBox="0 0 24 24">' + root.IMP_ICONS.P.globe + '</svg> ' + NET.peers().length + ' online · ' + (NET.code || '');
    if (GM.mode === 'client') return '<svg class="i" viewBox="0 0 24 24">' + root.IMP_ICONS.P.globe + '</svg> online';
    return '';
  };

  // ------------------------------------------------------------------ serial execution
  let queue = Promise.resolve();
  function serial(fn) { const p = queue.then(fn, fn); queue = p.then(() => {}, () => {}); return p; }

  function answerCPU() {
    const S = GM.S;
    for (const p of S.proposals.slice()) {
      const t = S.houses[p.to];
      if (t && t.alive && t.ctrl !== 'human') { const yes = AI.respond(S, p.to, p); R.exec(S, { type: 'respond', house: p.to, pid: p.id, accept: yes, why: yes ? null : AI.whyNot(S, p.to, p) }); }
    }
  }
  let syncCounter = 0;
  async function after(human) {
    const S = GM.S;
    answerCPU();
    const fx = S.fx.splice(0);
    if (GM.mode === 'host') broadcast(fx);
    const animate = human || (GM.settings.speed > 0 && !GM.skipAnim);
    GM.busy = true;
    try { if (animate) await U.playFx(fx, { human }); }
    catch (e) { console.error(e); }
    finally { GM.busy = false; }
    if (animate || fx.some(e => e.type === 'turn' || e.type === 'roundEnd') || ++syncCounter % 6 === 0) { U.syncBoard(); U.refresh(); }
    U.cards();
  }

  GM.act = function (cmd) {
    if (GM.mode === 'client') return clientSend(cmd);
    const p = serial(async () => {
      const res = R.exec(GM.S, cmd);
      await after(true);
      return res;
    });
    p.then(() => pump());
    return p;
  };
  GM.kick = () => { if (GM.S && GM.mode !== 'client') pump(); };

  // ------------------------------------------------------------------ turn flow
  let pumping = false;
  const turnKey = S => S.round + ':' + S.turn + ':' + R.active(S);
  async function pump() {
    if (pumping || !GM.S || GM.mode === 'client') return;
    pumping = true;
    try {
      while (GM.S && GM.S.phase === 'play') {
        const S = GM.S, hid = R.active(S), h = S.houses[hid];
        if (!hid) break;
        if (S.battle) { if (localHuman(S.battle.att) && U.modalKind() !== 'battle') { GM.viewer = S.battle.att; U.refresh(); U.showBattle(); } break; }
        if (h.ctrl === 'human') {
          if (!localHuman(hid)) { if (GM.turnShown !== turnKey(S)) { GM.turnShown = turnKey(S); GM.viewer = localHumans()[0] || GM.viewer; U.syncBoard(); U.refresh(); } break; }
          if (GM.turnShown !== turnKey(S)) {
            GM.turnShown = turnKey(S); GM.skipAnim = false;
            const curtain = GM.mode === 'local' && localHumans().length > 1 && GM.viewer !== hid;
            if (curtain) {
              GM.viewer = null; U.resetSel(); if (U.modalOpen()) U.closeModal();
              GM.curtainUp = true; U.syncBoard(); U.refresh();
              await new Promise(res => U.curtain(hid, res));
              GM.curtainUp = false;
            }
            GM.viewer = hid;
            U.chronicleReset();
            U.syncBoard(); U.refresh();
            autosave();
            U.myTurnStarts(hid);
          }
          break;
        }
        // CPU house
        if (GM.turnShown !== turnKey(S)) { GM.turnShown = turnKey(S); GM.skipAnim = false; }
        const humans = localHumans();
        GM.viewer = humans.length === 1 ? humans[0] : humans.length > 1 ? null : null;
        if (GM.settings.speed > 0 && !GM.skipAnim) await sleep(110 / GM.settings.speed); else await sleep(0);
        await serial(async () => {
          if (!GM.S || GM.S.phase !== 'play' || R.active(GM.S) !== hid || GM.S.battle) return;
          const cmd = AI.next(GM.S, hid);
          const res = R.exec(GM.S, cmd);
          if (!res.ok) AI.fail(GM.S, hid, cmd);
          await after(false);
        });
      }
      if (GM.S && GM.S.phase === 'over') finish();
    } catch (e) { console.error(e); }
    finally { pumping = false; }
  }
  function finish() {
    U.syncBoard(); U.refresh();
    if (GM.mode !== 'client') store.del(SAVE_KEY);
    setTimeout(() => U.victory(), 600);
  }

  // ------------------------------------------------------------------ saving
  function snapshot() { const S = Object.assign({}, GM.S, { fx: [] }); return JSON.stringify({ v: 1, S, seats: GM.mode === 'host' ? GM.seats : null }); }
  function autosave() { if (GM.tutorial) return; if (GM.mode !== 'client' && GM.S && GM.S.phase === 'play') store.set(SAVE_KEY, snapshot()); } // a tutorial in progress never replaces a real save
  GM.save = () => GM.mode !== 'client' && GM.S ? store.set(SAVE_KEY, snapshot()) : false;
  GM.exportText = () => snapshot();
  GM.importText = function (txt) {
    let d; try { d = JSON.parse(String(txt).trim()); } catch (e) { return false; }
    const S = d && d.S;
    if (!S || !S.houses || !S.regions || !S.units || !Array.isArray(S.order) || !R.HOUSES.every(h => S.houses[h.id])) return false;
    loadState(S);
    return true;
  };
  function loadState(S) {
    NET.close(); GM.mode = 'local'; GM.seats = {}; GM.mySeats = [];
    for (const k in S.houses) if (S.houses[k].ctrl === 'online') S.houses[k].ctrl = 'normal';
    S.fx = []; S.online = false;
    begin(S);
  }

  // ------------------------------------------------------------------ starting a game
  function begin(S, tutorial) {
    if (root.IMP_TUT) root.IMP_TUT.stop(false, true); // any new or loaded game ends a running tutorial
    GM.tutorial = !!tutorial; // set before the first turn starts, so the tutorial match never autosaves over a real save
    GM.S = S; AI.reset(); GM.turnShown = null; GM.busy = false; GM.skipAnim = false; GM.curtainUp = false;
    const humans = S.order.filter(localHuman);
    GM.viewer = humans.length > 1 && GM.mode === 'local' ? null : humans[0] || null; // hot-seat: always open behind the curtain
    GM.allSpies = !S.order.some(id => S.houses[id].ctrl === 'human');
    BD.setIdle(false);
    if (root.IMP_SCENES) root.IMP_SCENES.reset(); // clear figures, plaques and battle lines from any earlier game
    $('setup').classList.add('hidden'); $('online').classList.add('hidden');
    $('hud').classList.remove('hidden');
    U.resetSel(); U.skipCards(); U.chronicleReset();
    S.fx = [];
    U.syncBoard(); U.refresh();
    BD.home();
    pump();
  }
  function buildPlayers(cfg) {
    const players = {}, names = {};
    for (const h of R.HOUSES) {
      const p = cfg[h.id]; if (!p || p.ctrl === 'off') continue;
      const ctrl = p.ctrl === 'online' ? 'human' : p.ctrl;
      const religion = p.religion === 'auto' || !p.religion ? AI.chooseReligion(h.id, ctrl) : p.religion;
      players[h.id] = { ctrl, religion, name: p.name || '' };
    }
    return players;
  }
  GM.toSetup = function () {
    if (root.IMP_TUT) root.IMP_TUT.stop(false, true);
    NET.close();
    GM.S = null; GM.mode = 'local'; GM.seats = {}; GM.mySeats = []; GM.lobby = null;
    if (U.modalOpen()) U.closeModal();
    if (root.IMP_SCENES) root.IMP_SCENES.reset();
    U.resetSel(); U.waitScreen(null);
    $('hud').classList.add('hidden');
    showSetup();
  };

  // ------------------------------------------------------------------ setup screen
  const setupCfg = {};
  for (const h of R.HOUSES) setupCfg[h.id] = { ctrl: h.id === 'aurelian' ? 'human' : 'normal', religion: h.id === 'aurelian' ? 'christianity' : 'auto' };
  let renderSetup = null;
  function demoBoard() {
    const players = {}; for (const h of R.HOUSES) players[h.id] = { ctrl: 'normal', religion: 'christianity' };
    const D = R.newGame({ seed: 20260, players });
    BD.sync(D, { all: true });
    BD.setHighlights(null); BD.setMarkers([]);
    BD.home(); BD.setIdle(true);
  }
  function showSetup() {
    demoBoard();
    $('setup').classList.remove('hidden');
    const saved = store.get(SAVE_KEY);
    $('bContinue').classList.toggle('hidden', !saved);
    renderSetup = U.setup(setupCfg, {});
  }
  function bindSetup() {
    $('bStart').onclick = () => {
      if (GM.mode === 'host') return hostStart();
      if (GM.mode === 'client') return;
      const players = buildPlayers(setupCfg);
      if (Object.keys(players).length < 2) return;
      for (const id in players) if (setupCfg[id].ctrl === 'online') players[id].ctrl = 'normal';
      const S = R.newGame({ seed: (Math.random() * 2 ** 31) | 0, players });
      GM.mode = 'local';
      begin(S);
    };
    $('bContinue').onclick = () => {
      const txt = store.get(SAVE_KEY); if (!txt) return;
      if (!GM.importText(txt)) { $('setupNote').textContent = 'The saved game could not be read.'; store.del(SAVE_KEY); }
    };
    $('bRules').onclick = () => U.openRules();
    $('bTut').onclick = () => {
      if (GM.mode !== 'local') return;
      // a fixed, gentle match: House Aurelian against three Easy CPU houses; the rest sit out
      const players = {
        aurelian: { ctrl: 'human', religion: 'christianity', name: '' },
        constantine: { ctrl: 'easy', religion: 'christianity', name: '' },
        julian: { ctrl: 'easy', religion: 'zoroastrianism', name: '' },
        claudius: { ctrl: 'easy', religion: 'imperial', name: '' }
      };
      const S = R.newGame({ seed: 20261214, players });
      GM.mode = 'local';
      begin(S, true);
      root.IMP_TUT.start(GM);
    };
    $('bOnline').onclick = () => { const o = $('online'); o.classList.toggle('hidden'); if (!o.classList.contains('hidden')) onlinePanel(); };
  }

  // ------------------------------------------------------------------ online: lobby
  function onlinePanel() {
    const o = $('online');
    if (GM.mode === 'host' && GM.lobby) return hostLobbyPanel();
    if (GM.mode === 'client' && GM.lobby) return clientLobbyPanel();
    o.innerHTML = '<div class="row" style="justify-content:space-between"><h3>Play online</h3><span class="ctx">Peer-to-peer · the host\'s browser runs the game</span></div>' +
      '<div class="grid2"><div class="card"><h3>Host a game</h3><div class="ctx">Get a code, then set houses to <b>Online</b> for your friends.</div><button class="btn pri" id="oHost">Host</button></div>' +
      '<div class="card"><h3>Join a game</h3><div class="row"><input type="text" id="oCode" placeholder="CODE" maxlength="8" style="width:120px;text-transform:uppercase;letter-spacing:.15em"><input type="text" id="oName" placeholder="Your name" maxlength="24" style="width:150px"></div><button class="btn pri" id="oJoin">Join</button></div></div><div id="oMsg" class="ctx"></div>';
    $('oHost').onclick = startHosting;
    $('oJoin').onclick = () => startJoining($('oCode').value, $('oName').value || 'Guest');
    let framed = false; try { framed = root.top !== root.self; } catch (e) { framed = true; }
    if (!NET.available()) $('oMsg').textContent = 'This browser cannot make peer-to-peer connections, so online play is unavailable here.';
    else if (framed) $('oMsg').textContent = 'Embedded previews usually block peer-to-peer connections. If hosting fails here, open the standalone game files (index.html) in a browser tab.';
  }
  function netError(e) {
    const m = $('oMsg') || $('setupNote');
    if (m) m.textContent = NET.explain(e);
    if (GM.mode !== 'local' && !GM.S) { GM.mode = 'local'; GM.lobby = null; NET.close(); }
  }
  function startHosting() {
    if (!NET.available()) return netError({ type: 'browser-incompatible' });
    $('oMsg').textContent = 'Contacting the matchmaking service…';
    GM.mode = 'host'; GM.lobby = { players: {}, code: null };
    NET.host({
      retry: (n, of) => { const m = $('oMsg'); if (m) m.textContent = 'No answer from the matchmaking service yet. Trying again (' + n + ' of ' + of + ')…'; },
      open: code => { GM.lobby.code = code; hostLobbyPanel(); renderSetup = U.setup(setupCfg, { online: 'host', seatInfo: hostSeatInfo, onChange: sendLobby }); sendLobby(); },
      join: (peer, name) => {
        if (GM.S) { NET.send(peer, { t: 'full', msg: 'The game has already started.' }); return; }
        GM.lobby.players[peer] = { name, seat: null };
        const open = R.HOUSES.find(h => setupCfg[h.id].ctrl === 'online' && !seatTaken(h.id));
        if (open) GM.lobby.players[peer].seat = open.id;
        hostLobbyPanel(); renderSetup && renderSetup(); sendLobby();
      },
      leave: peer => {
        const pl = GM.lobby && GM.lobby.players[peer];
        if (GM.lobby) delete GM.lobby.players[peer];
        if (GM.S) { // in game: hand their houses to the CPU
          for (const hid in GM.seats) if (GM.seats[hid] === peer) {
            GM.seats[hid] = 'local'; GM.S.houses[hid].ctrl = 'normal';
            R.log(GM.S, hid, 'globe', (pl ? pl.name : 'A player') + ' disconnected. A CPU takes over House ' + GM.S.houses[hid].name + '.', { big: true });
            U.toast({ icon: 'globe', title: 'Player left', text: 'House ' + GM.S.houses[hid].name + ' is now CPU-controlled.' });
          }
          U.refresh(); pump();
        } else { hostLobbyPanel(); renderSetup && renderSetup(); sendLobby(); }
      },
      msg: onHostMsg,
      error: netError
    });
  }
  function seatTaken(hid) { return GM.lobby && Object.values(GM.lobby.players).some(p => p.seat === hid); }
  function hostSeatInfo(hid) {
    const c = setupCfg[hid].ctrl;
    if (c !== 'online') return '';
    const p = GM.lobby && Object.values(GM.lobby.players).find(x => x.seat === hid);
    return p ? '<b>' + escapeHtml(p.name) + '</b>&nbsp;has this seat' : '<span class="ctx">Open seat — waiting for a player</span>';
  }
  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function hostLobbyPanel() {
    const o = $('online'); const L = GM.lobby;
    const pl = Object.entries(L.players);
    o.innerHTML = '<div class="row" style="justify-content:space-between"><h3>Hosting</h3><button class="btn" id="oStop">Stop hosting</button></div><div class="row">Share this code: <span class="code">' + (L.code || '…') + '</span><button class="btn" id="oCopy">Copy</button></div>' +
      '<div class="ctx">Set a house to <b>Online</b> to open a seat. Open seats left empty become CPU houses when you begin.</div>' +
      (pl.length ? pl.map(([id, p]) => '<div class="seat">' + escapeHtml(p.name) + ' · ' + (p.seat ? 'House ' + R.houseInfo(p.seat).name : 'no seat yet') + '</div>').join('') : '<div class="ctx">No one has joined yet.</div>') + '<div id="oMsg" class="ctx"></div>';
    $('oStop').onclick = () => { NET.close(); GM.mode = 'local'; GM.lobby = null; for (const h of R.HOUSES) if (setupCfg[h.id].ctrl === 'online') setupCfg[h.id].ctrl = 'normal'; renderSetup = U.setup(setupCfg, {}); onlinePanel(); };
    $('oCopy').onclick = async () => { try { await navigator.clipboard.writeText(L.code); } catch (e) { /* manual copy */ } };
  }
  function lobbyView() {
    const seats = {};
    for (const h of R.HOUSES) {
      const c = setupCfg[h.id], taker = Object.entries(GM.lobby.players).find(([, p]) => p.seat === h.id);
      seats[h.id] = { ctrl: c.ctrl, peer: taker ? taker[0] : null, name: taker ? taker[1].name : c.ctrl === 'human' ? (c.name || 'Host') : null };
    }
    return seats;
  }
  function sendLobby() { if (GM.mode === 'host' && GM.lobby) for (const peer of NET.peers()) NET.send(peer, { t: 'lobby', seats: lobbyView(), you: peer, code: GM.lobby.code }); }
  function hostStart() {
    const players = buildPlayers(setupCfg);
    if (Object.keys(players).length < 2) return;
    GM.seats = {};
    for (const h of R.HOUSES) {
      const c = setupCfg[h.id]; if (!players[h.id]) continue;
      if (c.ctrl === 'online') {
        const taker = Object.entries(GM.lobby.players).find(([, p]) => p.seat === h.id);
        if (taker) { GM.seats[h.id] = taker[0]; players[h.id].name = taker[1].name; } else players[h.id].ctrl = 'normal';
      } else if (c.ctrl === 'human') GM.seats[h.id] = 'local';
    }
    const S = R.newGame({ seed: (Math.random() * 2 ** 31) | 0, players, online: true });
    logSent = {};
    for (const peer of NET.peers()) NET.send(peer, { t: 'start', seats: GM.seats, you: peer });
    begin(S);
    broadcast([]);
  }
  // host: messages from guests
  let logSent = {};
  function seatsOf(peer) { return Object.keys(GM.seats).filter(h => GM.seats[h] === peer); }
  function broadcast(fx) {
    if (GM.mode !== 'host' || !GM.S) return;
    const S = GM.S;
    const base = Object.assign({}, S, { log: [], fx: [] });
    const lastN = S.log.length ? S.log[S.log.length - 1].n : 0;
    for (const peer of NET.peers()) {
      const mine = seatsOf(peer), from = logSent[peer] || 0;
      const add = S.log.filter(e => e.n > from && (!e.private || mine.includes(e.private)));
      logSent[peer] = lastN;
      NET.send(peer, { t: 'state', S: base, log: add, fx, seats: GM.seats });
    }
  }
  function onHostMsg(peer, d) {
    if (d.t === 'seat' && !GM.S) {
      const p = GM.lobby.players[peer]; if (!p) return;
      if (d.house === null) p.seat = null;
      else if (setupCfg[d.house] && setupCfg[d.house].ctrl === 'online' && !seatTaken(d.house)) p.seat = d.house;
      hostLobbyPanel(); renderSetup && renderSetup(); sendLobby();
      return;
    }
    if (d.t === 'cmd' && GM.S) {
      const cmd = d.cmd || {};
      if (GM.seats[cmd.house] !== peer) { NET.send(peer, { t: 'res', id: d.id, ok: false, err: 'That is not your house.' }); return; }
      serial(async () => {
        const res = R.exec(GM.S, cmd);
        NET.send(peer, { t: 'res', id: d.id, ok: res.ok, err: res.err, success: res.success, caught: res.caught });
        await after(false);
      }).then(() => pump());
      return;
    }
    if (d.t === 'resync' && GM.S) { logSent[peer] = 0; broadcast([]); }
  }

  // ------------------------------------------------------------------ online: guest
  let resWait = {}, resSeq = 0, clientQ = Promise.resolve();
  function startJoining(code, name) {
    if (!NET.available()) return netError({ type: 'browser-incompatible' });
    if (!code || code.trim().length < 4) { $('oMsg').textContent = 'Enter the host\'s code.'; return; }
    $('oMsg').textContent = 'Connecting…';
    GM.mode = 'client'; GM.lobby = { seats: null, code: code.trim().toUpperCase(), name };
    NET.join(code, name, {
      retry: (n, of) => { const m = $('oMsg'); if (m) m.textContent = 'No answer from the matchmaking service yet. Trying again (' + n + ' of ' + of + ')…'; },
      open: id => { GM.myId = id; clientLobbyPanel(); },
      msg: onClientMsg,
      close: () => {
        if (GM.S) { U.waitScreen(null); U.toast({ icon: 'globe', title: 'Connection to the host was lost', text: 'Return to the title screen to start or join another game.', color: '#a5262c', ms: 15000 }); GM.pending = 0; }
        else { GM.mode = 'local'; GM.lobby = null; onlinePanel(); $('oMsg').textContent = 'The host closed the game.'; renderSetup = U.setup(setupCfg, {}); }
      },
      error: netError
    });
  }
  function clientLobbyPanel() {
    const o = $('online'), L = GM.lobby;
    o.innerHTML = '<div class="row" style="justify-content:space-between"><h3>Joined game ' + escapeHtml(L.code) + '</h3><button class="btn" id="oLeave">Leave</button></div><div class="ctx">Take an open seat below. The host starts the game.</div><div id="oMsg" class="ctx"></div>';
    $('oLeave').onclick = () => { NET.close(); GM.mode = 'local'; GM.lobby = null; renderSetup = U.setup(setupCfg, {}); onlinePanel(); };
    if (L.seats) {
      const cfg = {}; for (const h of R.HOUSES) cfg[h.id] = { ctrl: L.seats[h.id].ctrl === 'online' ? 'online' : L.seats[h.id].ctrl };
      renderSetup = U.setup(cfg, {
        online: 'client',
        seatInfo: hid => {
          const s = L.seats[hid];
          if (s.ctrl === 'off') return '<span class="ctx">Not in this game</span>';
          if (s.ctrl === 'online') return s.peer === GM.myId ? '<b>Your seat</b><button class="btn" data-take="">Leave seat</button>' : s.peer ? '<b>' + escapeHtml(s.name) + '</b>' : '<button class="btn pri" data-take="' + hid + '">Take this seat</button>';
          return s.ctrl === 'human' ? '<b>' + escapeHtml(s.name || 'Host') + '</b> (host)' : '<span class="ctx">CPU · ' + s.ctrl + '</span>';
        },
        afterRender: () => document.querySelectorAll('[data-take]').forEach(b => b.onclick = () => NET.toHost({ t: 'seat', house: b.dataset.take || null }))
      });
      $('bStart').disabled = true; $('setupNote').textContent = 'Waiting for the host to begin…';
    }
  }
  function clientSend(cmd) {
    return new Promise(res => {
      const id = ++resSeq; resWait[id] = res; GM.pending++;
      NET.toHost({ t: 'cmd', id, cmd });
      setTimeout(() => { if (resWait[id]) { delete resWait[id]; GM.pending = Math.max(0, GM.pending - 1); res({ ok: false, err: 'The host did not answer.' }); U.refresh(); } }, 20000);
    });
  }
  function onClientMsg(d) {
    if (d.t === 'lobby') { GM.lobby.seats = d.seats; if (!GM.S) clientLobbyPanel(); return; }
    if (d.t === 'full') { $('oMsg').textContent = d.msg; return; }
    if (d.t === 'start') { GM.seats = d.seats; GM.mySeats = Object.keys(d.seats).filter(h => d.seats[h] === d.you); return; }
    if (d.t === 'res') { const r = resWait[d.id]; if (r) { delete resWait[d.id]; GM.pending = Math.max(0, GM.pending - 1); clientQ.then(() => r(d)); } return; }
    if (d.t === 'state') {
      const first = !GM.S;
      const S = d.S; S.log = (GM.S && GM.S.seed === S.seed ? GM.S.log : []).concat(d.log || []); S.fx = [];
      if (S.log.length > 1500) S.log.splice(0, S.log.length - 1500);
      if (d.seats) { GM.seats = d.seats; GM.mySeats = Object.keys(d.seats).filter(h => d.seats[h] === GM.myId); }
      if (first) {
        GM.S = S; GM.viewer = GM.mySeats[0] || null; GM.allSpies = false;
        BD.setIdle(false); $('setup').classList.add('hidden'); $('online').classList.add('hidden'); $('hud').classList.remove('hidden');
        U.resetSel(); U.skipCards(); U.chronicleReset(); U.syncBoard(); U.refresh(); BD.home();
      }
      const fx = d.fx || [];
      clientQ = clientQ.then(async () => {
        GM.S = S;
        const a = R.active(S);
        if (GM.mySeats.includes(a)) GM.viewer = a;
        GM.busy = true;
        try { await U.playFx(fx, {}); } catch (e) { console.error(e); } finally { GM.busy = false; }
        U.syncBoard(); U.cards(); U.refresh();
        if (S.phase === 'over') { U.victory(); return; }
        if (S.battle && GM.mySeats.includes(S.battle.att) && U.modalKind() !== 'battle') U.showBattle();
        const key = turnKey(S);
        if (GM.mySeats.includes(a) && GM.turnShown !== key) { GM.turnShown = key; U.myTurnStarts(a); }
      });
    }
  }

  // ------------------------------------------------------------------ boot
  async function boot() {
    const bar = $('loadBar'), txt = $('loadTxt');
    const step = async (p, t) => { bar.style.width = Math.round(p * 100) + '%'; if (t) txt.textContent = t; await sleep(16); };
    await step(0.05, 'Surveying the provinces…');
    let map;
    try { map = root.IMP_buildMap(); } catch (e) { txt.textContent = 'The map could not be drawn: ' + e.message; throw e; }
    R.init(map);
    await step(0.6, 'Raising the cities…');
    const ov = document.createElement('div'); ov.id = 'ov'; document.body.insertBefore(ov, $('hud'));
    try { BD.init($('board'), map, ov); }
    catch (e) { txt.innerHTML = 'Imperium needs WebGL, which this browser could not start.<br><small>' + (e && e.message ? escapeHtml(e.message) : '') + '</small>'; throw e; }
    await step(0.85, 'Mustering the legions…');
    U.init(GM);
    bindSetup();
    showSetup();
    await step(1, '');
    $('loading').style.transition = 'opacity .5s'; $('loading').style.opacity = '0';
    setTimeout(() => $('loading').classList.add('hidden'), 520);
    root.addEventListener('beforeunload', () => { if (GM.S && GM.mode !== 'client') autosave(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(typeof window !== 'undefined' ? window : globalThis);
