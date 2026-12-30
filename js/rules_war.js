/* Imperium — movement, reachability, battles, conquest, sacking, Sicarius missions. */
(function (root) {
  'use strict';
  const R = root.IMP_RULES;
  const { rnd, d100, log, fx, card, H, reg, rs, unitsAt, unitsOf, newUnit, killUnit, cargoOf, addAppr, hostile, mayAttack, friendly,
    bound, truce, tkey, hasBonus, religionOf, isShip, isSpy, isLand, onLand } = R._i;
  const { UNITS, FACTIONS, SIC_LV, TYPE_INFO } = R;

  const combat = u => !isSpy(u) && !u.sicAboard;
  function hostileHere(S, hid, rid, naval) {
    return unitsAt(S, rid, u => u.owner !== hid && combat(u) && (naval ? isShip(u) : onLand(u)) && hostile(S, hid, u.owner));
  }
  R.hostileHere = hostileHere;

  // What kind of entry is `rid` for house hid moving land units?
  function landEntry(S, hid, rid) {
    const st = S.regions[rid], enemies = hostileHere(S, hid, rid, false);
    if (enemies.length) {
      const owners = [...new Set(enemies.map(u => u.owner))];
      if (owners.some(o => !mayAttack(S, hid, o))) return 'blocked';
      return 'attack';
    }
    if (rid === 'noricum') return 'move';
    if (!st.owner) return 'claim';
    if (st.owner === hid || friendly(S, hid, st.owner)) return 'move';
    if (!mayAttack(S, hid, st.owner)) return 'blocked';
    return 'capture';
  }
  R.landEntry = landEntry;
  function passable(S, hid, rid) { const e = landEntry(S, hid, rid); return e === 'move'; }

  // Reachability for a selection of units. Returns { regionId: {kind, path} }
  R.reach = function (S, hid, ids) {
    const us = ids.map(id => S.units[id]).filter(Boolean);
    const out = {};
    if (!us.length || S.round === 1) return out;
    if (us.some(u => u.owner !== hid || u.watch || u.garrison)) return out;
    const mv = Math.min(...us.map(u => u.mv));
    if (mv <= 0) return out;
    const loc = us[0].loc; if (us.some(u => u.loc !== loc)) return out;
    const spies = us.every(isSpy), ships = us.every(isShip);
    if (us.some(isSpy) && !spies) return out;
    const aboard = us.every(u => !!u.ship);
    if (us.some(u => !!u.ship) && !aboard) return out;
    if (ships) {
      bfs(loc, mv, x => reg(x).seaAdj, x => !hostileHere(S, hid, x, true).length, (x, path) => { out[x] = { kind: hostileHere(S, hid, x, true).length ? 'naval' : 'sail', path }; });
      return out;
    }
    if (aboard) { // disembark (also spies aboard)
      for (const t of reg(loc).landAdj) {
        if (spies) { out[t] = { kind: 'land', path: [loc, t] }; continue; }
        const e = landEntry(S, hid, t); if (e === 'blocked') continue;
        out[t] = { kind: e === 'attack' ? 'attack' : e === 'claim' || e === 'capture' ? e : 'land', path: [loc, t], amphib: true };
      }
      return out;
    }
    // on land
    if (spies) {
      bfs(loc, mv, x => reg(x).landAdj, () => true, (x, path) => { out[x] = { kind: 'move', path }; });
    } else {
      bfs(loc, mv, x => reg(x).landAdj, x => passable(S, hid, x), (x, path) => {
        const e = landEntry(S, hid, x); if (e === 'blocked') return;
        out[x] = { kind: e, path };
      });
    }
    // embark onto own ships in adjacent seas
    const need = us.length;
    for (const z of reg(loc).seaAdj) {
      const free = unitsAt(S, z, u => u.owner === hid && isShip(u) && !u.sicAboard).reduce((a, sh) => a + (UNITS[sh.type].cap - cargoOf(S, sh).length), 0);
      if (free >= need) out[z] = { kind: 'embark', path: [loc, z] };
    }
    return out;
  };
  function bfs(start, max, nbrs, canPass, visit) {
    const prev = { [start]: null }, depth = { [start]: 0 }, q = [start];
    while (q.length) {
      const x = q.shift();
      if (depth[x] >= max) continue;
      for (const y of nbrs(x)) {
        if (y in prev) continue;
        prev[y] = x; depth[y] = depth[x] + 1;
        const path = []; let c = y; while (c) { path.unshift(c); c = prev[c]; }
        visit(y, path);
        if (canPass(y)) q.push(y);
      }
    }
  }

  // ------------------------------------------------------------------ move command
  R.move = function (S, hid, ids, to) {
    if (S.round === 1) return { ok: false, err: 'No movement or attacks on the first turn.' };
    if (S.battle) return { ok: false, err: 'A battle is in progress.' };
    const opts = R.reach(S, hid, ids);
    const o = opts[to]; if (!o) return { ok: false, err: 'Those units cannot reach there.' };
    const us = ids.map(id => S.units[id]);
    const from = us[0].loc, steps = o.path.length - 1;
    const prevStep = o.path[o.path.length - 2];
    if (o.kind === 'embark') {
      const ships = unitsAt(S, to, u => u.owner === hid && isShip(u) && !u.sicAboard);
      for (const u of us) {
        const sh = ships.find(s => UNITS[s.type].cap > cargoOf(S, s).length);
        u.ship = sh.id; u.loc = to; u.mv -= 1;
      }
      log(S, hid, 'ship', us.length + ' unit(s) embark at ' + reg(from).name + ' into ' + reg(to).name + '.');
      fx(S, { type: 'move', units: ids, path: [from, to], owner: hid });
      return { ok: true };
    }
    if (o.kind === 'sail' || o.kind === 'naval') {
      for (const u of us) { u.mv -= steps; u.loc = to; for (const c of cargoOf(S, u)) c.loc = to; }
      fx(S, { type: 'move', units: ids, path: o.path, owner: hid });
      if (o.kind === 'naval') {
        log(S, hid, 'ship', 'The fleet sails from ' + reg(from).name + ' to attack in ' + reg(to).name + '.');
        for (const u of us) u.origin = prevStep;
        R.startBattle(S, hid, ids, to, { origin: prevStep, naval: true });
      } else log(S, hid, 'ship', us.length + ' ship(s) sail from ' + reg(from).name + ' to ' + reg(to).name + '.', { minor: true });
      return { ok: true };
    }
    // land / disembark / spies
    const spies = us.every(isSpy);
    for (const u of us) {
      u.mv -= steps;
      if (u.ship) { const sh = S.units[u.ship]; if (sh && sh.sicAboard === u.id) delete sh.sicAboard; u.origin = u.ship; delete u.ship; u.fromSea = from; } else u.origin = prevStep;
      u.loc = to;
    }
    fx(S, { type: 'move', units: ids, path: o.path, owner: hid });
    if (spies) { log(S, hid, 'dagger', 'A Sicarius slips into ' + reg(to).name + '.', { minor: true, private: hid }); return { ok: true }; }
    const verb = o.amphib ? 'land' : 'march';
    if (o.kind === 'attack') {
      log(S, hid, 'swords', us.length + ' unit(s) ' + verb + ' from ' + reg(from).name + ' to attack ' + reg(to).name + '.');
      R.startBattle(S, hid, ids, to, { origin: o.amphib ? from : prevStep, amphib: !!o.amphib });
      return { ok: true };
    }
    log(S, hid, 'boot', us.length + ' unit(s) ' + verb + ' from ' + reg(from).name + ' to ' + reg(to).name + '.', { minor: true });
    if (o.kind === 'claim' || o.kind === 'capture') conquest(S, hid, to, [], prevStep);
    for (const u of us) delete u.fromSea;
    return { ok: true };
  };

  // ------------------------------------------------------------------ attack in place
  // An army sharing a territory with another house's army (after a truce, say) may attack it where it stands.
  // Only units that have not moved this turn may strike; a truce with the target is broken; there is no line of retreat.
  R.attackHereUnits = function (S, hid, rid, target) {
    if (S.phase !== 'play' || S.battle || S.round === 1 || reg(rid).type !== 'land') return [];
    if (!H(S, target) || H(S, target).skipped || !mayAttack(S, hid, target)) return [];
    if (!unitsAt(S, rid, u => u.owner === target && combat(u) && onLand(u)).length) return [];
    return unitsAt(S, rid, u => u.owner === hid && combat(u) && onLand(u) && !u.watch && !u.garrison && u.mv > 0 && u.mv >= (UNITS[u.type].mv || 0)).map(u => u.id);
  };
  R.attackHere = function (S, hid, ids, rid, target) {
    if (H(S, target) && !mayAttack(S, hid, target)) return { ok: false, err: 'You may not attack House ' + H(S, target).name + ': a marriage alliance or an oath of fealty binds you.' };
    const ok = R.attackHereUnits(S, hid, rid, target);
    const use = (ids && ids.length ? ids : ok).filter(id => ok.includes(id));
    if (!use.length) return { ok: false, err: 'No unit here can attack: only units that have not moved this turn may strike.' };
    if (truce(S, hid, target)) { delete S.truces[tkey(hid, target)]; log(S, hid, 'scroll', 'House ' + H(S, hid).name + ' breaks its truce with ' + H(S, target).name + '.', { big: true }); fx(S, { type: 'truceBroken', a: hid, b: target }); }
    const us = use.map(id => S.units[id]);
    for (const u of us) { u.mv = 0; u.origin = rid; }
    log(S, hid, 'swords', us.length + ' unit(s) of House ' + H(S, hid).name + ' turn on House ' + H(S, target).name + ' in ' + reg(rid).name + '.', { big: true });
    R.startBattle(S, hid, use, rid, { origin: rid, noRetreat: true });
    return { ok: true };
  };

  // ------------------------------------------------------------------ take in place
  // An army standing in another house's territory that nobody defends (it marched in under a truce, say) may take it
  // where it stands, as if it had just marched in: the land changes hands and a city there is sacked.
  R.seizeHereUnits = function (S, hid, rid) {
    const st = S.regions[rid];
    if (S.phase !== 'play' || S.battle || S.round === 1 || reg(rid).type !== 'land' || rid === 'noricum' || !st || st.owner === hid) return [];
    if (st.owner && (!H(S, st.owner) || !mayAttack(S, hid, st.owner))) return [];
    if (st.owner && unitsAt(S, rid, u => u.owner === st.owner && combat(u) && onLand(u)).length) return []; // its army is here: attack it instead
    if (hostileHere(S, hid, rid, false).length) return [];
    return unitsAt(S, rid, u => u.owner === hid && combat(u) && onLand(u) && !u.watch && !u.garrison && u.mv > 0 && u.mv >= (UNITS[u.type].mv || 0)).map(u => u.id);
  };
  R.seizeHere = function (S, hid, ids, rid) {
    const st = S.regions[rid], o = st && st.owner;
    if (o === hid) return { ok: false, err: 'This territory is already yours.' };
    if (o && H(S, o) && !mayAttack(S, hid, o)) return { ok: false, err: 'You may not take land from House ' + H(S, o).name + ': a marriage alliance or an oath of fealty binds you.' };
    const ok = R.seizeHereUnits(S, hid, rid);
    const use = (ids && ids.length ? ids : ok).filter(id => ok.includes(id));
    if (!use.length) return { ok: false, err: 'No unit here can take the territory: only units that have not moved this turn may, and no army may stand in their way.' };
    if (o && truce(S, hid, o)) { delete S.truces[tkey(hid, o)]; log(S, hid, 'scroll', 'House ' + H(S, hid).name + ' breaks its truce with ' + H(S, o).name + '.', { big: true }); fx(S, { type: 'truceBroken', a: hid, b: o }); }
    for (const id of use) { S.units[id].mv = 0; S.units[id].origin = rid; }
    conquest(S, hid, rid, [], rid);
    return { ok: true };
  };

  // ------------------------------------------------------------------ battle
  function atkOf(S, u, foe) {
    let a = UNITS[u.type].atk;
    const o = u.owner;
    if (!H(S, o)) return a;
    const fo = foe.owner;
    const fRel = religionOf(S, fo);
    if (hasBonus(S, o, 'aurelian') && R.isFaction(fo) && fo !== 'picts') a += 10; // the manual's list leaves out the Picts
    if (hasBonus(S, o, 'flavius') && fo === 'rebels') a += 30;
    if (hasBonus(S, o, 'theodosius') && H(S, o).religion === 'christianity' && fRel !== 'christianity') a += 10;
    if (hasBonus(S, o, 'maximus') && isShip(u)) a += 10;
    return a;
  }
  function defOf(S, u, foe) {
    let d = UNITS[u.type].def;
    const o = u.owner;
    if (u.watch || (u.loc === 'noricum' && R.isFaction(foe.owner) && foe.owner === 'huns')) d += R.watchDefMod(S);
    if (!H(S, o)) return d;
    const V = S.cfg && S.cfg.variant; // variant switch (off by default): defenders of their own city fight from the walls
    if (V && V.cityDef && S.regions[u.loc] && S.regions[u.loc].owner === o && S.regions[u.loc].city) d += V.cityDef;
    if (hasBonus(S, o, 'julian') && H(S, o).religion !== 'christianity' && religionOf(S, foe.owner) === 'christianity') d += 10;
    return d;
  }
  R.atkOf = atkOf; R.defOf = defOf;

  R.startBattle = function (S, att, ids, rid, opt) {
    opt = opt || {};
    const naval = !!opt.naval;
    const defs = unitsAt(S, rid, u => u.owner !== att && combat(u) && (naval ? isShip(u) : onLand(u)) && hostile(S, att, u.owner));
    const B = {
      id: 'b' + (S.nextId++), region: rid, naval, att, attUnits: ids.slice(), defUnits: defs.map(u => u.id), origin: opt.origin || rid,
      amphib: !!opt.amphib, noRetreat: !!opt.noRetreat, rounds: [], status: 'await', roster: {}, round0: S.round, auto: !!opt.auto, invasion: !!opt.invasion,
      kills: {}, losses: {}, defOwners: [...new Set(defs.map(u => u.owner))], massacre: opt.massacre || 0
    };
    for (const id of B.attUnits.concat(B.defUnits)) { const u = S.units[id]; B.roster[id] = { type: u.type, owner: u.owner }; }
    // truces are broken by attacking
    for (const o of B.defOwners) if (truce(S, att, o)) { delete S.truces[tkey(att, o)]; log(S, att, 'scroll', 'House ' + H(S, att).name + ' breaks its truce with ' + H(S, o).name + '.', { big: true }); fx(S, { type: 'truceBroken', a: att, b: o }); }
    S.battle = B;
    fx(S, { type: 'battleStart', region: rid, att, naval, battle: B.id, origin: B.origin });
    if (!B.defUnits.length) { finish(S); return B; }
    const isAI = !H(S, att) || H(S, att).ctrl !== 'human';
    if (opt.auto || isAI) { B.auto = true; R.resolveAuto(S); }
    return B;
  };

  function aliveIds(S, list) { return list.filter(id => S.units[id]); }
  // Each side rolls against one stat in every roll it makes: the attacking side against Attack, the side
  // defending the territory against Defence, whether striking, blocking, striking back or counter-striking.
  function strike(S, s, t, sAtt) { // s strikes t; sAtt: s is on the attacking side. Returns {hit, block, kill, rolls}
    const need = sAtt ? atkOf(S, s, t) : defOf(S, s, t), r1 = d100(S), hit = r1 <= need;
    const a = s, d = t;
    let r2 = 0, needB = sAtt ? defOf(S, t, s) : atkOf(S, t, s), block = false;
    if (hit) { r2 = d100(S); block = r2 <= needB; }
    return { a: a.id, d: d.id, r1, need, r2, needB, hit, block, kill: hit && !block };
  }
  function duel(S, a, d) {
    const ev = [];
    const s1 = strike(S, a, d, true); ev.push(s1);
    let deadA = false, deadD = false;
    if (s1.kill) {
      deadD = true;
      const c = strike(S, d, a, false); c.counter = true; ev.push(c); if (c.kill) deadA = true;
    } else {
      const s2 = strike(S, d, a, false); ev.push(s2);
      if (s2.kill) { deadA = true; const c = strike(S, a, d, true); c.counter = true; ev.push(c); if (c.kill) deadD = true; }
    }
    return { a: a.id, d: d.id, ev, deadA, deadD };
  }

  function recordKill(S, B, victim, killerOwner) {
    const vo = victim.owner;
    B.losses[vo] = (B.losses[vo] || 0) + 1;
    B.kills[killerOwner] = (B.kills[killerOwner] || 0) + 1;
    const kh = H(S, killerOwner), vh = H(S, vo);
    if (kh && !kh.skipped) {
      addAppr(S, killerOwner, vo === 'rebels' ? 3 : 1, 'Kill'); kh.stats.kills++;
      if (kh.religion === 'imperial') kh.denarii += 1;
    }
    // troops given to the Imperial Watch belong to the Watch now: their deaths cost the house that sent them no approval
    if (vh && !vh.skipped) { if (!victim.watch) addAppr(S, vo, killerOwner === 'rebels' ? -4 : -2, 'Loss'); vh.stats.losses++; }
  }

  R.battleRound = function (S) {
    const B = S.battle; if (!B) return;
    const A = aliveIds(S, B.attUnits).map(id => S.units[id]), D = aliveIds(S, B.defUnits).map(id => S.units[id]);
    if (!A.length || !D.length) return finish(S);
    const n = Math.max(A.length, D.length);
    const dead = new Set(), duels = [];
    const pick = (arr, i) => { for (let k = 0; k < arr.length; k++) { const u = arr[(i + k) % arr.length]; if (!dead.has(u.id)) return u; } return null; };
    for (let i = 0; i < n; i++) {
      const a = pick(A, i), d = pick(D, i); if (!a || !d) break;
      const r = duel(S, a, d); duels.push(r);
      if (r.deadA) dead.add(a.id); if (r.deadD) dead.add(d.id);
    }
    B.rounds.push(duels);
    // apply deaths
    for (const du of duels) {
      for (const [victimId, killerId] of [[du.d, du.a], [du.a, du.d]]) {
        const dies = victimId === du.d ? du.deadD : du.deadA;
        if (!dies) continue;
        const v = S.units[victimId]; if (!v) continue;
        const killer = B.roster[killerId];
        recordKill(S, B, v, killer.owner);
        if (B.naval && isShip(v) && H(S, killer.owner) && hasBonus(S, killer.owner, 'maximus')) {
          const roll = d100(S);
          if (roll % 2 === 1) {
            for (const c of cargoOf(S, v)) killUnit(S, c);
            v.owner = killer.owner; v.mv = 0;
            B.attUnits = B.attUnits.filter(x => x !== v.id); B.defUnits = B.defUnits.filter(x => x !== v.id);
            B.captured = (B.captured || 0) + 1;
            log(S, killer.owner, 'ship', 'Dominari Fluctus: a beaten ' + UNITS[v.type].name + ' is seized for the fleet (rolled ' + roll + ', odd).');
            continue;
          }
        }
        killUnit(S, v);
      }
    }
    fx(S, { type: 'battleRound', region: B.region, n: B.rounds.length, battle: B.id });
    const A2 = aliveIds(S, B.attUnits), D2 = aliveIds(S, B.defUnits);
    if (!A2.length || !D2.length) finish(S);
  };

  R.battleRetreat = function (S) {
    const B = S.battle; if (!B) return;
    if (B.noRetreat) return { ok: false, err: 'There is no line of retreat.' };
    const A = aliveIds(S, B.attUnits).map(id => S.units[id]);
    if (B.amphib) {
      const ship = S.units[A[0] && A[0].origin];
      if (!ship || ship.loc !== B.origin) return { ok: false, err: 'No ship to retreat to.' };
      if (UNITS[ship.type].cap - R.cargoOf(S, ship).length < A.length) return { ok: false, err: 'Not enough room aboard.' };
      for (const u of A) { u.loc = ship.loc; u.ship = ship.id; u.mv = 0; delete u.fromSea; }
    } else for (const u of A) { u.loc = B.origin; u.mv = 0; }
    B.result = 'retreat';
    finish(S, true);
    return { ok: true };
  };

  R.resolveAuto = function (S) {
    let guard = 0;
    while (S.battle && guard++ < 200) {
      const B = S.battle;
      if (B.rounds.length >= 1 && shouldRetreat(S, B)) { const r = R.battleRetreat(S); if (r && r.ok) break; }
      R.battleRound(S);
    }
  };
  function power(S, ids, foes, side) {
    let p = 0;
    for (const id of ids) { const u = S.units[id]; if (!u) continue; p += (UNITS[u.type].atk + UNITS[u.type].def) / 2; }
    return p;
  }
  function shouldRetreat(S, B) {
    const h = H(S, B.att); if (!h || h.ctrl === 'human') return false;
    if (B.amphib || B.naval) return false;
    const a = power(S, aliveIds(S, B.attUnits)), d = power(S, aliveIds(S, B.defUnits));
    return a < d * 0.6;
  }

  function finish(S, retreated) {
    const B = S.battle; if (!B) return;
    const A = aliveIds(S, B.attUnits), D = aliveIds(S, B.defUnits);
    B.status = 'done';
    B.result = retreated ? 'retreat' : (A.length && !D.length ? 'att' : 'def');
    const rn = reg(B.region).name;
    const an = H(S, B.att) ? 'House ' + H(S, B.att).name : FACTIONS[B.att].name;
    const dn = B.defOwners.map(o => H(S, o) ? 'House ' + H(S, o).name : FACTIONS[o].name).join(' & ') || 'no one';
    const tally = Object.keys(B.losses).map(o => (H(S, o) ? H(S, o).name : FACTIONS[o].name) + ' lost ' + B.losses[o]).join(', ');
    const attPl = !H(S, B.att);
    const txt = B.result === 'att' ? an + (attPl ? ' win' : ' wins') + ' the battle of ' + rn + ' against ' + dn + '.' : B.result === 'retreat' ? an + (attPl ? ' retreat' : ' retreats') + ' from ' + rn + '.' : dn + (B.defOwners.length > 1 || (B.defOwners[0] && !H(S, B.defOwners[0])) ? ' hold ' : ' holds ') + rn + ' against ' + an + '.';
    log(S, H(S, B.att) ? B.att : (B.defOwners.find(o => H(S, o)) || null), 'swords', txt + (tally ? ' (' + tally + ')' : '') + ' [' + B.rounds.length + ' round' + (B.rounds.length === 1 ? '' : 's') + ']', { battle: B.id, big: true, region: B.region });
    S.lastBattle = B;
    S.battles = S.battles || []; S.battles.push(B); if (S.battles.length > 12) S.battles.shift();
    S.battle = null;
    fx(S, { type: 'battleEnd', region: B.region, result: B.result, att: B.att, battle: B.id });
    for (const id of A) { const u = S.units[id]; if (u) { delete u.fromSea; } }
    if (B.result === 'att') {
      if (!B.naval) {
        if (H(S, B.att)) conquest(S, B.att, B.region, B.defOwners, B.origin);
        else R.raidSack(S, B.att, B.region);
      }
    } else if (B.result === 'def' && B.amphib) { /* drowned/defeated */ }
  }

  // ------------------------------------------------------------------ conquest
  function sack(S, hid, rid, rebelHeld, prevOwner) {
    const c = S.regions[rid].city;
    const loot = Math.ceil(c.size / 2), before = c.size;
    c.size = Math.max(1, Math.floor(c.size / 2)); c.sackedR = S.round;
    const h = H(S, hid); h.denarii += loot; h.stats.sacks++;
    const V = S.cfg && S.cfg.variant;
    const gain = V && V.sackGainScale ? R.sackAppr(S, rebelHeld ? 30 : 20, before, c.size) : (rebelHeld ? 30 : 20), pen = R.sackAppr(S, 20, before, c.size);
    if (gain) addAppr(S, hid, gain, 'Sack');
    if (pen && prevOwner && prevOwner !== hid && H(S, prevOwner) && !H(S, prevOwner).skipped) addAppr(S, prevOwner, -pen, 'City sacked');
    log(S, hid, 'fire', 'House ' + h.name + ' sacks ' + reg(rid).name + ': +' + loot + ' denarii loot, output ' + before + ' → ' + c.size + ', approval +' + gain + (prevOwner && prevOwner !== hid && H(S, prevOwner) && !H(S, prevOwner).skipped ? '; House ' + H(S, prevOwner).name + ' −' + pen : '') + '.', { big: true, region: rid });
    fx(S, { type: 'sack', region: rid, by: hid, before, after: c.size, loot, prev: prevOwner || null });
  }
  function conquest(S, hid, rid, beaten, from) { // from: where the conqueror came from (for the board's animation only)
    const st = S.regions[rid];
    if (rid === 'noricum') return;
    const h = H(S, hid);
    if (st.city && st.city.revolt && st.owner === hid) {
      st.city.revolt = false; sack(S, hid, rid, true, hid);
      log(S, hid, 'flag', reg(rid).name + ' is back under the standards of House ' + h.name + '.');
      return;
    }
    if (st.owner === hid) { if (beaten.length) st.cleared = true; return; }
    const prev = st.owner;
    if (prev && H(S, prev) && friendly(S, hid, prev)) return;
    const rebelHeld = !prev || (st.city && st.city.revolt) || beaten.includes('rebels');
    st.owner = hid; st.cleared = true;
    if (st.city) {
      st.city.revolt = false;
      sack(S, hid, rid, rebelHeld, prev);
      if (prev && H(S, prev)) {
        if (H(S, prev).skipped && st.city.capitalOf === prev) log(S, hid, 'crown', 'The capital of absent House ' + H(S, prev).name + ' falls. It sends no more troops to Noricum.', { big: true });
        card(S, prev, { icon: 'fire', title: reg(rid).name + ' is lost', text: 'House ' + h.name + ' has taken and sacked ' + reg(rid).name + '.', kind: 'war', region: rid });
      }
    } else log(S, hid, 'flag', 'House ' + h.name + ' claims ' + reg(rid).name + (prev && H(S, prev) ? ' from House ' + H(S, prev).name : '') + '.', { region: rid });
    fx(S, { type: 'claim', region: rid, h: hid, prev: prev || null, from: from || null });
    R.checkElimination(S);
  }
  R.conquest = conquest;

  // ------------------------------------------------------------------ Sicarius
  R.spyOptions = function (S, hid, uid) {
    const u = S.units[uid]; const out = [];
    if (!u || u.owner !== hid || !isSpy(u) || u.acted) return out;
    const here = u.loc, isLandHere = reg(here).type === 'land';
    const others = unitsAt(S, here, x => x.id !== u.id && (isLandHere ? onLand(x) : true));
    const houseHere = [...new Set(others.filter(x => !isSpy(x) && H(S, x.owner) && !H(S, x.owner).skipped).map(x => x.owner))];
    if (isLandHere) {
      for (const o of houseHere) out.push({ mission: 'assassinate', target: o });
      if (others.some(x => !isSpy(x) && x.owner !== hid && H(S, x.owner))) out.push({ mission: 'killunit' });
      const st = S.regions[here];
      if (st.city && st.owner && st.owner !== hid && H(S, st.owner)) out.push({ mission: 'sabotage', target: st.owner });
      for (const z of reg(here).seaAdj) if (unitsAt(S, z, x => isShip(x) && x.owner !== hid && H(S, x.owner)).length) { out.push({ mission: 'steal', sea: z }); }
      const foreignArmies = houseHere.filter(o => o !== hid);
      if (others.some(x => x.owner === hid && !isSpy(x)) && foreignArmies.some(o => mayAttack(S, hid, o))) out.push({ mission: 'turncoat' });
    }
    if (others.some(x => isSpy(x) && x.owner !== hid)) { out.push({ mission: 'counterspy' }); out.push({ mission: 'turn' }); }
    if (!isLandHere && others.some(x => isSpy(x) && x.owner !== hid)) { /* already added */ }
    return out;
  };

  R.spy = function (S, hid, c) {
    const u = S.units[c.unit];
    if (!u || u.owner !== hid || !isSpy(u)) return { ok: false, err: 'No such Sicarius.' };
    if (u.acted) return { ok: false, err: 'This Sicarius has already acted this turn.' };
    const opts = R.spyOptions(S, hid, u.id);
    const loc0 = u.loc;
    if (!opts.some(o => o.mission === c.mission)) return { ok: false, err: 'Mission not possible here.' };
    const L = SIC_LV[u.lvl];
    const r1 = d100(S); let ok = r1 < L.ok;
    let r1b = null;
    if (c.mission === 'turn') { r1b = d100(S); ok = ok && r1b < L.ok; }
    const r2 = d100(S); const caught = !(r2 < L.safe);
    u.acted = true;
    let victimHouse = null, ownChar = false, text = '', tname = null; // tname: presentation only (who was struck)
    const lvName = 'level ' + u.lvl + ' Sicarius';
    const rollTxt = ' [success <' + L.ok + ': ' + r1 + (r1b !== null ? ' & ' + r1b : '') + '; evade <' + L.safe + ': ' + r2 + ']';
    switch (c.mission) {
      case 'assassinate': {
        const ch = S.chars[c.char];
        if (!ch || !ch.alive || ch.house !== c.target || ch.role === 'watch') return { ok: false, err: 'Pick a family member.' };
        victimHouse = ch.house; ownChar = ch.house === hid; tname = ch.name;
        if (ok) {
          const pg = unitsOf(S, ch.house, x => x.type === 'PG').length > 0;
          const isC = ch.role === 'caesar';
          text = 'A ' + lvName + ' of House ' + H(S, hid).name + ' murders ' + ch.name + ' of House ' + H(S, ch.house).name + '.';
          if (H(S, hid).religion === 'imperial') H(S, hid).denarii += 1;
          if (!ownChar) {
            const pen = isC ? -20 : (ch.role === 'heir' ? -10 : 0);
            if (pen) { const adj = pg ? Math.round(pen * 0.8) : pen; addAppr(S, ch.house, adj, 'Assassination'); text += ' House ' + H(S, ch.house).name + ' approval ' + adj + (pg ? ' (Praetorians soften it)' : '') + '.'; }
          }
          if (isC) { card(S, ch.house, { icon: 'dagger', title: ch.name + ' assassinated', text: 'Caesar has been murdered by a Sicarius' + (ownChar ? ' of his own house' : '') + '.', kind: 'death' }); log(S, hid, 'dagger', text + rollTxt, { big: true }); fx(S, { type: 'death', h: ch.house, name: ch.name, cause: 'assassinated' }); R.succession(S, ch.house, ch, 'assassinated'); text = null; }
          else { ch.alive = false; ch.role = 'gone'; ch.died = S.round; if (ch.spouse && S.chars[ch.spouse]) S.chars[ch.spouse].spouse = null; ch.spouse = null; }
        } else text = 'A Sicarius fails to reach ' + ch.name + ' of House ' + H(S, ch.house).name + '.';
        break;
      }
      case 'killunit': {
        const t = S.units[c.targetUnit];
        if (!t || t.loc !== u.loc || t.owner === hid || isSpy(t) || !H(S, t.owner)) return { ok: false, err: 'Pick a unit here.' };
        victimHouse = H(S, t.owner) ? t.owner : null;
        if (ok) { text = 'A Sicarius of House ' + H(S, hid).name + ' assassinates a unit of ' + (H(S, t.owner) ? 'House ' + H(S, t.owner).name : FACTIONS[t.owner].name) + ' (' + UNITS[t.type].name + ') in ' + reg(u.loc).name + '.'; const fakeB = { losses: {}, kills: {} }; recordKill(S, fakeB, t, hid); killUnit(S, t); }
        else text = 'A Sicarius fails to assassinate a unit in ' + reg(u.loc).name + '.';
        break;
      }
      case 'sabotage': {
        const st = S.regions[u.loc]; victimHouse = st.owner;
        if (ok) { const b = st.city.size; st.city.size = Math.max(1, st.city.size - 1); text = 'Sabotage in ' + reg(u.loc).name + ': output ' + b + ' → ' + st.city.size + '.'; }
        else text = 'A sabotage attempt in ' + reg(u.loc).name + ' fails.';
        break;
      }
      case 'steal': {
        const z = c.sea; const t = S.units[c.targetUnit];
        if (!t || !isShip(t) || t.loc !== z || t.owner === hid || !reg(u.loc).seaAdj.includes(z)) return { ok: false, err: 'Pick an adjacent ship.' };
        victimHouse = t.owner;
        if (ok) {
          const cargo = cargoOf(S, t); for (const x of cargo) { recordKill(S, { losses: {}, kills: {} }, x, hid); killUnit(S, x); }
          t.owner = hid; t.mv = 0; t.sicAboard = u.id; u.loc = z; u.ship = t.id; u.mv = 0;
          text = 'A Sicarius of House ' + H(S, hid).name + ' steals a ' + UNITS[t.type].name + ' of House ' + H(S, victimHouse).name + ' in ' + reg(z).name + (cargo.length ? '; ' + cargo.length + ' soldier(s) aboard are killed' : '') + '. The ship joins the navy when he disembarks.';
        } else text = 'A Sicarius fails to steal a ship in ' + reg(z).name + '.';
        break;
      }
      case 'counterspy': case 'turn': {
        const t = S.units[c.targetUnit];
        if (!t || !isSpy(t) || t.loc !== u.loc || t.owner === hid) return { ok: false, err: 'Pick an enemy Sicarius here.' };
        victimHouse = t.owner;
        if (ok) {
          if (c.mission === 'counterspy') { text = 'A Sicarius of House ' + H(S, hid).name + ' kills an enemy Sicarius of House ' + H(S, t.owner).name + ' in ' + reg(u.loc).name + '.'; killUnit(S, t); if (H(S, hid).religion === 'imperial') H(S, hid).denarii += 1; }
          else { text = 'A Sicarius of House ' + H(S, t.owner).name + ' is turned and now serves House ' + H(S, hid).name + '.'; t.owner = hid; t.acted = true; t.mv = 0; }
        } else text = 'A Sicarius fails to ' + (c.mission === 'turn' ? 'turn' : 'kill') + ' an enemy agent in ' + reg(u.loc).name + '.';
        break;
      }
      case 'turncoat': {
        const n = Math.max(1, c.n | 0);
        const mine = unitsAt(S, u.loc, x => x.owner === hid && onLand(x) && !isSpy(x));
        const foes = unitsAt(S, u.loc, x => onLand(x) && !isSpy(x) && x.owner === c.target);
        if (!c.target || !mayAttack(S, hid, c.target) || !foes.length || n > mine.length) return { ok: false, err: 'Invalid turncoat attack.' };
        victimHouse = c.target;
        if (truce(S, hid, c.target)) { delete S.truces[tkey(hid, c.target)]; }
        if (ok) {
          const k = Math.min(n, foes.length);
          for (let i = 0; i < k; i++) { const idx = Math.floor(rnd(S) * foes.length); const v = foes.splice(idx, 1)[0]; recordKill(S, { losses: {}, kills: {} }, v, hid); killUnit(S, v); }
          text = 'Turncoat attack in ' + reg(u.loc).name + '! ' + k + ' unit(s) of House ' + H(S, c.target).name + ' are massacred before they can form up.';
        } else text = 'A turncoat plot in ' + reg(u.loc).name + ' is discovered before it can strike.';
        break;
      }
    }
    // capture
    let fate = '';
    if (caught && S.units[u.id]) {
      if (ownChar || !victimHouse || !H(S, victimHouse) || H(S, victimHouse).skipped || !H(S, victimHouse).alive) { killUnit(S, u); fate = ownChar ? ' He is caught and put to death at the victim\'s insistence.' : ' He is caught and executed.'; }
      else { u.owner = victimHouse; u.acted = true; u.mv = 0; if (u.ship && S.units[u.ship]) { delete S.units[u.ship].sicAboard; } delete u.ship; fate = ' He is caught and defects to House ' + H(S, victimHouse).name + '.'; }
    } else if (ok && S.units[u.id]) { if (u.lvl < 5) { u.lvl++; fate = ' He escapes unseen and rises to level ' + u.lvl + '.'; } else fate = ' He escapes unseen.'; }
    else if (S.units[u.id]) fate = ' He escapes.';
    if (text !== null) log(S, hid, 'dagger', text + fate + rollTxt, { big: ok, spy: true });
    else if (fate) log(S, hid, 'dagger', fate.trim() + rollTxt, { spy: true });
    fx(S, { type: 'spy', ok, caught, region: u.loc, mission: c.mission, h: hid, victim: victimHouse || null, tname });
    if (c.mission === 'turncoat' && ok) {
      const mine = unitsAt(S, loc0, x => x.owner === hid && onLand(x) && !isSpy(x));
      const foesLeft = unitsAt(S, loc0, x => onLand(x) && !isSpy(x) && x.owner === c.target);
      if (foesLeft.length && mine.length) { for (const m of mine) m.origin = loc0; R.startBattle(S, hid, mine.map(m => m.id), loc0, { origin: loc0, noRetreat: true }); }
      else if (!foesLeft.length && mine.length) conquest(S, hid, loc0, [c.target]);
    }
    R.checkElimination(S);
    return { ok: true, success: ok, caught };
  };
})(typeof window !== 'undefined' ? window : globalThis);
