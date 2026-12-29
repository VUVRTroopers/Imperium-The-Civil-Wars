/* Imperium — CPU players. AI.next(S, hid) returns the next command for a CPU house, one at a time,
   so the board can animate each action. Difficulty: easy / normal / hard. */
(function (root) {
  'use strict';
  const R = root.IMP_RULES;
  const { UNITS, SIC_LV, FOREIGN, TYPE_INFO } = R;
  const { H, reg, unitsAt, unitsOf, cargoOf, charsOf, hostile, mayAttack, friendly, bound, truce, isShip, isSpy, isLand, onLand } = R._i;
  const AI = {};
  const DIFF = {
    easy: { sims: 16, thr: 0.5, aggr: 0.15, care: 0.4, fealty: 0.45, accept: 1.3, spy: 0, slack: 0.35, garrison: 2 },
    normal: { sims: 30, thr: 0.68, aggr: 0.45, care: 0.8, fealty: 0.3, accept: 1.8, spy: 0.15, slack: 0.1, garrison: 4 },
    hard: { sims: 50, thr: 0.78, aggr: 0.75, care: 1, fealty: 0.2, accept: 2.4, spy: 0.5, slack: 0, garrison: 6 }
  };
  const mem = {}, pmem = {};
  const ENTRIES = ['belgica', 'thracia', 'syria', 'britannia'];
  const PM = hid => pmem[hid] || (pmem[hid] = {});
  function M(S, hid) {
    let m = mem[hid];
    if (!m || m.round !== S.round || m.seed !== S.seed) m = mem[hid] = { round: S.round, seed: S.seed, n: 0, bad: new Set(), done: {}, moved: new Set() };
    return m;
  }
  const D = (S, hid) => (AI.profiles && AI.profiles[hid]) || DIFF[H(S, hid).ctrl] || DIFF.normal; // AI.profiles: per-house overrides for automated balance tests
  AI.DIFF = DIFF;
  const rand = () => (AI.rng || Math.random)(); // AI.rng: optional seeded source for repeatable test runs

  AI.chooseReligion = function (hid, ctrl) {
    const pref = { aurelian: 'imperial', constantine: 'christianity', julian: 'zoroastrianism', severus: 'baal', theodosius: 'christianity', maximus: 'christianity', flavius: 'imperial', claudius: 'imperial' }[hid];
    if (ctrl === 'easy' && rand() < 0.4) return ['christianity', 'imperial', 'zoroastrianism', 'baal'][Math.floor(rand() * 4)];
    return pref;
  };

  // ------------------------------------------------------------------ evaluation helpers
  function strength(units) { let p = 0; for (const u of units) { const t = UNITS[u.type]; p += (t.atk + t.def) / 2; } return p; }
  function power(S, hid) {
    const inc = R.settle(S, hid, true).gross;
    const army = strength(unitsOf(S, hid, u => !isSpy(u)));
    return inc * 3 + army / 8 + R.ownedRegions(S, hid).length * 4;
  }
  AI.power = power;
  function simWin(S, att, types, defs, region, n) {
    if (!defs.length) return 1;
    let wins = 0;
    const mk = (type, owner) => ({ type, owner, loc: region, id: 'x' });
    const A0 = types.map(t => mk(t, att)), D0 = defs.map(u => Object.assign(mk(u.type, u.owner), { watch: u.watch }));
    const pre = new Map();
    const atk = (a, d) => { const k = a.type + a.owner + '>' + d.type + d.owner; if (!pre.has(k)) pre.set(k, [R.atkOf(S, a, d) / 100, R.defOf(S, d, a) / 100]); return pre.get(k); };
    for (let t = 0; t < n; t++) {
      let A = A0.slice(), Dd = D0.slice();
      for (let round = 0; round < 25 && A.length && Dd.length; round++) {
        const nn = Math.max(A.length, Dd.length), dead = new Set();
        for (let i = 0; i < nn; i++) {
          let a = null, d = null;
          for (let k = 0; k < A.length; k++) { const x = A[(i + k) % A.length]; if (!dead.has(x)) { a = x; break; } }
          for (let k = 0; k < Dd.length; k++) { const x = Dd[(i + k) % Dd.length]; if (!dead.has(x)) { d = x; break; } }
          if (!a || !d) break;
          const [pa, pd] = atk(a, d); // the attacker rolls its Attack in every roll, the defender its Defence
          const hitAD = () => rand() < pa && !(rand() < pd), hitDA = () => rand() < pd && !(rand() < pa);
          if (hitAD()) { dead.add(d); if (hitDA()) dead.add(a); }
          else if (hitDA()) { dead.add(a); if (hitAD()) dead.add(d); }
        }
        A = A.filter(x => !dead.has(x)); Dd = Dd.filter(x => !dead.has(x));
      }
      if (A.length && !Dd.length) wins++;
    }
    return wins / n;
  }
  AI.simWin = simWin;
  const unitScore = u => { const t = UNITS[u.type]; return t.atk * 1.2 + t.def * 0.6; };

  function threatAt(S, hid, rid) { // hostile strength adjacent that could strike this region
    let t = 0;
    for (const n of reg(rid).landAdj) for (const u of unitsAt(S, n, x => onLand(x) && !isSpy(x) && x.owner !== hid && hostile(S, hid, x.owner) && (R.isFaction(x.owner) ? FOREIGN.includes(x.owner) : mayAttack(S, x.owner, hid)))) {
      const t0 = UNITS[u.type]; if (!t0.mv) continue; t += t0.atk;
    }
    return t;
  }
  function garrisonNeed(S, hid, rid, d) {
    const st = S.regions[rid];
    if (reg(rid).type !== 'land' || rid === 'noricum') return 0;
    if (st.owner !== hid) return 0;
    let need = st.city ? 0 : 1;
    if (R.isCapital(S, rid, hid) && ENTRIES.includes(rid) && S.round >= 3) need = Math.max(need, Math.min(d.garrison, 1 + Math.floor(S.round / 3)));
    const th = threatAt(S, hid, rid) * d.care;
    if (th > 0 && st.city) need = Math.max(need, Math.ceil(th / 55) + (R.isCapital(S, rid, hid) ? 1 : 0));
    return need;
  }

  function regionValue(S, hid, rid, kind, d) {
    const r = reg(rid), st = S.regions[rid];
    let v = 0;
    if (kind === 'claim') v = r.kind === 'fringe' ? 10 : 30;
    else if (kind === 'capture') v = 26 + (st.city ? st.city.size * 4 : 0);
    else if (kind === 'attack') {
      const foes = R.hostileHere(S, hid, rid, false);
      const owners = new Set(foes.map(u => u.owner));
      if (st.owner === hid) v = 60; // retake / expel
      else if (owners.has('rebels') || owners.has('barbarians')) v = r.kind === 'fringe' ? 8 + (S.round > 12 ? 10 : 0) : 26 + (st.city ? st.city.size * 3 : 0);
      else if ([...owners].some(o => FOREIGN.includes(o))) v = 34;
      else v = 18 + (st.city ? st.city.size * 4 : 0);
      if (r.kind === 'noricum') v = 20;
    }
    if (r.landAdj.some(n => S.regions[n].owner === hid)) v += 4;
    if (rid === 'noricum' && kind !== 'attack') v = 0;
    return v;
  }
  function warAllowed(S, hid, other, d, m) {
    if (R.isFaction(other)) return true;
    const o = H(S, other); if (!o) return true;
    if (o.skipped) return S.round >= 5 || d.aggr > 0.5;
    if (!mayAttack(S, hid, other) || truce(S, hid, other)) return false;
    if (S.round < 5) return false;
    if (m.war === undefined) m.war = {};
    if (m.war[other] === undefined) {
      const ratio = power(S, hid) / Math.max(1, power(S, other));
      m.war[other] = rand() < d.aggr * (ratio > 1.2 ? 1.3 : ratio < 0.8 ? 0.4 : 1);
    }
    return m.war[other];
  }

  // never give away the succession: keep a son and at least one other heir
  function canSpare(S, hid, ch) {
    const heirs = charsOf(S, hid, x => x.role === 'heir' && x !== ch);
    return heirs.length >= 2 && heirs.some(x => x.gender === 'm');
  }
  // ------------------------------------------------------------------ generators
  function gDynasty(S, hid, m, d) {
    const h = H(S, hid), c = S.chars[h.caesar];
    if (!c || !c.alive) return null;
    if (!c.spouse) {
      const P = PM(hid);
      if (P.brideFor !== c.id) { P.brideFor = c.id; P.tried = []; }
      let left = 0;
      if (P.tried.length < 5) { // court several houses before settling for a commoner: a bride for a Caesar, a husband for an Empress
        const fem = c.gender === 'f', ok = x => fem ? R.canJoin(x) : R.canGive(x);
        const cands = S.order.filter(k => k !== hid && H(S, k).alive && !P.tried.includes(k)).map(k => ({ k, b: charsOf(S, k, ok).sort((a, b) => R.rank(b.type) - R.rank(a.type))[0] })).filter(x => x.b);
        left = cands.length;
        if (cands.length && !m.done['court' + P.tried.length]) {
          m.done['court' + P.tried.length] = true;
          const x = cands.sort((a, b) => R.rank(b.b.type) - R.rank(a.b.type))[0]; P.tried.push(x.k);
          return fem ? { type: 'propose', to: x.k, kind: 'marriage', bride: c.id, groom: x.b.id, home: 'bride' } : { type: 'propose', to: x.k, kind: 'marriage', bride: x.b.id, groom: c.id };
        }
      }
      const waiting = S.proposals.some(p => p.from === hid && p.kind === 'marriage' && (p.groom === c.id || p.bride === c.id) && p.round === S.round && H(S, p.to).ctrl === 'human');
      const urgent = c.reign >= 2 || !charsOf(S, hid, x => x.role === 'heir').length;
      if (!waiting && !m.done.commoner && (urgent || (!left && rand() > d.slack))) { m.done.commoner = true; return { type: 'marryCommoner', char: c.id }; }
    }
    // seek a bride for the first heir, so his children are born the day he succeeds and his brothers and sisters stay at court
    const heir = R.succLine(S, hid)[0];
    if (c.spouse && heir && heir.gender === 'm' && !heir.spouse && !m.done.heirBride && (c.reign >= 1 || rand() < 0.5)) {
      m.done.heirBride = true;
      const cands = S.order.filter(k => k !== hid && H(S, k).alive && !H(S, k).skipped).map(k => ({ k, b: charsOf(S, k, x => R.canGive(x)).sort((a, b) => R.rank(b.type) - R.rank(a.type))[0], human: H(S, k).ctrl === 'human' })).filter(x => x.b);
      // ask each house at most once every 3 rounds, so human players are not pestered every turn
      const P = PM(hid); P.heirAsk = P.heirAsk || {};
      const fresh = cands.filter(x => !(S.round - (P.heirAsk[x.k] || -9) < 3) && !S.proposals.some(p => p.from === hid && p.to === x.k && p.kind === 'marriage'));
      if (fresh.length) { const x = fresh.sort((a, b) => R.rank(b.b.type) - R.rank(a.b.type))[0]; P.heirAsk[x.k] = S.round; return { type: 'propose', to: x.k, kind: 'marriage', bride: x.b.id, groom: heir.id }; }
    }
    // offer a daughter to a strong neighbour (binding alliance)
    if (!m.done.offerBride && S.round >= 2) {
      m.done.offerBride = true;
      const dau = charsOf(S, hid, x => R.canGive(x) && canSpare(S, hid, x));
      // an unmarried Caesar comes first, the human player's included: his house needs the match most
      const need = k => { const c2 = S.chars[H(S, k).caesar]; return c2 && c2.alive && c2.gender === 'm' && !c2.spouse ? 1 : 0; };
      const cands = S.order.filter(k => k !== hid && H(S, k).alive && !R.marriedAllies(S, hid, k)).map(k => ({ k, p: power(S, k), n: need(k), groom: charsOf(S, k, x => x.gender === 'm' && !x.spouse && (x.role === 'caesar' || x.role === 'heir')).sort((a, b) => (b.role === 'caesar') - (a.role === 'caesar'))[0] })).filter(x => x.groom).sort((a, b) => b.n - a.n || b.p - a.p);
      if (dau.length && rand() < (cands.length && cands[0].n ? 0.85 : 0.6)) {
        if (cands.length) return { type: 'propose', to: cands[0].k, kind: 'marriage', bride: dau[0].id, groom: cands[0].groom.id };
      }
    }
    // Baal-Hammon: spare children become elephants
    if (h.religion === 'baal' && !m.done.baal) {
      m.done.baal = true;
      const heirs = charsOf(S, hid, x => x.role === 'heir' && !x.spouse);
      const sons = heirs.filter(x => x.gender === 'm');
      if (heirs.length >= 3 && sons.length >= 1 && h.approval > 40 && R.citiesOf(S, hid).some(r => R.deployable(S, r, hid))) { const v = heirs.filter(x => x !== sons[0]).sort((a, b) => R.rank(a.type) - R.rank(b.type))[0]; if (v) return { type: 'sacrifice', char: v.id }; }
    }
    // the Watch wants a commander
    if (!m.done.watchChar && S.round >= 3) {
      m.done.watchChar = true;
      const heirs = charsOf(S, hid, x => x.role === 'heir' && !x.spouse);
      const sons = heirs.filter(x => x.gender === 'm');
      if (heirs.length >= 3 && (!S.watch.commander || d === DIFF.hard)) { const v = heirs.filter(x => x !== sons[0]).sort((a, b) => R.rank(b.type) - R.rank(a.type))[0]; if (v && R.rank(v.type) >= 3) return { type: 'watch', char: v.id }; }
    }
    return null;
  }

  function gTax(S, hid, m, d) {
    if (m.done.tax) return null; m.done.tax = true;
    const h = H(S, hid); if (h.forcedToken) return null;
    const a = h.approval;
    let lvl = 'normal';
    const pr = R.settle(S, hid, true);
    const canRevolt = R.productive(S, hid).some(r => !R.isCapital(S, r, hid));
    const hard = d === DIFF.hard; // Hard keeps approval in the safe band: fewer revolts, more free upkeep
    if (!canRevolt) lvl = a > (hard ? 60 : 45) && hard ? 'high' : 'normal';
    else if (a <= 30) lvl = 'token';
    else if (a <= (hard ? 54 : 47)) lvl = 'low';
    else if (a >= (hard ? 76 : 80) && d !== DIFF.easy) lvl = 'high';
    else if (a >= 68 && pr.after < 8 && hard) lvl = 'high';
    if (d === DIFF.easy && rand() < 0.3) lvl = ['low', 'normal', 'high'][Math.floor(rand() * 3)];
    if (pr.after < 0 && a > (hard ? 58 : 40)) lvl = 'high';
    if (lvl === h.tax) return null;
    return { type: 'setTax', level: lvl };
  }

  function garrisonWeak(S, hid, rid) { return unitsAt(S, rid, u => u.owner === hid && onLand(u) && !isSpy(u)).length < 6; }
  function reserveOf(S, hid) { const pr = R.settle(S, hid, true); return Math.max(4, pr.upkeep * 2 + 2); }

  function gEconomy(S, hid, m, d) {
    const h = H(S, hid);
    const reserve = reserveOf(S, hid);
    const own = R.ownedRegions(S, hid);
    // found cities where we hold land
    const bare = own.filter(r => !S.regions[r].city && r !== 'noricum' && !R.occupied(S, r, hid) && !m.bad.has('b' + r));
    if (bare.length && h.denarii >= R.buildCost + Math.min(reserve, 4)) {
      bare.sort((a, b) => unitsAt(S, b, u => u.owner === hid).length - unitsAt(S, a, u => u.owner === hid).length);
      m.bad.add('b' + bare[0]);
      return { type: 'buildCity', region: bare[0] };
    }
    // capital to maximum
    const cap = own.find(r => R.isCapital(S, r, hid));
    const army = unitsOf(S, hid, u => onLand(u) && !isSpy(u) && !u.watch).length;
    const burnt = c => c.sackedR != null && c.sackedR >= S.round - 2; // sacked lately: rebuilding is wasted while raiders return
    if (cap && (S.round >= 6 || army >= 4)) { const c = S.regions[cap].city; if (c.size < c.max && !(burnt(c) && garrisonWeak(S, hid, cap)) && h.denarii >= R.investCost + reserve && !m.bad.has('i' + cap)) { const n = Math.min(c.max - c.size, Math.floor((h.denarii - reserve) / R.investCost)); if (n > 0 && (S.round > 1 || d === DIFF.hard)) { if (n >= c.max - c.size) m.bad.add('i' + cap); return { type: 'invest', region: cap, n: Math.min(n, 2) }; } } }
    // other cities when wealthy
    if (h.denarii > 26 + reserve) {
      const cs = R.citiesOf(S, hid).filter(r => { const c = S.regions[r].city; return c.size < c.max && !c.revolt && !m.bad.has('i' + r) && !(burnt(c) && garrisonWeak(S, hid, r)); }).sort((a, b) => S.regions[b].city.size - S.regions[a].city.size);
      if (cs.length) { const r = cs[0]; const c = S.regions[r].city; const n = Math.min(c.max - c.size, Math.floor((h.denarii - 20 - reserve) / R.investCost), 3); if (n > 0) return { type: 'invest', region: r, n }; m.bad.add('i' + r); }
    }
    return null;
  }

  function deploySpots(S, hid) { return R.citiesOf(S, hid).filter(r => R.deployable(S, r, hid)); }
  function gRecruit(S, hid, m, d) {
    const h = H(S, hid);
    if (m.done.recruitN >= 4) return null;
    const spots = deploySpots(S, hid); if (!spots.length) return null;
    const mt = R.maintenance(S, hid);
    const reserve = reserveOf(S, hid);
    const threat = Math.max(0, ...spots.map(r => threatAt(S, hid, r)));
    const roomFree = mt.cap - mt.units;
    let budget = h.denarii - reserve;
    if (budget < 3) return null;
    const pr = R.settle(S, hid, true);
    if (roomFree <= 0 && threat === 0 && pr.net < 6) return null;
    // pick spot nearest to the action: with threat, or the capital
    const spot = spots.slice().sort((a, b) => threatAt(S, hid, b) - threatAt(S, hid, a))[0];
    let type = 'CO';
    const bare = R.ownedRegions(S, hid).filter(r => !S.regions[r].city).length;
    if (threat > 0 && R.isCapital(S, spot, hid) && rand() < 0.4) type = 'A';
    else if (budget >= 40 && d !== DIFF.easy && rand() < 0.5) type = 'CA';
    else if (budget >= 60 && d === DIFF.hard && rand() < 0.3) type = 'PG';
    else if (bare >= 2 && rand() < 0.5) type = 'L';
    else if (budget >= 12 && rand() < 0.35) type = 'E';
    else if (rand() < 0.15 && budget >= 8) type = 'WE';
    // islands and ships
    const landTargets = hasLandFrontier(S, hid);
    const fleet = unitsOf(S, hid, isShip);
    if (!landTargets && reg(spot).coastal && fleet.length < 2) type = budget >= 8 && rand() < 0.4 ? 'Q' : 'T';
    let cost = R.unitCost(S, hid, type);
    if (cost > budget) { type = budget >= R.unitCost(S, hid, 'CO') ? 'CO' : 'L'; cost = R.unitCost(S, hid, type); }
    if (cost > budget) return null;
    m.done.recruitN = (m.done.recruitN || 0) + 1;
    const n = Math.max(1, Math.min(type === 'L' ? 3 : 2, Math.floor(budget / cost), roomFree > 0 ? roomFree : 1));
    return { type: 'recruit', region: spot, utype: type, n };
  }
  function hasLandFrontier(S, hid) {
    // can our land units walk to anything worth taking?
    const own = R.ownedRegions(S, hid);
    const seen = new Set(own), q = own.slice();
    while (q.length) {
      const x = q.shift();
      for (const y of reg(x).landAdj) {
        if (seen.has(y)) continue; seen.add(y);
        const st = S.regions[y];
        if (y !== 'noricum' && st.owner !== hid && !(st.owner && friendly(S, hid, st.owner)) && reg(y).kind !== 'fringe') return true; // a friendly house's land is no frontier
        if (st.owner === hid || (st.owner && friendly(S, hid, st.owner))) q.push(y);
      }
    }
    return false;
  }

  function gGarrison(S, hid, m, d) {
    if (m.done.garrison || S.round < 2) return null; m.done.garrison = true;
    const cap = R.citiesOf(S, hid).find(r => R.isCapital(S, r, hid));
    if (!cap || !R.deployable(S, cap, hid)) return null;
    const need = garrisonNeed(S, hid, cap, d);
    const have = unitsAt(S, cap, u => u.owner === hid && onLand(u) && !isSpy(u)).length;
    if (have >= need) return null;
    const h = H(S, hid);
    const type = (have % 2 === 0) ? 'CO' : 'A';
    const n = Math.min(need - have, Math.floor((h.denarii - 2) / R.unitCost(S, hid, type)), 3);
    if (n <= 0) return null;
    return { type: 'recruit', region: cap, utype: type, n };
  }
  function gWatch(S, hid, m, d) {
    if ((m.done.watchN || 0) >= 1) return null;
    m.done.watchN = (m.done.watchN || 0) + 1;
    if (!S.horde.length || (d === DIFF.easy && rand() < 0.5)) return null;
    const h = H(S, hid);
    if (h.liege === 'huns') return null;
    const horde = [];
    for (const x of S.horde) { for (const g of x.groups) { horde.push({ type: 'KING', owner: 'huns' }); for (let i = 0; i < g.size; i++) horde.push({ type: 'HUN', owner: 'huns' }); } for (let i = 0; i < (x.extra || 0); i++) horde.push({ type: 'WAR', owner: 'huns' }); }
    const watch = unitsAt(S, 'noricum', u => onLand(u) && !isSpy(u) && hostile(S, 'huns', u.owner));
    // chance the horde breaks the Watch (horde attacks)
    const pBreak = AI.simWin(S, 'huns', horde.map(u => u.type), watch.map(u => ({ type: u.type, owner: u.owner, watch: true })), 'noricum', 24);
    if (pBreak < 0.45) return null;
    const active = S.order.filter(k => H(S, k).alive && H(S, k).liege !== 'huns').length || 1;
    const fair = Math.ceil(horde.length * 1.2 / active) + 1;
    const mine = watch.filter(u => u.owner === hid).length;
    const richest = Math.max(0, ...R.citiesOf(S, hid).map(r => S.regions[r].city.size));
    const want = Math.max(0, fair + (richest >= 13 ? 2 : 0) - Math.floor(mine / 3));
    if (!want) return null;
    if (R.ownedRegions(S, hid).length < 3 && d !== DIFF.hard) return null;
    const reserve = reserveOf(S, hid);
    const spend = Math.min(h.denarii - reserve, h.denarii * 0.35);
    const type = spend > 8 * Math.min(3, want) ? 'CO' : 'L';
    const n = Math.max(1, Math.min(want, 3, Math.floor(spend * 0.6 / R.unitCost(S, hid, type))));
    if (spend < R.unitCost(S, hid, type) * n || n <= 0) return null;
    return { type: 'recruit', region: 'noricum', utype: type, n };
  }

  // ------------------------------------------------------------------ military
  function movable(S, hid, rid) {
    return unitsAt(S, rid, u => u.owner === hid && onLand(u) && !isSpy(u) && !u.watch && !u.garrison && u.mv > 0 && !u.fresh);
  }
  function chooseForce(S, hid, rid, pool, foes, d, minMv) {
    const cands = pool.filter(u => u.mv >= minMv).sort((a, b) => unitScore(b) - unitScore(a));
    if (!cands.length) return null;
    if (!foes.length) { const c = cands.slice().sort((a, b) => (UNITS[a.type].cost || 0) - (UNITS[b.type].cost || 0)); return { units: [c[0]], p: 1 }; }
    for (let k = 1; k <= cands.length; k++) {
      const sel = cands.slice(0, k);
      const p = simWin(S, hid, sel.map(u => u.type), foes, rid, d.sims);
      if (p >= d.thr) return { units: sel, p };
      if (k === cands.length) return p >= d.thr * 0.85 ? { units: sel, p } : null;
    }
    return null;
  }
  function gAttack(S, hid, m, d) {
    if (S.round === 1) return null;
    let best = null;
    const stacks = new Set(); for (const u of unitsOf(S, hid, x => onLand(x) && !isSpy(x) && !x.watch && x.mv > 0 && !x.fresh)) stacks.add(u.loc);
    for (const rid of stacks) {
      const mov = movable(S, hid, rid); if (!mov.length) continue;
      const keep = garrisonNeed(S, hid, rid, d);
      const pool = mov.slice().sort((a, b) => (UNITS[b.type].def - UNITS[b.type].atk) - (UNITS[a.type].def - UNITS[a.type].atk));
      const avail = pool.slice(Math.min(keep, pool.length));
      if (!avail.length) continue;
      for (const mvNeed of [1, 2]) {
        const grp = avail.filter(u => u.mv >= mvNeed); if (!grp.length) continue;
        const reach = R.reach(S, hid, grp.map(u => u.id));
        for (const t in reach) {
          const o = reach[t]; if ((o.path.length - 1) !== mvNeed && mvNeed === 2) continue;
          if (!['attack', 'claim', 'capture'].includes(o.kind)) continue;
          if (m.bad.has('a' + t)) continue;
          const foes = o.kind === 'attack' ? R.hostileHere(S, hid, t, false) : [];
          const owners = [...new Set(foes.map(u => u.owner))];
          if (owners.some(x => !R.isFaction(x) && !warAllowed(S, hid, x, d, m))) continue;
          const stOwner = S.regions[t].owner;
          if (o.kind === 'capture' && stOwner && !warAllowed(S, hid, stOwner, d, m)) continue;
          if (o.kind === 'attack' && stOwner && stOwner !== hid && H(S, stOwner) && !R.isFaction(stOwner) && !warAllowed(S, hid, stOwner, d, m)) continue;
          const val = regionValue(S, hid, t, o.kind, d);
          if (val <= 0) continue;
          if (best && val < best.val - 6) continue;
          const soft = foes.length && foes.every(u => u.owner === 'rebels' || u.owner === 'barbarians');
          const f = chooseForce(S, hid, t, grp, foes, soft ? Object.assign({}, d, { thr: d.thr * 0.85 }) : d, mvNeed);
          if (!f) continue;
          const score = val * f.p - f.units.length * 1.5 + (o.kind === 'claim' ? 4 : 0);
          if (!best || score > best.score) best = { score, val, units: f.units.map(u => u.id), to: t, p: f.p };
        }
      }
    }
    if (!best) return null;
    m.bad.add('a' + best.to);
    return { type: 'move', units: best.units, to: best.to };
  }

  // move idle stacks towards the frontier
  function gAdvance(S, hid, m, d) {
    if (S.round === 1 || m.done.advanceN >= 6) return null;
    const targets = new Set();
    for (const r of R.MAP.regions) {
      if (r.type !== 'land' || r.id === 'noricum') continue;
      const st = S.regions[r.id];
      if (st.owner === hid) { if (R.hostileHere(S, hid, r.id, false).length) targets.add(r.id); continue; }
      if (st.owner && H(S, st.owner) && !R.isFaction(st.owner) && friendly(S, hid, st.owner)) continue;
      if (r.kind === 'fringe' && S.round < 12) continue;
      targets.add(r.id);
    }
    // distance field from targets over own/friendly land
    const dist = {}; const q = [];
    for (const t of targets) { dist[t] = 0; q.push(t); }
    while (q.length) {
      const x = q.shift();
      for (const y of reg(x).landAdj) {
        if (y in dist) continue;
        const st = S.regions[y];
        if (!(st.owner === hid || (st.owner && friendly(S, hid, st.owner)) || y === 'noricum')) continue;
        dist[y] = dist[x] + 1; q.push(y);
      }
    }
    for (const u of unitsOf(S, hid, x => onLand(x) && !isSpy(x) && !x.watch && x.mv > 0 && !x.fresh && !m.moved.has(x.id))) {
      const rid = u.loc; const here = dist[rid];
      if (here === undefined || here <= 1) continue;
      const mov = movable(S, hid, rid).filter(x => !m.moved.has(x.id));
      const keep = garrisonNeed(S, hid, rid, d);
      const go = mov.slice().sort((a, b) => unitScore(b) - unitScore(a)).slice(0, Math.max(0, mov.length - keep));
      if (!go.length) { mov.forEach(x => m.moved.add(x.id)); continue; }
      const reach = R.reach(S, hid, go.map(x => x.id));
      let bestT = null, bd = here;
      for (const t in reach) if (reach[t].kind === 'move' && dist[t] !== undefined && dist[t] < bd) { bd = dist[t]; bestT = t; }
      go.forEach(x => m.moved.add(x.id));
      if (bestT) { m.done.advanceN = (m.done.advanceN || 0) + 1; return { type: 'move', units: go.map(x => x.id), to: bestT }; }
    }
    return null;
  }

  // ships: ferry armies off islands
  function gNaval(S, hid, m, d) {
    if (S.round === 1) return null;
    const ships = unitsOf(S, hid, u => isShip(u) && !u.sicAboard);
    if (!ships.length) return null;
    // 1) troops aboard: land somewhere good
    for (const sh of ships) {
      const cargo = cargoOf(S, sh).filter(u => u.mv > 0 && !isSpy(u));
      if (!cargo.length) continue;
      const reach = R.reach(S, hid, cargo.map(u => u.id));
      let best = null;
      for (const t in reach) {
        const o = reach[t]; if (!['attack', 'claim', 'capture', 'land'].includes(o.kind)) continue;
        if (m.bad.has('l' + t)) continue;
        const foes = o.kind === 'attack' ? R.hostileHere(S, hid, t, false) : [];
        if (foes.some(f => !R.isFaction(f.owner) && !warAllowed(S, hid, f.owner, d, m))) continue;
        const p = simWin(S, hid, cargo.map(u => u.type), foes, t, d.sims);
        const v = (o.kind === 'land' ? 2 : regionValue(S, hid, t, o.kind === 'attack' ? 'attack' : o.kind, d)) * p;
        if (p >= d.thr * 0.9 && (!best || v > best.v)) best = { t, v };
      }
      if (best && best.v > 3) { m.bad.add('l' + best.t); return { type: 'move', units: cargo.map(u => u.id), to: best.t }; }
    }
    // 2) sail loaded ships toward targets
    for (const sh of ships) {
      if (sh.mv <= 0 || m.moved.has(sh.id)) continue;
      const loaded = cargoOf(S, sh).length > 0;
      const goal = loaded ? seaTowardTargets(S, hid, sh.loc) : seaTowardTroops(S, hid, sh.loc);
      m.moved.add(sh.id);
      if (goal && goal !== sh.loc) {
        const reach = R.reach(S, hid, [sh.id]);
        let step = null, bd = Infinity;
        for (const t in reach) if (reach[t].kind === 'sail') { const dd = seaDist(S, t, goal); if (dd < bd) { bd = dd; step = t; } }
        if (step) return { type: 'move', units: [sh.id], to: step };
      }
    }
    // 3) embark idle troops stranded without land targets
    if (!hasLandFrontier(S, hid)) {
      for (const rid of R.ownedRegions(S, hid)) {
        if (!reg(rid).coastal) continue;
        const mov = movable(S, hid, rid).filter(u => !m.moved.has(u.id));
        const keep = garrisonNeed(S, hid, rid, d);
        const go = mov.slice(keep).slice(0, 3);
        if (!go.length) continue;
        const reach = R.reach(S, hid, go.map(u => u.id));
        for (const t in reach) if (reach[t].kind === 'embark') {
          const free = unitsAt(S, t, u => u.owner === hid && isShip(u)).reduce((a, s2) => a + UNITS[s2.type].cap - cargoOf(S, s2).length, 0);
          const take = go.slice(0, Math.min(go.length, free));
          take.forEach(u => m.moved.add(u.id));
          if (take.length) return { type: 'move', units: take.map(u => u.id), to: t };
        }
      }
    }
    return null;
  }
  function seaDist(S, a, b) {
    const dist = { [a]: 0 }, q = [a];
    while (q.length) { const x = q.shift(); if (x === b) return dist[x]; for (const y of reg(x).seaAdj) if (!(y in dist)) { dist[y] = dist[x] + 1; q.push(y); } }
    return 99;
  }
  function seaTowardTargets(S, hid, from) {
    let best = null, bd = Infinity;
    for (const r of R.MAP.regions) {
      if (r.type !== 'sea') continue;
      const good = r.landAdj.some(l => { const st = S.regions[l]; return l !== 'noricum' && st.owner !== hid && !(st.owner && H(S, st.owner) && friendly(S, hid, st.owner)) && reg(l).kind !== 'fringe'; });
      if (!good) continue;
      const dd = seaDist(S, from, r.id); if (dd < bd) { bd = dd; best = r.id; }
    }
    return best;
  }
  function seaTowardTroops(S, hid, from) {
    let best = null, bd = Infinity;
    for (const r of R.MAP.regions) {
      if (r.type !== 'sea') continue;
      if (!r.landAdj.some(l => movable(S, hid, l).length >= 2)) continue;
      const dd = seaDist(S, from, r.id); if (dd < bd) { bd = dd; best = r.id; }
    }
    return best;
  }

  // ------------------------------------------------------------------ intrigue
  function gSpy(S, hid, m, d) {
    if (!d.spy || S.round < 4) return null;
    const h = H(S, hid);
    const spies = unitsOf(S, hid, isSpy);
    if (!spies.length && !m.done.buySpy && h.denarii > 38 && rand() < d.spy) {
      m.done.buySpy = true;
      const spot = deploySpots(S, hid)[0]; if (spot) return { type: 'recruit', region: spot, utype: 'SIC', lvl: d === DIFF.hard ? 3 : 2, n: 1 };
    }
    const rival = S.order.filter(k => k !== hid && H(S, k).alive && mayAttack(S, hid, k)).sort((a, b) => power(S, b) - power(S, a))[0];
    for (const sp of spies) {
      if (sp.acted || m.bad.has('s' + sp.id)) continue;
      const opts = R.spyOptions(S, hid, sp.id);
      const cs = opts.find(o => o.mission === 'counterspy');
      if (cs) { const t = unitsAt(S, sp.loc, x => isSpy(x) && x.owner !== hid)[0]; m.bad.add('s' + sp.id); return { type: 'spy', unit: sp.id, mission: 'counterspy', targetUnit: t.id }; }
      const as = opts.find(o => o.mission === 'assassinate' && o.target === rival);
      if (as) { const ca = S.chars[H(S, rival).caesar]; m.bad.add('s' + sp.id); if (ca && R.rank(ca.type) >= 3) return { type: 'spy', unit: sp.id, mission: 'assassinate', target: rival, char: ca.id }; }
      const sab = opts.find(o => o.mission === 'sabotage' && o.target === rival);
      if (sab) { m.bad.add('s' + sp.id); return { type: 'spy', unit: sp.id, mission: 'sabotage' }; }
      // move toward rival's units
      if (sp.mv > 0 && rival && !m.moved.has(sp.id)) {
        m.moved.add(sp.id);
        const goal = unitsOf(S, rival, x => onLand(x) && !isSpy(x))[0];
        if (goal) {
          const path = R.landPath(S, sp.loc, goal.loc, null);
          if (path && path.length > 1) { const step = path[Math.min(path.length - 1, SIC_LV[sp.lvl].mv)]; const reach = R.reach(S, hid, [sp.id]); if (reach[step]) return { type: 'move', units: [sp.id], to: step }; const any = path.slice(1).reverse().find(x => reach[x]); if (any) return { type: 'move', units: [sp.id], to: any }; }
        }
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ diplomacy
  function neighbours(S, hid) {
    const set = new Set();
    for (const r of R.ownedRegions(S, hid)) for (const n of reg(r).landAdj) { const o = S.regions[n].owner; if (o && o !== hid && H(S, o) && !H(S, o).skipped && H(S, o).alive) set.add(o); }
    return [...set];
  }
  function gDiplo(S, hid, m, d) {
    if (m.done.diplo) return null; m.done.diplo = true;
    const h = H(S, hid);
    const mine = power(S, hid);
    const others = S.order.filter(k => k !== hid && H(S, k).alive);
    if (!others.length) return null;
    const ranked = others.map(k => ({ k, p: power(S, k) })).sort((a, b) => b.p - a.p);
    // emperor duties
    const unified = others.every(k => H(S, k).liege === hid || H(S, k).skipped);
    for (const k of others) {
      const g = H(S, k); if (g.liege !== hid) continue;
      const bare = R.ownedRegions(S, k).filter(r => !S.regions[r].city && !R.EXEMPT.includes(r));
      if (unified && bare.length && g.denarii < R.buildCost && h.denarii >= R.buildCost * 2 + reserveOf(S, hid)) return { type: 'gift', to: k, amount: R.buildCost - g.denarii };
      if (g.denarii < 4 && R.settle(S, k, true).net < 0 && (g.vassalTax === 'normal' || g.vassalTax === 'high')) return { type: 'vassalTax', gov: k, level: 'low' };
    }
    for (const k of others) { const g = H(S, k); if (g.liege === hid && g.vassalTax === 'normal' && d !== DIFF.easy && power(S, k) > mine * 0.6) return { type: 'vassalTax', gov: k, level: 'high' }; }
    // submit to a dominant power
    if (!h.liege && S.round >= 7) {
      const top = ranked[0];
      const tops = new Set(others.map(k => H(S, k).liege || k));
      const bloc = tops.size === 1 && !H(S, [...tops][0]).liege ? [...tops][0] : null;
      if (bloc && bloc !== hid && R.canSwear(S, hid, bloc).ok && (power(S, bloc) > mine * 1.2 || rand() < 0.5)) {
        if (H(S, bloc).ctrl === 'human') return { type: 'propose', to: bloc, kind: 'fealtyOffer', amount: d === DIFF.easy ? 0 : 8 };
        return { type: 'swear', to: bloc };
      }
      if (top && mine < top.p * d.fealty && R.canSwear(S, hid, top.k).ok && !H(S, top.k).liege) {
        if (H(S, top.k).ctrl === 'human') { if (!S.proposals.some(p => p.from === hid && p.kind === 'fealtyOffer')) return { type: 'propose', to: top.k, kind: 'fealtyOffer', amount: Math.round(6 + rand() * 10) }; }
        else return { type: 'swear', to: top.k };
      }
    }
    // CPU emperor courts weaker neighbours
    if (!h.liege && S.round >= 8 && d !== DIFF.easy) {
      const weak = others.filter(k => !H(S, k).liege && power(S, k) * d.accept < mine && H(S, k).ctrl !== 'human');
      if (weak.length && h.denarii > 15) { const k = weak[0]; return { type: 'propose', to: k, kind: 'fealtyDemand', amount: Math.min(10, Math.floor(h.denarii / 3)) }; }
    }
    // truces with neighbours we do not mean to fight
    const nb = neighbours(S, hid).filter(k => !truce(S, hid, k) && !bound(S, hid, k));
    if (nb.length && rand() < 0.5) {
      const k = nb.sort((a, b) => power(S, b) - power(S, a))[0];
      if (power(S, k) > mine * 0.9 && !S.proposals.some(p => p.from === hid && p.to === k)) return { type: 'propose', to: k, kind: 'truce' };
    }
    return null;
  }

  const lastHeir = (S, hid, ch) => !!ch && ch.house === hid && !charsOf(S, hid, x => x.role === 'heir' && x !== ch).length;
  const givenIn = (S, p) => S.chars[p.home === 'bride' ? p.groom : p.bride]; // who leaves home: the bride, or a groom joining her house
  // why a refusal was certain (shown to the proposer); null when it was a judgement call
  AI.whyNot = (S, hid, p) => p.kind === 'marriage' && lastHeir(S, hid, givenIn(S, p)) ? 'onlyHeir' : null;
  const WARM = { easy: { yes: 0.95, only: 0.6 }, normal: { yes: 0.9, only: 0.35 } };
  AI.warmth = ctrl => WARM[ctrl] || null;
  AI.respond = function (S, hid, p) {
    const d = D(S, hid);
    const me = power(S, hid), them = power(S, p.from);
    const h = H(S, hid);
    switch (p.kind) {
      case 'marriage': {
        const given = givenIn(S, p);
        if (given && given.house === p.from) return true; // they give us a bride, or a husband for our Empress or heiress
        // Easy and Normal houses are generous to human suitors: they usually say yes, and sometimes part even with their only heir
        const warm = H(S, p.from) && H(S, p.from).ctrl === 'human' ? WARM[h.ctrl] : null;
        if (lastHeir(S, hid, given)) return warm ? rand() < warm.only : false; // our only heir: giving them away could end the line
        if (warm) return rand() < warm.yes;
        return them > me * 0.8 || rand() < 0.65;
      }
      case 'truce': { const m = M(S, hid); if (m.war && m.war[p.from]) return false; return them > me * 0.7 || rand() < 0.6; }
      case 'loan': return h.denarii > p.amount * 3 && (bound(S, hid, p.from) || truce(S, hid, p.from)) && rand() < 0.7;
      case 'fealtyOffer': return h.denarii >= p.amount && p.amount <= Math.max(10, h.denarii * 0.5) && !h.liege;
      case 'fealtyDemand': {
        if (h.liege && h.liege !== p.from) return them > me * d.accept * 1.3;
        const desperate = h.approval < 15 || !R.citiesOf(S, hid).some(r => R.isCapital(S, r, hid));
        if (desperate) return true;
        if (them >= me * d.accept) return true;
        if (p.amount >= 20 && them >= me * 1.15) return true;
        return false;
      }
    }
    return false;
  };

  // ------------------------------------------------------------------ main
  AI.next = function (S, hid) {
    const m = M(S, hid); const d = D(S, hid);
    if (m.n++ > 70) return { type: 'endTurn', force: true };
    const h = H(S, hid);
    const gens = [gDynasty, gTax, gDiplo, gGarrison, gEconomy, gWatch, gAttack, gNaval, gRecruit, gSpy, gAdvance, gAttack];
    for (const g of gens) {
      let c = null;
      try { c = g(S, hid, m, d); } catch (e) { if (root.console) console.warn('AI error', g.name, e); }
      if (c) { c.house = hid; const key = JSON.stringify(c); if (m.bad.has(key)) continue; m.last = key; return c; }
    }
    // bankrupt? disband the weakest
    const pr = R.settle(S, hid, true);
    if (pr.after < 0) {
      const u = unitsOf(S, hid, x => !x.watch && !x.garrison).sort((a, b) => (UNITS[a.type].cost || 0) - (UNITS[b.type].cost || 0))[0];
      if (u && !m.bad.has('d' + u.id)) { m.bad.add('d' + u.id); return { type: 'disband', units: [u.id], house: hid }; }
    }
    return { type: 'endTurn', house: hid, force: true };
  };
  AI.fail = function (S, hid, cmd) { const m = M(S, hid); m.bad.add(JSON.stringify(cmd)); if (cmd.type === 'move') m.bad.add('a' + cmd.to); };
  AI.reset = () => { for (const k in mem) delete mem[k]; };

  root.IMP_AI = AI;
})(typeof window !== 'undefined' ? window : globalThis);
