/* Imperium — economy, dynasty, turn & round cycle, invasions, Imperial Watch, victory. */
(function (root) {
  'use strict';
  const R = root.IMP_RULES;
  const { rnd, d100, log, fx, card, H, reg, rs, unitsAt, unitsOf, newUnit, killUnit, charsOf, makeChar, rollType, spawnNative,
    addAppr, standing, hostile, hasBonus, isShip, isSpy, isLand, onLand, rank } = R._i;
  const { UNITS, TYPE_INFO, TAXES, VASSAL_TAX, FACTIONS, FOREIGN, EXEMPT, SIC_LV } = R;
  const MAP = () => R.MAP;

  // ------------------------------------------------------------------ economy
  function ownedRegions(S, hid) { const out = []; for (const id in S.regions) if (S.regions[id].owner === hid && reg(id).type === 'land') out.push(id); return out; }
  R.ownedRegions = ownedRegions;
  function citiesOf(S, hid) { return ownedRegions(S, hid).filter(id => S.regions[id].city); }
  R.citiesOf = citiesOf;
  function occupied(S, rid, hid) { // hostile combat units present in an owned territory
    return unitsAt(S, rid, u => onLand(u) && !isSpy(u) && hostile(S, u.owner, hid) && u.owner !== hid).length > 0;
  }
  R.occupied = occupied;
  function productive(S, hid) { return citiesOf(S, hid).filter(id => !S.regions[id].city.revolt && !occupied(S, id, hid)); }
  R.productive = productive;
  R.isCapital = (S, rid, hid) => { const c = S.regions[rid].city; return !!c && c.capitalOf === hid && S.regions[rid].owner === hid; };
  function deployable(S, rid, hid) {
    const st = S.regions[rid]; if (!st) return false;
    if (rid === 'noricum') return true;
    if (st.owner !== hid || !st.city || st.city.revolt || occupied(S, rid, hid)) return false;
    return st.city.capitalOf === hid || st.city.size >= st.city.max;
  }
  R.deployable = deployable;
  function cityMax(S, rid) { return S.regions[rid].city ? S.regions[rid].city.max : 0; }

  function incomePct(S, hid) {
    const h = H(S, hid), c = S.chars[h.caesar];
    let pct = c ? TYPE_INFO[c.type].pct : 0;
    if (h.religion === 'christianity') pct += hasBonus(S, hid, 'constantine') ? 20 : 10;
    if (h.liege && H(S, h.liege)) pct += 10;
    return pct;
  }
  function maintCost(over) { let c = 0; for (let j = 1; j <= over; j++) c += Math.ceil(j / 5); return c; }
  R.maintCost = maintCost;
  function freeMaint(S, hid) { const h = H(S, hid), c = S.chars[h.caesar]; return standing(h.approval).free + (c ? TYPE_INFO[c.type].maint : 0); }
  function maintenance(S, hid) {
    const units = unitsOf(S, hid, u => !u.watch && !u.garrison).length;
    const terr = ownedRegions(S, hid).length;
    const cap = terr * 2 + freeMaint(S, hid);
    const over = Math.max(0, units - cap);
    const cost = maintCost(over);
    const h = H(S, hid);
    let covered = 0;
    if (h.liege && H(S, h.liege)) covered = cost - maintCost(Math.max(0, over - 5));
    return { units, terr, cap, over, cost, covered, pay: cost - covered };
  }
  R.maintenance = maintenance;

  // Full end-of-turn settlement; dry=true only reports.
  function settle(S, hid, dry) {
    const h = H(S, hid);
    const level = h.forcedToken ? 'token' : h.tax;
    const tx = TAXES[level];
    const prod = productive(S, hid);
    let base = 0; const lines = [];
    for (const rid of prod) { const v = Math.max(0, S.regions[rid].city.size + tx.d); base += v; lines.push([rid, v]); }
    const pct = incomePct(S, hid);
    const gross = Math.max(0, Math.round(base * (1 + pct / 100)));
    let toLiege = 0, stimulus = 0;
    const lord = h.liege && H(S, h.liege) ? H(S, h.liege) : null;
    if (lord) {
      if (h.vassalTax === 'stimulus') stimulus = Math.max(0, Math.min(h.stimulus || 0, lord.denarii));
      else toLiege = Math.min(VASSAL_TAX[h.vassalTax || 'normal'] * prod.length, gross + h.denarii);
    }
    const m = maintenance(S, hid);
    let emperorPays = 0;
    if (lord && m.covered) emperorPays = Math.min(m.covered, Math.max(0, lord.denarii - stimulus));
    const upkeep = m.cost - emperorPays;
    let appr = tx.appr;
    if (h.religion === 'christianity') appr += hasBonus(S, hid, 'constantine') ? 6 : 3;
    const net = gross - toLiege + stimulus - upkeep;
    const res = { level, base, pct, gross, toLiege, stimulus, upkeep, emperorPays, maint: m, appr, net, after: h.denarii + net, lines };
    if (dry) return res;
    h.denarii += net;
    if (lord) { lord.denarii += toLiege - stimulus - emperorPays; }
    addAppr(S, hid, appr, 'Taxes');
    if (h.denarii < 0) { // unpaid soldiers desert
      const pool = unitsOf(S, hid, u => !u.watch && !u.garrison).sort((a, b) => (UNITS[a.type].cost || 3) - (UNITS[b.type].cost || 3));
      let deserted = 0;
      while (h.denarii < 0 && pool.length) { const u = pool.shift(); killUnit(S, u); deserted++; h.denarii += 2; }
      h.denarii = Math.max(0, h.denarii);
      if (deserted) log(S, hid, 'skull', deserted + ' unpaid unit' + (deserted > 1 ? 's' : '') + ' deserted the standards.');
    }
    const parts = ['+' + gross + ' taxes (' + TAXES[level].name + (pct ? ', ' + (pct > 0 ? '+' : '') + pct + '%' : '') + ')'];
    if (toLiege) parts.push('−' + toLiege + ' tribute to ' + lord.name);
    if (stimulus) parts.push('+' + stimulus + ' stimulus from ' + lord.name);
    if (upkeep) parts.push('−' + upkeep + ' upkeep');
    log(S, hid, 'coin', 'Treasury: ' + parts.join(', ') + '. Approval ' + (appr >= 0 ? '+' : '') + appr + '.', { econ: true });
    return res;
  }
  R.settle = settle;

  // ------------------------------------------------------------------ dynasty
  function rollChildren(S, caesar) {
    const sp = S.chars[caesar.spouse];
    const d = d100(S);
    const n = d < 30 ? 1 : d <= 60 ? 2 : 3;
    const kids = [];
    for (let i = 0; i < n; i++) {
      const g = d100(S); const gender = g % 2 === 1 ? 'm' : 'f';
      const ty = rollType(S, caesar.type, sp ? sp.type : 'competent');
      const k = makeChar(S, caesar.house, gender, ty.t, { role: 'heir', parent: caesar.id, order: i + 1, origin: caesar.house });
      kids.push(k);
    }
    caesar.hadChildren = true;
    addAppr(S, caesar.house, n, 'Children');
    const txt = kids.map(k => k.name + ' (' + TYPE_INFO[k.type].name + (k.gender === 'f' ? ', daughter' : ', son') + ')').join('; ');
    log(S, caesar.house, 'child', caesar.name + ' is blessed with ' + n + ' child' + (n > 1 ? 'ren' : '') + ' (roll ' + d + '): ' + txt + '. Approval +' + n + '.');
    card(S, caesar.house, { icon: 'child', title: n + (n > 1 ? ' children are' : ' child is') + ' born', text: txt, kind: 'dynasty' });
    fx(S, { type: 'birth', h: caesar.house, kids: kids.map(k => k.gender) });
    return kids;
  }
  R.rollChildren = rollChildren;

  function deathThreshold(t) { return t <= 2 ? 0 : t === 3 ? 10 : t === 4 ? 20 : t === 5 ? 35 : t === 6 ? 50 : 75; }
  R.deathThreshold = deathThreshold;

  function removeChar(S, c) { c.alive = false; c.role = c.role === 'caesar' ? 'dead' : 'gone'; c.died = S.round; if (c.spouse && S.chars[c.spouse]) { const sp = S.chars[c.spouse]; if (sp.spouse === c.id) sp.spouse = null; } c.spouse = null; }

  function succession(S, hid, dead, cause) {
    const h = H(S, hid);
    const widow = dead.spouse ? S.chars[dead.spouse] : null;
    dead.alive = false; dead.role = 'dead'; dead.died = S.round; dead.cause = cause;
    if (widow && widow.alive) { removeChar(S, widow); }
    dead.spouse = null;
    const heirs = charsOf(S, hid, c => c.role === 'heir');
    const sortFn = (a, b) => (a.gender === b.gender ? 0 : a.gender === 'm' ? -1 : 1) || (a.birth - b.birth) || (a.order - b.order);
    const own = heirs.filter(c => c.parent === dead.id).sort(sortFn);
    const kin = heirs.filter(c => c.parent !== dead.id).sort(sortFn);
    const next = own[0] || kin[0];
    if (!next) {
      log(S, hid, 'skull', 'With ' + dead.name + ' dead and no heir, the line of House ' + h.name + ' is ended.', { big: true });
      card(S, hid, { icon: 'skull', title: 'House ' + h.name + ' has fallen', text: 'No heir remains to claim the purple.', kind: 'death' });
      eliminate(S, hid, 'line');
      return null;
    }
    next.role = 'caesar'; next.reign = 1; h.caesar = next.id;
    let vanished = [];
    for (const c of heirs) if (c !== next && !c.spouse) { removeChar(S, c); vanished.push(c.name); }
    let appr = TYPE_INFO[next.type].appr; if (next.gender === 'f') appr -= 12;
    addAppr(S, hid, appr, 'New Caesar');
    log(S, hid, 'crown', next.name + ' (' + TYPE_INFO[next.type].name + (next.gender === 'f' ? ', a woman' : '') + ') becomes Caesar of House ' + h.name + '. Approval ' + (appr >= 0 ? '+' : '') + appr + '.' + (vanished.length ? ' Unmarried siblings leave the court: ' + vanished.join(', ') + '.' : ''), { big: true });
    card(S, hid, { icon: 'crown', title: 'Hail ' + next.name, text: TYPE_INFO[next.type].name + ' Caesar of House ' + h.name + '. Approval ' + (appr >= 0 ? '+' : '') + appr + (next.spouse ? '' : next.gender === 'f' ? '. Unmarried: take a husband from another house or marry a commoner.' : '. Unmarried: find a bride or marry a commoner.'), kind: 'dynasty' });
    fx(S, { type: 'succession', h: hid, name: next.name, fem: next.gender === 'f' });
    if (next.spouse && !next.hadChildren) rollChildren(S, next);
    return next;
  }
  R.succession = succession;

  // marriage: partner === 'commoner' or a char id from another house. Normally the bride joins the groom's house;
  // with homeBride the groom joins hers (a woman who is Caesar, or a daughter first in line to the throne)
  function marry(S, aId, partner, homeBride) {
    const a = S.chars[aId];
    if (partner === 'commoner') {
      const gender = a.gender === 'm' ? 'f' : 'm';
      const ty = rollType(S, null, null);
      const sp = makeChar(S, a.house, gender, ty.t, { role: 'spouse', origin: 'commoner', commoner: true, spouse: a.id });
      a.spouse = sp.id;
      addAppr(S, a.house, -20, 'Commoner marriage');
      log(S, a.house, 'ring', a.name + ' marries the commoner ' + sp.name + ' (' + TYPE_INFO[sp.type].name + '). Approval −20.');
      fx(S, { type: 'marriage', h: a.house, commoner: true, a: a.name, b: sp.name });
      if (a.role === 'caesar' && !a.hadChildren) rollChildren(S, a);
      return sp;
    }
    const b = S.chars[partner];
    const bride = a.gender === 'f' ? a : b, groom = a.gender === 'f' ? b : a;
    if (homeBride) return marryIn(S, bride, groom);
    const giver = bride.house;
    bride.house = groom.house; bride.role = 'spouse'; bride.spouse = groom.id; groom.spouse = bride.id;
    addAppr(S, giver, 3, 'Marriage'); addAppr(S, groom.house, 3, 'Marriage');
    log(S, groom.house, 'ring', 'Marriage alliance: ' + bride.name + ' of House ' + H(S, giver).name + ' weds ' + groom.name + ' of House ' + H(S, groom.house).name + '. Both houses +3 approval; they may not attack each other while the couple lives.', { big: true });
    card(S, null, { icon: 'ring', title: 'A marriage alliance', text: bride.name + ' weds ' + groom.name + '. Houses ' + H(S, giver).name + ' and ' + H(S, groom.house).name + ' are bound.', kind: 'diplo', hs: [giver, groom.house] });
    fx(S, { type: 'marriage', h: groom.house, giver, bride: bride.name, groom: groom.name });
    if (groom.role === 'caesar' && !groom.hadChildren) rollChildren(S, groom);
    return bride;
  }
  function marryIn(S, bride, groom) { // the groom leaves his house for the bride's
    const giver = groom.house, home = bride.house;
    groom.house = home; groom.role = 'spouse'; bride.spouse = groom.id; groom.spouse = bride.id;
    addAppr(S, giver, 3, 'Marriage'); addAppr(S, home, 3, 'Marriage');
    log(S, home, 'ring', 'Marriage alliance: ' + groom.name + ' of House ' + H(S, giver).name + ' weds ' + (bride.role === 'caesar' ? 'the Empress ' : '') + bride.name + ' and joins House ' + H(S, home).name + '. Both houses +3 approval; they may not attack each other while the couple lives.', { big: true });
    card(S, null, { icon: 'ring', title: 'A marriage alliance', text: groom.name + ' weds ' + bride.name + ' and joins her house. Houses ' + H(S, giver).name + ' and ' + H(S, home).name + ' are bound.', kind: 'diplo', hs: [giver, home] });
    fx(S, { type: 'marriage', h: home, giver, bride: bride.name, groom: groom.name, joins: true });
    if (bride.role === 'caesar' && !bride.hadChildren) rollChildren(S, bride);
    return groom;
  }
  // once someone marries, other offers for them lapse (they could no longer be honoured)
  R.marry = (S, aId, partner, homeBride) => {
    const r = marry(S, aId, partner, homeBride);
    S.proposals = S.proposals.filter(p => p.kind !== 'marriage' || (S.chars[p.bride] && !S.chars[p.bride].spouse && S.chars[p.groom] && !S.chars[p.groom].spouse));
    return r;
  };
  R.canMarry = c => c && c.alive && !c.spouse && (c.role === 'caesar' || c.role === 'heir');
  R.canGive = c => c && c.alive && !c.spouse && c.role === 'heir' && c.gender === 'f';
  // the heirs in the order they would succeed today: the Caesar's own children first, sons before daughters, eldest first
  R.succLine = (S, hid) => {
    const h = H(S, hid), c = h && S.chars[h.caesar];
    const heirs = charsOf(S, hid, x => x.role === 'heir');
    const sortFn = (a, b) => (a.gender === b.gender ? 0 : a.gender === 'm' ? -1 : 1) || (a.birth - b.birth) || (a.order - b.order);
    return heirs.filter(x => c && x.parent === c.id).sort(sortFn).concat(heirs.filter(x => !c || x.parent !== c.id).sort(sortFn));
  };
  // a woman who may take a husband into her own house: an unmarried Empress, or the daughter first in line
  R.canHost = (S, c) => !!c && c.alive && !c.spouse && c.gender === 'f' && (c.role === 'caesar' || (c.role === 'heir' && R.succLine(S, c.house)[0] === c));
  R.canJoin = c => !!c && c.alive && !c.spouse && c.gender === 'm' && c.role === 'heir'; // a son who may leave for his bride's house

  // ------------------------------------------------------------------ elimination & victory
  function eliminate(S, hid, why) {
    const h = H(S, hid); if (!h || !h.alive) return;
    h.alive = false; h.out = why; h.outRound = S.round;
    for (const u of unitsOf(S, hid)) if (!u.watch) killUnit(S, u);
    for (const id in S.regions) {
      const st = S.regions[id]; if (st.owner !== hid) continue;
      st.owner = null;
      if (st.city) { st.city.revolt = false; if (!unitsAt(S, id, u => onLand(u) && !isSpy(u)).length) newUnit(S, 'REB', 'rebels', id); }
    }
    for (const c of charsOf(S, hid)) removeChar(S, c);
    for (const k in S.houses) { const o = S.houses[k]; if (o.liege === hid) { o.liege = null; log(S, k, 'scroll', 'With House ' + h.name + ' gone, ' + o.name + ' is released from fealty.'); } }
    for (const k in S.truces) if (k.split('|').includes(hid)) delete S.truces[k];
    S.proposals = S.proposals.filter(p => p.from !== hid && p.to !== hid);
    const i = S.order.indexOf(hid);
    if (i >= 0) {
      if (i === S.turn) S.skipCurrent = true;
      S.order.splice(i, 1);
      if (i < S.turn) S.turn--;
    }
    log(S, hid, 'skull', 'House ' + h.name + ' is destroyed' + (why === 'land' ? ': it holds no land.' : ': its bloodline is extinct.'), { big: true });
    fx(S, { type: 'eliminated', h: hid });
  }
  R.eliminate = eliminate;
  function checkElimination(S) {
    for (const id of S.order.slice()) {
      const h = H(S, id); if (!h.alive) continue;
      if (!ownedRegions(S, id).length) eliminate(S, id, 'land');
      else if (!h.caesar || !S.chars[h.caesar] || !S.chars[h.caesar].alive) eliminate(S, id, 'line');
    }
  }
  R.checkElimination = checkElimination;

  function victoryStatus(S) {
    const active = S.order.filter(id => H(S, id).alive);
    if (!active.length) return { done: false };
    const tops = new Set(active.map(id => H(S, id).liege || id));
    const emperor = tops.size === 1 ? [...tops][0] : null;
    const bloc = emperor && H(S, emperor) && !H(S, emperor).liege ? active : null;
    const unsettled = [];
    for (const r of MAP().regions) {
      if (r.type !== 'land' || EXEMPT.includes(r.id)) continue;
      const st = S.regions[r.id];
      if (!st.city || !bloc || !bloc.includes(st.owner)) unsettled.push(r.id);
    }
    return { emperor: bloc ? emperor : null, unified: !!bloc, unsettled, done: !!bloc && unsettled.length === 0 };
  }
  R.victoryStatus = victoryStatus;
  function checkVictory(S) {
    const v = victoryStatus(S);
    if (v.done) {
      S.phase = 'over'; S.winner = v.emperor;
      log(S, v.emperor, 'laurel', 'The Empire is unified! ' + H(S, v.emperor).name + ' rules as sole Augustus of Rome.', { big: true });
      card(S, v.emperor, { icon: 'laurel', title: 'Imperium restored', text: 'House ' + H(S, v.emperor).name + ' has unified the Empire.', kind: 'victory' });
      fx(S, { type: 'victory', h: v.emperor });
      return true;
    }
    const alive = S.order.filter(id => H(S, id).alive);
    if (alive.length === 0) { S.phase = 'over'; S.winner = null; return true; }
    return false;
  }
  R.checkVictory = checkVictory;

  // ------------------------------------------------------------------ turn cycle
  R.active = S => S.order[S.turn];

  R.beginTurn = function (S) {
    if (S.phase === 'over') return;
    let guard = 0;
    while (guard++ < 20) {
      if (!S.order.length) { S.phase = 'over'; return; }
      if (S.turn >= S.order.length) { S.turn = 0; endRound(S); if (S.phase === 'over') return; }
      const hid = S.order[S.turn], h = H(S, hid);
      S.skipCurrent = false;
      // refresh units
      for (const u of unitsOf(S, hid)) { u.mv = isSpy(u) ? SIC_LV[u.lvl].mv : (UNITS[u.type].mv || 0); u.acted = false; u.fresh = false; u.origin = null; }
      h.forcedToken = false;
      h.turnLog = S.log.length;
      log(S, hid, 'flag', 'Round ' + S.round + ': House ' + h.name + ' takes the stage.', { turnStart: true });
      fx(S, { type: 'turn', h: hid });
      // Caesar's mortality
      const c = S.chars[h.caesar];
      if (c && c.alive) {
        c.reign = (c.reign || 0) + 1;
        const th = deathThreshold(c.reign);
        if (th > 0) {
          const roll = d100(S);
          if (roll <= th) {
            log(S, hid, 'skull', c.name + ' dies of natural causes in the ' + ordinal(c.reign) + ' turn of his reign (rolled ' + roll + ', died on ≤' + th + ').', { big: true, roll, need: th });
            card(S, hid, { icon: 'skull', title: c.name + ' is dead', text: 'Natural causes, turn ' + c.reign + ' of the reign (rolled ' + roll + ' ≤ ' + th + ').', kind: 'death' });
            fx(S, { type: 'death', h: hid, name: c.name, cause: 'natural' });
            succession(S, hid, c, 'natural');
          } else log(S, hid, 'heart', c.name + ' survives turn ' + c.reign + ' of his reign (rolled ' + roll + ', needed >' + th + ').', { roll, need: th, minor: true });
        }
      }
      if (S.skipCurrent || !h.alive) { S.skipCurrent = false; if (!S.order.length) return; continue; }
      foreignQuota(S, hid);
      revoltCheck(S, hid);
      checkElimination(S);
      if (S.skipCurrent || !h.alive) { S.skipCurrent = false; continue; }
      return;
    }
  };
  function ordinal(n) { return n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'); }

  R.endTurn = function (S) {
    const hid = R.active(S);
    if (S.battle) return { ok: false, err: 'Finish the battle first.' };
    settle(S, hid, false);
    checkElimination(S);
    if (checkVictory(S)) return { ok: true };
    if (!S.skipCurrent) S.turn++;
    S.skipCurrent = false;
    R.beginTurn(S);
    checkVictory(S);
    return { ok: true };
  };

  function foreignQuota(S, hid) {
    const h = H(S, hid);
    if (!h.liege || !FACTIONS[h.liege]) return;
    const need = citiesOf(S, hid).length;
    const pool = unitsOf(S, hid, u => isLand(u) && !u.watch && !u.garrison && onLand(u)).sort((a, b) => (UNITS[a.type].cost || 0) - (UNITS[b.type].cost || 0));
    const f = FACTIONS[h.liege];
    if (pool.length < need) {
      log(S, hid, 'scroll', 'House ' + h.name + ' cannot meet its quota of ' + need + ' unit(s) for the ' + f.name + '. The fealty is dissolved.', { big: true });
      h.liege = null; return;
    }
    for (let i = 0; i < need; i++) killUnit(S, pool[i]);
    S.reserve = S.reserve || {}; S.reserve[h.liege] = (S.reserve[h.liege] || 0) + need;
    log(S, hid, 'scroll', 'House ' + h.name + ' sends ' + need + ' unit(s) to swell the ' + f.name + ' host, as its fealty demands.');
  }

  function revoltCheck(S, hid) {
    const h = H(S, hid), st = standing(h.approval);
    if (!st.revolt) return;
    const roll = st.revolt >= 100 ? 0 : d100(S);
    const trig = st.revolt >= 100 || roll <= st.revolt;
    if (!trig) { log(S, hid, 'shield', 'The provinces grumble but stay loyal (' + st.name + ': rolled ' + roll + ', revolt on ≤' + st.revolt + ').', { minor: true }); return; }
    const cands = productive(S, hid).filter(id => !R.isCapital(S, id, hid)).sort((a, b) => S.regions[b].city.size - S.regions[a].city.size);
    if (!cands.length) {
      h.forcedToken = true;
      log(S, hid, 'scales', 'Unrest! With no city able to revolt, House ' + h.name + ' is forced to collect Token taxes this turn' + (roll ? ' (rolled ' + roll + ')' : '') + '.', { big: true });
      card(S, hid, { icon: 'scales', title: 'Forced token taxes', text: 'Approval is ' + st.name + '. The people refuse more than token taxes this turn.', kind: 'revolt' });
      return;
    }
    const rid = cands[0], city = S.regions[rid].city;
    city.revolt = true;
    const [nl, na] = st.rebels;
    const rebels = [];
    for (let i = 0; i < nl; i++) rebels.push(newUnit(S, 'LEVY', 'rebels', rid));
    for (let i = 0; i < na; i++) rebels.push(newUnit(S, 'RARCH', 'rebels', rid));
    log(S, hid, 'fire', reg(rid).name + ' revolts against House ' + h.name + '! (' + st.name + (roll ? ', rolled ' + roll + ' ≤ ' + st.revolt : ', automatic') + ') ' + nl + ' levy spears and ' + na + ' archers seize the city.', { big: true, region: rid });
    card(S, hid, { icon: 'fire', title: reg(rid).name + ' revolts', text: nl + ' rebel levies and ' + na + ' archers hold the city. It pays nothing until retaken.', kind: 'revolt', region: rid });
    fx(S, { type: 'revolt', region: rid });
    const garrison = unitsAt(S, rid, u => u.owner === hid && onLand(u) && !isSpy(u));
    if (garrison.length) {
      log(S, hid, 'swords', 'The garrison of ' + reg(rid).name + ' is attacked by the rebels.');
      const b = R.startBattle(S, 'rebels', rebels.map(u => u.id), rid, { auto: true, origin: rid, revolt: true });
      R.resolveAuto(S);
      if (!unitsAt(S, rid, u => u.owner === 'rebels').length) { city.revolt = false; log(S, hid, 'shield', 'The garrison crushes the revolt in ' + reg(rid).name + '.'); }
    }
  }

  // ------------------------------------------------------------------ round end
  function endRound(S) {
    log(S, null, 'hourglass', 'End of round ' + S.round + '. The board acts.', { roundEnd: true });
    fx(S, { type: 'roundEnd', round: S.round });
    invadersAct(S);
    hordeArrives(S);
    const V = (S.cfg && S.cfg.variant) || {}; // optional rule variants (default: the manual's rules)
    if (S.round >= 3) {
      if (V.huns !== false && (!V.hunEvery || (S.round - 3) % V.hunEvery === 0)) stageHorde(S);
      if (V.invasions !== false && (!V.invEvery || (S.round - 3) % V.invEvery === 0)) invasionRoll(S);
    }
    watchUpkeep(S);
    respawn(S);
    S.proposals = S.proposals.filter(p => S.round - p.round < 2);
    checkElimination(S);
    S.round++;
  }
  R.endRound = endRound;

  function hunGroups(round) { return round >= 12 ? 4 : round >= 9 ? 3 : round >= 6 ? 2 : 1; }
  R.hunGroups = hunGroups;
  function hunSize(d) { return d > 89 ? 10 : d > 74 ? 5 : d > 50 ? 3 : d > 19 ? 2 : 1; }
  R.hunSize = hunSize;
  function stageHorde(S) {
    const g = hunGroups(S.round);
    const groups = [];
    for (let i = 0; i < g; i++) { const d = d100(S); groups.push({ roll: d, size: hunSize(d) }); }
    const extra = (S.reserve && S.reserve.huns) || 0; if (S.reserve) S.reserve.huns = 0;
    const total = groups.reduce((a, b) => a + b.size, 0);
    S.horde.push({ groups, extra, arrive: S.round + 1 });
    log(S, null, 'horse', 'The Huns gather beyond the Danube: ' + g + ' group' + (g > 1 ? 's' : '') + ' (' + groups.map(x => x.size + ' Huns, rolled ' + x.roll).join('; ') + ') each led by a Steppe King' + (extra ? ', plus ' + extra + ' tributary warriors' : '') + '. They strike Noricum at the end of next round.', { big: true, faction: 'huns' });
    card(S, null, { icon: 'horse', title: 'The Huns are coming', text: (total + g + extra) + ' warriors (' + g + ' Steppe King' + (g > 1 ? 's' : '') + ') will strike the Imperial Watch at Noricum at the end of round ' + (S.round + 1) + '.', kind: 'invasion', region: 'noricum', faction: 'huns' });
    fx(S, { type: 'horde', round: S.round + 1, n: total + g + extra, groups: g });
  }
  function hordeArrives(S) {
    const due = S.horde.filter(x => x.arrive <= S.round);
    S.horde = S.horde.filter(x => x.arrive > S.round);
    for (const hd of due) {
      const ids = [];
      for (const g of hd.groups) { ids.push(newUnit(S, 'KING', 'huns', 'noricum').id); for (let i = 0; i < g.size; i++) ids.push(newUnit(S, 'HUN', 'huns', 'noricum').id); }
      for (let i = 0; i < (hd.extra || 0); i++) ids.push(newUnit(S, 'WAR', 'huns', 'noricum').id);
      const defenders = unitsAt(S, 'noricum', u => onLand(u) && !isSpy(u) && hostile(S, 'huns', u.owner) && u.owner !== 'huns');
      log(S, null, 'horse', 'The Hun horde (' + ids.length + ') falls upon Noricum!' + (defenders.length ? ' The Imperial Watch (' + defenders.length + ') stands to meet them.' : ' The Watch is empty — the passes lie open.'), { big: true, faction: 'huns', region: 'noricum' });
      fx(S, { type: 'invasion', faction: 'huns', region: 'noricum', n: ids.length });
      if (defenders.length) {
        R.startBattle(S, 'huns', ids, 'noricum', { auto: true, origin: 'noricum', invasion: true });
        R.resolveAuto(S);
      }
      const left = unitsAt(S, 'noricum', u => u.owner === 'huns').length;
      fx(S, { type: 'invasionResult', faction: 'huns', region: 'noricum', left });
      if (left) card(S, null, { icon: 'horse', title: 'The Huns break through', text: left + ' Huns pour through Noricum and ride for the richest cities of the Empire.', kind: 'invasion', region: 'noricum', faction: 'huns' });
      else card(S, null, { icon: 'shield', title: 'The Watch holds', text: 'The Imperial Watch has thrown back the Huns at Noricum.', kind: 'invasion', region: 'noricum', faction: 'huns' });
    }
  }
  function invasionRoll(S) {
    const d = d100(S);
    let list = [];
    if (d < 25) list = ['franks']; else if (d <= 50) list = ['goths']; else if (d <= 75) list = ['persians']; else if (d <= 89) list = ['picts'];
    else if (d <= 95) list = []; else list = ['franks', 'goths', 'persians', 'picts'];
    if (!list.length) { log(S, null, 'shield', 'The frontiers are quiet this year (invasion roll ' + d + ').', { minor: true }); return; }
    for (const f of list) spawnInvasion(S, f, d);
  }
  function spawnInvasion(S, f, d) {
    const F = FACTIONS[f], at = F.entry;
    const extra = (S.reserve && S.reserve[f]) || 0; if (S.reserve) S.reserve[f] = 0;
    const ids = [];
    for (let i = 0; i < 5 + extra; i++) ids.push(newUnit(S, 'WAR', f, at).id);
    log(S, null, 'axe', 'Invasion! ' + (5 + extra) + ' ' + F.name + ' warbands strike ' + reg(at).name + ' (roll ' + d + ').', { big: true, faction: f, region: at });
    fx(S, { type: 'invasion', faction: f, region: at, n: ids.length });
    const defenders = unitsAt(S, at, u => onLand(u) && !isSpy(u) && u.owner !== f && hostile(S, f, u.owner) && !R.isFaction(u.owner));
    if (defenders.length) { R.startBattle(S, f, ids, at, { auto: true, origin: at, invasion: true }); R.resolveAuto(S); }
    else raidSack(S, f, at);
    const left = unitsAt(S, at, u => u.owner === f).length;
    fx(S, { type: 'invasionResult', faction: f, region: at, left });
    card(S, null, { icon: 'axe', title: F.name + ' invade ' + reg(at).name, text: left ? left + ' warbands have broken through and will raid the richest holdings.' : 'The invaders were destroyed at the frontier.', kind: 'invasion', region: at, faction: f });
  }
  function raidable(S, f, rid) {
    const st = S.regions[rid]; if (!st.city || !st.owner || st.city.size < ((S.cfg && S.cfg.variant && S.cfg.variant.raidMin) || 2)) return false; // a ruin holds nothing worth taking
    const h = H(S, st.owner); if (!h) return false;
    if (h.liege === f) return false;
    if (f === 'persians' && h.religion === 'zoroastrianism') return false;
    return !(S.raided[f] || []).includes(rid);
  }
  // Approval lost by the owner of a sacked city: the agreed rule follows the damage, 4 per point of output
  // destroyed, at most the manual's 20 (a city of 1 loses nothing, so costs nothing). The sacker's gain stays as written.
  // Other modes are test switches (S.cfg.variant.sackScale: 'flat', 'tier', 'linear').
  R.sackAppr = function (S, base, before, after) {
    const V = S.cfg && S.cfg.variant, m = (V && V.sackScale) || 'damage';
    if (m === 'flat') return base;
    if (m === 'tier') return before >= 5 ? base : before >= 3 ? Math.round(base / 2) : before === 2 ? Math.round(base / 4) : 0;
    if (m === 'damage') return Math.min(base, 4 * (before - after)); // 4 approval per point of output destroyed
    if (m === 'linear') return Math.min(base, Math.round(base * before / 10));
    return base;
  };
  function raidSack(S, f, rid) {
    if (!raidable(S, f, rid)) return false;
    const st = S.regions[rid], c = st.city;
    const before = c.size; c.size = Math.max(1, Math.floor(c.size / 2)); c.sackedR = S.round;
    (S.raided[f] = S.raided[f] || []).push(rid);
    const pen = R.sackAppr(S, (S.cfg && S.cfg.variant && S.cfg.variant.raidAppr != null) ? S.cfg.variant.raidAppr : 20, before, c.size); // the owner loses approval in step with the damage
    if (pen) addAppr(S, st.owner, -pen, 'City sacked');
    log(S, st.owner, 'fire', 'The ' + FACTIONS[f].name + ' sack ' + reg(rid).name + ': its output falls from ' + before + ' to ' + c.size + '. House ' + H(S, st.owner).name + ' approval −' + pen + '.', { big: true, region: rid, faction: f });
    fx(S, { type: 'sack', region: rid, by: f, before, after: c.size, prev: st.owner });
    if (!(S.cfg && S.cfg.variant && S.cfg.variant.raidHome === false)) goHome(S, f, rid); // agreed reading: raiders attack the richest holdings they can find, sack one city and go home with the plunder
    return true;
  }
  function goHome(S, f, rid) {
    const ids = unitsAt(S, rid, u => u.owner === f).map(u => u.id); if (!ids.length) return;
    for (const id of ids) delete S.units[id];
    log(S, null, 'axe', 'Laden with plunder, the ' + FACTIONS[f].name + ' (' + ids.length + ') leave ' + reg(rid).name + ' and ride for home.', { faction: f, region: rid });
    fx(S, { type: 'withdraw', region: rid, faction: f });
  }
  R.raidSack = raidSack;
  function landPath(S, from, to, f) {
    const prev = { [from]: null }, q = [from];
    while (q.length) {
      const x = q.shift(); if (x === to) break;
      let nb = reg(x).landAdj.slice();
      if (f === 'picts') { if (x === 'britannia') nb.push('belgica'); if (x === 'belgica') nb.push('britannia'); }
      for (const y of nb) if (!(y in prev)) { prev[y] = x; q.push(y); }
    }
    if (!(to in prev)) return null;
    const path = []; let c = to; while (c) { path.unshift(c); c = prev[c]; } return path;
  }
  R.landPath = landPath;
  function invadersAct(S) {
    const groups = {};
    for (const k in S.units) { const u = S.units[k]; if (FOREIGN.includes(u.owner)) { const key = u.owner + '@' + u.loc; (groups[key] = groups[key] || []).push(u.id); } }
    for (const key in groups) {
      const [f, loc] = key.split('@');
      const ids = groups[key].filter(id => S.units[id]);
      if (!ids.length) continue;
      // choose richest raidable target reachable by land
      let best = null;
      for (const rid in S.regions) {
        if (!raidable(S, f, rid)) continue;
        const p = landPath(S, loc, rid, f); if (!p) continue;
        const size = S.regions[rid].city.size;
        if (!best || size > best.size || (size === best.size && p.length < best.p.length)) best = { rid, size, p };
      }
      if (!best) {
        let idle = 0; for (const id of ids) { const u = S.units[id]; u.idle = (u.idle || 0) + 1; idle = Math.max(idle, u.idle); }
        if (idle >= 2) { for (const id of ids) delete S.units[id]; log(S, null, 'axe', 'The ' + FACTIONS[f].name + ' in ' + reg(loc).name + ', finding nothing left to plunder, withdraw beyond the frontier with their loot.', { faction: f, region: loc }); fx(S, { type: 'withdraw', region: loc, faction: f }); }
        else log(S, null, 'axe', 'The ' + FACTIONS[f].name + ' in ' + reg(loc).name + ' find nothing left to plunder and linger.', { minor: true, faction: f });
        continue;
      }
      if (best.p.length === 1) { raidSack(S, f, loc); continue; }
      const next = best.p[1];
      for (const id of ids) S.units[id].loc = next;
      fx(S, { type: 'move', units: ids, path: [loc, next], owner: f });
      const defenders = unitsAt(S, next, u => onLand(u) && !isSpy(u) && u.owner !== f && !R.isFaction(u.owner) && hostile(S, f, u.owner));
      log(S, null, 'axe', 'The ' + FACTIONS[f].name + ' (' + ids.length + ') march from ' + reg(loc).name + ' into ' + reg(next).name + ', making for ' + reg(best.rid).name + '.', { faction: f, region: next });
      if (defenders.length) {
        for (const id of ids) S.units[id].origin = loc;
        R.startBattle(S, f, ids, next, { auto: true, origin: loc, invasion: true });
        R.resolveAuto(S);
      }
      if (unitsAt(S, next, u => u.owner === f).length) raidSack(S, f, next);
    }
    for (const f of FOREIGN) if (!unitsOf(S, f).length) S.raided[f] = [];
  }

  function watchUpkeep(S) {
    const W = S.watch;
    let cmd = W.commander ? S.chars[W.commander] : null;
    if (cmd && cmd.alive) {
      W.cmdTurns++;
      const th = deathThreshold(W.cmdTurns);
      if (th > 0) {
        const roll = d100(S);
        if (roll <= th) {
          removeChar(S, cmd); cmd.role = 'dead';
          log(S, cmd.house, 'skull', cmd.name + ', commander of the Imperial Watch, dies at his post (rolled ' + roll + ' ≤ ' + th + ').', { big: true, region: 'noricum' });
          fx(S, { type: 'death', h: cmd.house, name: cmd.name, cause: 'watch', region: 'noricum' });
          W.commander = null; cmd = null;
        }
      }
    } else { W.commander = null; cmd = null; }
    if (!cmd) chooseCommander(S);
    cmd = W.commander ? S.chars[W.commander] : null;
    if (cmd) {
      const n = cmd.type === 'legendary' ? 2 : cmd.type === 'revered' ? 1 : 0;
      const owner = H(S, cmd.house) && H(S, cmd.house).alive ? cmd.house : null;
      if (n && owner) { for (let i = 0; i < n; i++) newUnit(S, 'L', owner, 'noricum', { watch: true }); log(S, owner, 'tower', cmd.name + ' raises ' + n + ' Limitanei for the Watch at Noricum.', { minor: true }); }
    }
    let donors = [];
    for (const k in S.houses) {
      const h = S.houses[k];
      if (!h.skipped) continue;
      const st = S.regions[h.capital];
      if (st.owner === k) { newUnit(S, 'L', k, 'noricum', { watch: true }); donors.push(h.name); }
    }
    if (donors.length) log(S, null, 'tower', 'The absent houses (' + donors.join(', ') + ') each send a Limitanei to the Imperial Watch.', { minor: true });
  }
  function chooseCommander(S) {
    let best = null;
    for (const k in S.chars) { const c = S.chars[k]; if (c.alive && c.role === 'watch' && (!best || rank(c.type) > rank(best.type))) best = c; }
    if (best) { S.watch.commander = best.id; S.watch.cmdTurns = 0; log(S, best.house, 'tower', best.name + ' (' + TYPE_INFO[best.type].name + ') takes command of the Imperial Watch.', { big: true, region: 'noricum' }); }
  }
  R.chooseCommander = chooseCommander;
  R.watchDefMod = function (S) {
    const c = S.watch.commander ? S.chars[S.watch.commander] : null; if (!c || !c.alive) return 0;
    return { legendary: 10, revered: 10, competent: 10, lazy: 0, stupid: -10, insane: -20 }[c.type];
  };

  function respawn(S) {
    let back = [], lost = [];
    const lostIds = [], backIds = []; // for the board's animation only
    for (const r of MAP().regions) {
      if (r.type !== 'land' || r.id === 'noricum') continue;
      const st = S.regions[r.id];
      const occ = unitsAt(S, r.id, u => onLand(u) && !isSpy(u)).length > 0;
      if (occ) continue;
      const own = st.owner ? H(S, st.owner) : null;
      if (st.city && own) continue;
      if (own && !st.city) { lost.push(r.name + ' (' + own.name + ')'); lostIds.push(r.id); st.owner = null; spawnNative(S, r.id); continue; }
      if (!own && st.city) { newUnit(S, 'REB', 'rebels', r.id); continue; }
      if (!own && st.cleared) { spawnNative(S, r.id); back.push(r.name); backIds.push(r.id); }
    }
    if (lost.length) log(S, null, 'flag', 'Ungarrisoned lands without a city slip back to the rebels: ' + lost.join(', ') + '.', { big: lost.length > 0 });
    if (back.length) log(S, null, 'flag', 'Rebels reoccupy empty lands: ' + back.join(', ') + '.', { minor: true });
    if (lostIds.length || backIds.length) fx(S, { type: 'respawn', lost: lostIds, back: backIds });
  }
})(typeof window !== 'undefined' ? window : globalThis);
