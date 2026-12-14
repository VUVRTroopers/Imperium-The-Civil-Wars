/* Imperium — online play over WebRTC (PeerJS). The host runs the game; guests send commands and receive state. */
(function (root) {
  'use strict';
  const NET = {};
  const PREFIX = 'imperium-civilwars-';
  let peer = null, conns = {}, hostConn = null;
  NET.available = () => typeof root.Peer === 'function' && typeof root.RTCPeerConnection === 'function';
  function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  function guard(on, ms) { // the broker may be unreachable (blocked network or sandboxed page)
    return setTimeout(() => { if (!NET.opened) on.error({ type: 'timeout' }); }, ms || 12000);
  }
  NET.host = function (on) {
    NET.close(); NET.role = 'host'; NET.opened = false;
    const code = newCode();
    let t;
    try { peer = new root.Peer(PREFIX + code, { debug: 0 }); } catch (e) { on.error(e); return; }
    t = guard(on);
    peer.on('open', () => { NET.opened = true; clearTimeout(t); NET.code = code; on.open(code); });
    peer.on('connection', conn => {
      conn.on('open', () => { conns[conn.peer] = conn; });
      conn.on('data', d => {
        if (!d || typeof d !== 'object') return;
        if (d.t === 'hello') on.join(conn.peer, String(d.name || 'Player').slice(0, 24));
        else on.msg(conn.peer, d);
      });
      conn.on('close', () => { delete conns[conn.peer]; on.leave(conn.peer); });
      conn.on('error', () => { /* close follows */ });
    });
    peer.on('error', e => { clearTimeout(t); on.error(e); });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* ignore */ } });
  };
  NET.join = function (code, name, on) {
    NET.close(); NET.role = 'client'; NET.opened = false;
    let t;
    try { peer = new root.Peer(undefined, { debug: 0 }); } catch (e) { on.error(e); return; }
    t = guard(on);
    peer.on('open', () => {
      hostConn = peer.connect(PREFIX + String(code).trim().toUpperCase(), { reliable: true });
      hostConn.on('open', () => { NET.opened = true; clearTimeout(t); NET.myId = peer.id; hostConn.send({ t: 'hello', name }); on.open(peer.id); });
      hostConn.on('data', d => { if (d && typeof d === 'object') on.msg(d); });
      hostConn.on('close', () => on.close());
      hostConn.on('error', e => on.error(e));
    });
    peer.on('error', e => { clearTimeout(t); on.error(e); });
  };
  NET.send = (id, data) => { const c = conns[id]; if (c && c.open) try { c.send(data); } catch (e) { /* dropped */ } };
  NET.broadcast = data => { for (const k in conns) NET.send(k, data); };
  NET.toHost = data => { if (hostConn && hostConn.open) try { hostConn.send(data); } catch (e) { /* dropped */ } };
  NET.peers = () => Object.keys(conns).filter(k => conns[k].open);
  NET.close = function () { try { if (peer) peer.destroy(); } catch (e) { /* ignore */ } peer = null; conns = {}; hostConn = null; NET.role = null; NET.code = null; NET.opened = false; };
  NET.explain = function (e) {
    const t = e && e.type;
    if (t === 'peer-unavailable') return 'No game with that code. Check the code and that the host is still waiting.';
    if (t === 'unavailable-id') return 'That room code is taken. Try hosting again.';
    if (t === 'browser-incompatible') return 'This browser cannot make peer-to-peer connections.';
    return 'Could not reach the online matchmaking service. Online play needs an internet connection and does not work inside sandboxed previews — open the downloaded game files in a browser instead.';
  };
  root.IMP_NET = NET;
})(typeof window !== 'undefined' ? window : globalThis);
