/* Imperium — online play over WebRTC (PeerJS). The host runs the game; guests send commands and receive state. */
(function (root) {
  'use strict';
  const NET = {};
  const PREFIX = 'imperium-civilwars-';
  let peer = null, conns = {}, hostConn = null, beat = null, seen = {};
  // WebRTC often never reports a closed tab, so both sides check in every few seconds and treat silence as leaving
  const BEAT_MS = 3000, LOST_MS = 15000;
  function stopBeat() { if (beat) clearInterval(beat); beat = null; seen = {}; }
  NET.available = () => typeof root.Peer === 'function' && typeof root.RTCPeerConnection === 'function';
  function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  function guard(on, ms) { // the broker may be unreachable (blocked network or sandboxed page)
    return setTimeout(() => { if (!NET.opened) on.error({ type: 'timeout' }); }, ms || 20000);
  }
  // a broker hiccup is common: try again a couple of times before giving up
  const RETRY = { 'timeout': 1, 'server-error': 1, 'socket-error': 1, 'network': 1, 'socket-closed': 1 };
  function retrying(start, on, tries) {
    const total = tries == null ? 2 : tries; let left = total;
    const wrap = Object.assign({}, on, { error: e => {
      if (!NET.opened && left > 0 && e && RETRY[e.type]) { left--; if (on.retry) on.retry(total - left + 1, total + 1); setTimeout(() => start(wrap), 1500); return; }
      on.error(e);
    } });
    start(wrap);
  }
  NET.host = on => retrying(hostOnce, on);
  NET.join = (code, name, on) => retrying(o => joinOnce(code, name, o), on);
  function hostOnce(on) {
    NET.close(); NET.role = 'host'; NET.opened = false;
    const code = newCode();
    let t;
    try { peer = new root.Peer(PREFIX + code, { debug: 0 }); } catch (e) { on.error(e); return; }
    t = guard(on);
    peer.on('open', () => { NET.opened = true; clearTimeout(t); NET.code = code; on.open(code); });
    const drop = id => { const c = conns[id]; if (!c) return; delete conns[id]; delete seen[id]; try { c.close(); } catch (e) { /* gone */ } on.leave(id); };
    peer.on('connection', conn => {
      conn.on('open', () => { conns[conn.peer] = conn; seen[conn.peer] = Date.now(); });
      conn.on('data', d => {
        if (!d || typeof d !== 'object') return;
        seen[conn.peer] = Date.now();
        if (d.t === 'pong') return;
        if (d.t === 'bye') { drop(conn.peer); return; }
        if (d.t === 'hello') on.join(conn.peer, String(d.name || 'Player').slice(0, 24));
        else on.msg(conn.peer, d);
      });
      conn.on('close', () => drop(conn.peer));
      conn.on('error', () => { /* close or silence follows */ });
    });
    stopBeat();
    beat = setInterval(() => { const now = Date.now(); for (const id in conns) { if (now - (seen[id] || now) > LOST_MS) drop(id); else NET.send(id, { t: 'ping' }); } }, BEAT_MS);
    peer.on('error', e => { clearTimeout(t); on.error(e); });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* ignore */ } });
  }
  function joinOnce(code, name, on) {
    NET.close(); NET.role = 'client'; NET.opened = false;
    let t;
    try { peer = new root.Peer(undefined, { debug: 0 }); } catch (e) { on.error(e); return; }
    t = guard(on);
    let closed = false;
    const lost = () => { if (closed) return; closed = true; stopBeat(); on.close(); };
    peer.on('open', () => {
      hostConn = peer.connect(PREFIX + String(code).trim().toUpperCase(), { reliable: true });
      hostConn.on('open', () => {
        NET.opened = true; clearTimeout(t); NET.myId = peer.id; hostConn.send({ t: 'hello', name }); on.open(peer.id);
        seen.host = Date.now(); stopBeat(); seen.host = Date.now();
        beat = setInterval(() => { if (Date.now() - seen.host > LOST_MS) lost(); }, BEAT_MS);
      });
      hostConn.on('data', d => {
        if (!d || typeof d !== 'object') return;
        seen.host = Date.now();
        if (d.t === 'ping') { NET.toHost({ t: 'pong' }); return; }
        on.msg(d);
      });
      hostConn.on('close', lost);
      hostConn.on('error', e => on.error(e));
    });
    peer.on('error', e => { clearTimeout(t); on.error(e); });
  }
  NET.send = (id, data) => { const c = conns[id]; if (c && c.open) try { c.send(data); } catch (e) { /* dropped */ } };
  NET.broadcast = data => { for (const k in conns) NET.send(k, data); };
  NET.toHost = data => { if (hostConn && hostConn.open) try { hostConn.send(data); } catch (e) { /* dropped */ } };
  NET.peers = () => Object.keys(conns).filter(k => conns[k].open);
  // a guest closing the tab says goodbye, so the host hands the house to a CPU at once
  root.addEventListener('pagehide', () => { if (NET.role === 'client') NET.toHost({ t: 'bye' }); });
  NET.close = function () { if (NET.role === 'client') NET.toHost({ t: 'bye' }); stopBeat(); try { if (peer) peer.destroy(); } catch (e) { /* ignore */ } peer = null; conns = {}; hostConn = null; NET.role = null; NET.code = null; NET.opened = false; };
  NET.explain = function (e) {
    const t = e && e.type;
    if (t === 'peer-unavailable') return 'No game with that code. Check the code and that the host is still waiting.';
    if (t === 'unavailable-id') return 'That room code is taken. Try hosting again.';
    if (t === 'browser-incompatible') return 'This browser cannot make peer-to-peer connections.';
    let framed = false; try { framed = root.top !== root.self; } catch (x) { framed = true; }
    const code = ' (error: ' + (t || 'unknown') + ')';
    if (framed) return 'This page is shown inside another site, which blocks online play. Open the game in its own browser tab.' + code;
    if (t === 'webrtc' || t === 'negotiation-failed') return 'The connection between the two players failed. A firewall or VPN may block direct connections; try another network.' + code;
    return 'Could not reach the matchmaking service (0.peerjs.com) after three tries. Something on this computer or network is blocking it: an ad blocker or privacy extension, a VPN, or a school or office firewall. Try turning extensions off for this site, another browser, or another network such as a phone hotspot.' + code;
  };
  root.IMP_NET = NET;
})(typeof window !== 'undefined' ? window : globalThis);
