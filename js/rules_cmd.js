/* Imperium — player commands. exec(S, cmd) is the single entry point for every action. */
(function (root) {
  'use strict';
  const R = root.IMP_RULES;
  const { log, fx, card, H, reg, rs, unitsAt, unitsOf, newUnit, killUnit, cargoOf, charsOf, addAppr, hostile, mayAttack, friendly,
    bound, truce, tkey, hasBonus, isShip, isSpy, isLand, onLand, preferSea } = R._i;
  const { UNITS, SIC_LV, FACTIONS, FOREIGN, TAXES, VASSAL_TAX, RELIGIONS, TYPE_INFO } = R;
  const E = err => ({ ok: false, err });
  const OK = x => Object.assign({ ok: true }, x || {});

  R.unitCost = (S, hid, type, lvl) => {
    const base = type === 'SIC' ? SIC_LV[lvl || 1].cost : UNITS[type].cost;
    return Math.max(1, base - (H(S, hid).religion === 'imperial' ? 1 : 0));
  };
  R.buildCost = 10; R.investCost = 3; R.convertCost = 50;

  function buildCity(S, hid, rid) {
    const st = S.regions[rid], h = H(S, hid);
    if (!st || reg(rid).type !== 'land' || rid === 'noricum') return E('Cannot build there.');
    if (st.owner !== hid) return E('You must hold the territory.');
    if (st.city) return E('There is already a city.');
    if (R.occupied(S, rid, hid)) return E('Enemies occupy the territory.');
    if (h.denarii < R.buildCost) return E('Need ' + R.buildCost + ' denarii.');
    h.denarii -= R.buildCost;
    const size = hasBonus(S, hid, 'severus') ? 4 : 3;
    st.city = { size, max: 10, founded: S.round, founder: hid };
    log(S, hid, 'hammer', 'House ' + h.name + ' founds a city at ' + reg(rid).name + ' (output ' + size + ').', { region: rid });
    fx(S, { type: 'city', region: rid });
    if (h.religion === 'imperial') { newUnit(S, 'L', hid, rid); log(S, hid, 'sun', 'Imperial Cult: a free Limitanei musters at ' + reg(rid).name + '.', { minor: true }); }
    return OK();
  }
  function invest(S, hid, rid, n) {
    n = Math.max(1, n | 0);
    const st = S.regions[rid], h = H(S, hid);
    if (!st || st.owner !== hid || !st.city) return E('Not your city.');
    if (st.city.revolt) return E('The city is in revolt.');
    if (st.city.size + n > st.city.max) return E('Maximum output is ' + st.city.max + '.');
    const cost = n * R.investCost; if (h.denarii < cost) return E('Need ' + cost + ' denarii.');
    h.denarii -= cost; st.city.size += n;
    log(S, hid, 'up', 'House ' + h.name + ' invests ' + cost + ' denarii in ' + reg(rid).name + ': output ' + (st.city.size - n) + ' → ' + st.city.size + '.', { minor: true, region: rid });
    fx(S, { type: 'invest', region: rid });
    if (st.city.size >= st.city.max) {
      log(S, hid, 'up', reg(rid).name + ' reaches maximum output (' + st.city.max + ') and can now deploy troops.', { region: rid });
      if (h.religion === 'imperial') { newUnit(S, 'PG', hid, rid); log(S, hid, 'sun', 'Imperial Cult: a free Praetorian Guard is raised at ' + reg(rid).name + '.'); }
    }
    return OK();
  }
  function recruit(S, hid, c) {
    const h = H(S, hid), rid = c.region, type = c.utype, n = Math.max(1, Math.min(20, c.n | 0 || 1));
    if (!R.deployable(S, rid, hid)) return E('Troops can only be deployed in your first city, a city at maximum output, or Noricum.');
    if (type !== 'SIC' && !R.BUYABLE.includes(type)) return E('Unknown unit.');
    const lvl = type === 'SIC' ? Math.max(1, Math.min(5, c.lvl | 0 || 1)) : 0;
    const ship = type !== 'SIC' && UNITS[type].kind === 'ship';
    if (rid === 'noricum' && (ship || type === 'SIC')) return E('Only land troops join the Imperial Watch.');
    let loc = rid;
    if (ship) { if (!reg(rid).coastal) return E('Ships need a coastal city.'); loc = c.sea && reg(rid).seaAdj.includes(c.sea) ? c.sea : preferSea(rid); }
    const cost = R.unitCost(S, hid, type, lvl) * n;
    if (h.denarii < cost) return E('Need ' + cost + ' denarii.');
    h.denarii -= cost;
    for (let i = 0; i < n; i++) newUnit(S, type, hid, loc, { fresh: true, watch: rid === 'noricum' || undefined, lvl: lvl || undefined });
    const nm = type === 'SIC' ? 'level ' + lvl + ' Sicari' + (n > 1 ? 'i' : 'us') : n + ' ' + UNITS[type].name;
    log(S, hid, type === 'SIC' ? 'dagger' : rid === 'noricum' ? 'tower' : 'helmet', 'House ' + h.name + ' ' + (rid === 'noricum' ? 'sends ' + nm + ' to the Imperial Watch' : 'recruits ' + (type === 'SIC' ? n + ' ' : '') + nm + ' at ' + reg(loc).name) + ' (−' + cost + ').', { region: loc, private: type === 'SIC' ? hid : undefined, minor: type === 'SIC' });
    fx(S, { type: 'recruit', region: loc, h: hid, utype: type, n, watch: rid === 'noricum', spy: type === 'SIC' });
    return OK();
  }
  function disband(S, hid, ids) {
    const us = ids.map(id => S.units[id]).filter(Boolean);
    if (!us.length) return E('Nothing selected.');
    if (us.some(u => u.owner !== hid || u.watch || u.garrison)) return E('Those units cannot be disbanded.');
    const where = us[0].ship && S.units[us[0].ship] ? S.units[us[0].ship].loc : us[0].loc;
    for (const u of us) killUnit(S, u);
    log(S, hid, 'scroll', 'House ' + H(S, hid).name + ' disbands ' + us.length + ' unit(s).', { minor: true });
    fx(S, { type: 'disband', h: hid, region: where, n: us.length });
    return OK();
  }

  // ------------------------------------------------------------------ diplomacy
  function canSwear(S, hid, to) {
    const h = H(S, hid);
    if (h.swornRound === S.round) return E('You may only swear fealty once per turn.');
    if (h.liege === to) return E('Already sworn.');
    if (FOREIGN.includes(to)) return OK();
    const t = H(S, to);
    if (!t || !t.alive || t.skipped || to === hid) return E('Not a valid emperor.');
    if (t.liege) return E('House ' + t.name + ' is itself sworn to another.');
    return OK();
  }
  R.canSwear = canSwear;
  function swear(S, hid, to) {
    const ok = canSwear(S, hid, to); if (!ok.ok) return ok;
    const h = H(S, hid);
    h.liege = to; h.swornRound = S.round; h.vassalTax = 'normal'; h.stimulus = 0;
    const tn = H(S, to) ? 'House ' + H(S, to).name : 'the ' + FACTIONS[to].name;
    const moved = [];
    for (const k in S.houses) { const o = S.houses[k]; if (o.liege === hid && k !== hid) { o.liege = to; moved.push(o.name); } }
    log(S, hid, 'crown', 'House ' + h.name + ' swears fealty to ' + tn + (H(S, to) ? ', who is hailed Emperor' : '') + '.' + (moved.length ? ' Its own governors (' + moved.join(', ') + ') are now sworn to ' + tn + '.' : ''), { big: true });
    card(S, null, { icon: 'crown', title: 'Fealty sworn', text: 'House ' + h.name + ' kneels to ' + tn + '.', kind: 'diplo', hs: [hid, to] });
    fx(S, { type: 'fealty', h: hid, to });
    return OK();
  }
  R.swear = swear;

  function validProposal(S, hid, p) {
    const t = H(S, p.to);
    if (!t || !t.alive || t.skipped || p.to === hid) return E('Choose a rival house.');
    const h = H(S, hid);
    switch (p.kind) {
      case 'marriage': {
        const b = S.chars[p.bride], g = S.chars[p.groom];
        if (p.home === 'bride') { if (!R.canHost(S, b) || !R.canJoin(g)) return E('Pick an unmarried Empress or a daughter first in line, and an unmarried son.'); }
        else if (!R.canGive(b) || !g || !g.alive || g.gender !== 'm' || g.spouse || !(g.role === 'caesar' || g.role === 'heir')) return E('Pick an unmarried daughter and an unmarried son or Caesar.');
        const pair = [b.house, g.house].sort().join(), want = [hid, p.to].sort().join();
        if (pair !== want) return E('One partner must come from each house.');
        return OK();
      }
      case 'truce': if (truce(S, hid, p.to)) return E('Already at truce.'); if (bound(S, hid, p.to)) return E('Already allied.'); return OK();
      case 'loan': if (!(p.amount > 0)) return E('Name an amount.'); return OK();
      case 'fealtyOffer': return canSwear(S, hid, p.to);
      case 'fealtyDemand': if (h.denarii < (p.amount || 0)) return E('You cannot pay that.'); if (h.liege) return E('You are yourself sworn to another.'); if (t.liege === hid) return E('They are already your governor.'); return OK();
    }
    return E('Unknown proposal.');
  }
  function propose(S, hid, c) {
    const p = { id: 'p' + (S.nextId++), from: hid, to: c.to, kind: c.kind, bride: c.bride, groom: c.groom, amount: Math.max(0, c.amount | 0), round: S.round };
    if (c.kind === 'marriage' && c.home === 'bride') p.home = 'bride'; // the groom joins the bride's house
    const v = validProposal(S, hid, p); if (!v.ok) return v;
    if (S.proposals.some(q => q.from === hid && q.to === p.to && q.kind === p.kind)) return E('That offer is already waiting for an answer.');
    S.proposals.push(p);
    log(S, hid, 'scroll', describe(S, p) + '.', { diplo: true });
    fx(S, { type: 'proposal', p });
    return OK({ pid: p.id });
  }
  function describe(S, p) {
    const a = 'House ' + H(S, p.from).name, b = 'House ' + H(S, p.to).name;
    switch (p.kind) {
      case 'marriage': {
        const who = c => c ? c.name + ' (' + (R.TYPE_INFO[c.type] ? R.TYPE_INFO[c.type].name : c.type) + ', House ' + H(S, c.house).name + ')' : '?';
        const br = S.chars[p.bride], gr = S.chars[p.groom];
        return a + ' proposes a marriage to ' + b + ': ' + (p.home === 'bride' ? who(gr) + ' to wed ' + who(br) + ' and join her house' : who(br) + ' to wed ' + who(gr) + ' and join his house');
      }
      case 'truce': return a + ' offers ' + b + ' a truce';
      case 'loan': return a + ' asks ' + b + ' for ' + p.amount + ' denarii';
      case 'fealtyOffer': return a + ' offers to swear fealty to ' + b + (p.amount ? ' if paid ' + p.amount + ' denarii' : '');
      case 'fealtyDemand': return a + ' demands that ' + b + ' swear fealty' + (p.amount ? ', offering ' + p.amount + ' denarii' : '');
    }
    return a + ' sends an envoy to ' + b;
  }
  R.describeProposal = describe;
  function respond(S, who, pid, accept, why) {
    const i = S.proposals.findIndex(p => p.id === pid); if (i < 0) return E('That offer has lapsed.');
    const p = S.proposals[i]; if (p.to !== who) return E('Not addressed to you.');
    S.proposals.splice(i, 1);
    const a = H(S, p.from), b = H(S, p.to);
    if (!accept) {
      const given = p.kind === 'marriage' ? S.chars[p.home === 'bride' ? p.groom : p.bride] : null;
      const reason = why === 'onlyHeir' && given ? given.name + ' is their only heir' : null; // presentation only
      log(S, who, 'scroll', 'House ' + b.name + ' declines: ' + describe(S, p) + (reason ? ' (' + reason + ')' : '') + '.', { diplo: true });
      fx(S, { type: 'reply', p, accept: false, reason }); return OK();
    }
    const v = validProposal(S, p.from, p); if (!v.ok) { log(S, who, 'scroll', 'The offer can no longer be honoured (' + v.err + ')', { diplo: true }); return v; }
    switch (p.kind) {
      case 'marriage': R.marry(S, p.bride, p.groom, p.home === 'bride'); break;
      case 'truce': S.truces[tkey(p.from, p.to)] = true; log(S, p.from, 'hand', 'Houses ' + a.name + ' and ' + b.name + ' agree a truce: their armies may pass and share ground.', { big: true }); fx(S, { type: 'truce', a: p.from, b: p.to }); break;
      case 'loan': { const amt = Math.min(p.amount, b.denarii); b.denarii -= amt; a.denarii += amt; log(S, p.to, 'coin', 'House ' + b.name + ' lends ' + amt + ' denarii to House ' + a.name + '.'); fx(S, { type: 'gift', from: p.to, to: p.from, amt }); break; }
      case 'fealtyOffer': { if (b.denarii < p.amount) return E('Not enough denarii.'); b.denarii -= p.amount; a.denarii += p.amount; swear(S, p.from, p.to); break; }
      case 'fealtyDemand': { if (a.denarii < p.amount) return E('They can no longer pay.'); a.denarii -= p.amount; b.denarii += p.amount; const r = swear(S, p.to, p.from); if (!r.ok) return r; break; }
    }
    fx(S, { type: 'reply', p, accept: true });
    return OK();
  }

  // ------------------------------------------------------------------ dynasty commands
  function marryCommoner(S, hid, cid) {
    const c = S.chars[cid]; if (!c || c.house !== hid || !R.canMarry(c)) return E('That character cannot marry.');
    R.marry(S, cid, 'commoner'); return OK();
  }
  function sendToWatch(S, hid, cid) {
    const c = S.chars[cid];
    if (!c || c.house !== hid || !c.alive || c.role !== 'heir' || c.spouse) return E('Only unmarried heirs may join the Watch.');
    c.role = 'watch';
    newUnit(S, 'CA', hid, 'noricum', { watch: true });
    log(S, hid, 'tower', c.name + ' (' + TYPE_INFO[c.type].name + ') joins the Imperial Watch at Noricum, bringing a unit of Cataphracts. He renounces the succession.', { region: 'noricum' });
    fx(S, { type: 'recruit', region: 'noricum', h: hid, utype: 'CA', n: 1, watch: true, heir: c.name });
    if (!S.watch.commander || !S.chars[S.watch.commander] || !S.chars[S.watch.commander].alive) R.chooseCommander(S);
    return OK();
  }
  function sacrifice(S, hid, cid) {
    const h = H(S, hid), c = S.chars[cid];
    if (h.religion !== 'baal') return E('Only followers of Baal-Hammon sacrifice children.');
    if (!c || c.house !== hid || !c.alive || c.role !== 'heir') return E('Choose a child of your house.');
    const spot = R.citiesOf(S, hid).find(r => R.deployable(S, r, hid));
    if (!spot) return E('You need a city able to deploy troops.');
    c.alive = false; c.role = 'gone'; c.died = S.round; if (c.spouse && S.chars[c.spouse]) { const sp = S.chars[c.spouse]; sp.alive = false; sp.role = 'gone'; } c.spouse = null;
    newUnit(S, 'WE', hid, spot, { fresh: true });
    addAppr(S, hid, -5, 'Sacrifice'); h.sacrificed++;
    log(S, hid, 'fire', c.name + ' is given to Baal-Hammon. A War Elephant arrives at ' + reg(spot).name + '. Approval −5.', { big: true });
    fx(S, { type: 'sacrifice', h: hid, region: spot, name: c.name });
    fx(S, { type: 'recruit', region: spot, h: hid, utype: 'WE', n: 1 });
    return OK();
  }

  // ------------------------------------------------------------------ dispatcher
  const BATTLE_CMDS = ['battleRound', 'battleRetreat', 'battleAuto'];
  R.exec = function (S, cmd) {
    if (!cmd || !cmd.type) return E('Bad command.');
    if (S.phase === 'over') return E('The game is over.');
    const hid = cmd.house;
    const h = H(S, hid); if (!h || !h.alive) return E('Unknown house.');
    if (cmd.type === 'respond') return respond(S, hid, cmd.pid, !!cmd.accept, cmd.why);
    if (BATTLE_CMDS.includes(cmd.type)) {
      if (!S.battle || S.battle.att !== hid) return E('No battle to command.');
      if (cmd.type === 'battleRound') { R.battleRound(S); return OK(); }
      if (cmd.type === 'battleRetreat') return R.battleRetreat(S) || OK();
      if (cmd.type === 'battleAuto') { R.resolveAuto(S); while (S.battle) R.battleRound(S); return OK(); }
    }
    if (R.active(S) !== hid) return E('It is not your turn.');
    if (S.battle) return E('Finish the battle first.');
    switch (cmd.type) {
      case 'endTurn': {
        const pr = R.settle(S, hid, true);
        if (pr.after < 0 && !cmd.force) return E('Bankrupt: disband units or borrow before ending your turn (short by ' + (-pr.after) + ').');
        return R.endTurn(S);
      }
      case 'setTax': if (!TAXES[cmd.level]) return E('Bad tax level.'); if (h.forcedToken) return E('The people force token taxes this turn.'); h.tax = cmd.level; return OK();
      case 'buildCity': return buildCity(S, hid, cmd.region);
      case 'invest': return invest(S, hid, cmd.region, cmd.n);
      case 'recruit': return recruit(S, hid, cmd);
      case 'disband': return disband(S, hid, cmd.units || []);
      case 'move': return R.move(S, hid, cmd.units || [], cmd.to);
      case 'attackHere': return R.attackHere(S, hid, cmd.units || [], cmd.region, cmd.target);
      case 'seizeHere': return R.seizeHere(S, hid, cmd.units || [], cmd.region);
      case 'spy': return R.spy(S, hid, cmd);
      case 'marryCommoner': return marryCommoner(S, hid, cmd.char);
      case 'watch': return sendToWatch(S, hid, cmd.char);
      case 'sacrifice': return sacrifice(S, hid, cmd.char);
      case 'swear': return swear(S, hid, cmd.to);
      case 'propose': return propose(S, hid, cmd);
      case 'vassalTax': {
        const g = H(S, cmd.gov); if (!g || g.liege !== hid) return E('Not your governor.');
        if (!VASSAL_TAX.hasOwnProperty(cmd.level)) return E('Bad level.');
        g.vassalTax = cmd.level; g.stimulus = cmd.level === 'stimulus' ? Math.max(0, cmd.amount | 0) : 0;
        log(S, hid, 'scales', 'Emperor ' + h.name + ' sets the tribute of ' + g.name + ' to ' + (cmd.level === 'stimulus' ? 'a stimulus of ' + g.stimulus + ' denarii' : cmd.level) + '.', { minor: true });
        return OK();
      }
      case 'gift': {
        const t = H(S, cmd.to), amt = Math.max(0, cmd.amount | 0);
        if (!t || !t.alive || t.skipped || cmd.to === hid) return E('Choose a house.');
        if (amt <= 0 || amt > h.denarii) return E('Not enough denarii.');
        h.denarii -= amt; t.denarii += amt;
        log(S, hid, 'coin', 'House ' + h.name + ' sends ' + amt + ' denarii to House ' + t.name + '.');
        fx(S, { type: 'gift', from: hid, to: cmd.to, amt });
        return OK();
      }
      case 'war': {
        if (!truce(S, hid, cmd.to)) return E('No truce to break.');
        delete S.truces[tkey(hid, cmd.to)];
        log(S, hid, 'swords', 'House ' + h.name + ' renounces its truce with House ' + H(S, cmd.to).name + '.', { big: true });
        fx(S, { type: 'truceBroken', a: hid, b: cmd.to });
        return OK();
      }
      case 'convert': {
        if (!RELIGIONS[cmd.religion] || cmd.religion === h.religion) return E('Choose a different faith.');
        if (h.denarii < R.convertCost) return E('Conversion costs ' + R.convertCost + ' denarii.');
        h.denarii -= R.convertCost; h.religion = cmd.religion;
        log(S, hid, 'temple', 'House ' + h.name + ' converts to ' + RELIGIONS[cmd.religion].name + ' (−' + R.convertCost + ').', { big: true });
        fx(S, { type: 'convert', h: hid, religion: cmd.religion });
        return OK();
      }
    }
    return E('Unknown command ' + cmd.type);
  };

  // A marriage offer that events have overtaken (a daughter offered as a bride has since taken the throne, a partner
  // has died or married) lapses at once, with a line in the chronicle, rather than waiting with words that are no
  // longer true. Checked after every command, since successions and deaths happen inside them.
  function lapseReason(S, p) {
    const b = S.chars[p.bride], g = S.chars[p.groom];
    if (!b || !b.alive) return (b ? b.name : 'the bride') + ' has died';
    if (!g || !g.alive) return (g ? g.name : 'the groom') + ' has died';
    if (b.spouse || g.spouse) return (b.spouse ? b : g).name + ' is already married';
    if (p.home !== 'bride' && b.role === 'caesar') return b.name + ' now rules House ' + H(S, b.house).name + ' and cannot leave it';
    if (p.home !== 'bride' && g.role !== 'caesar' && g.role !== 'heir') return g.name + ' can no longer marry';
    if (p.home === 'bride' && g.role === 'caesar') return g.name + ' now rules House ' + H(S, g.house).name + ' and cannot leave it';
    return null;
  }
  function lapseOffers(S) {
    if (!S.proposals || !S.proposals.length) return;
    S.proposals = S.proposals.filter(p => {
      if (p.kind !== 'marriage') return true;
      if (validProposal(S, p.from, p).ok) return true;
      const a = H(S, p.from), b = H(S, p.to), why = lapseReason(S, p);
      if (a && b) log(S, p.to, 'scroll', 'The marriage offer from House ' + a.name + ' to House ' + b.name + ' lapses' + (why ? ': ' + why : '') + '.', { diplo: true });
      return false;
    });
  }
  R.lapseOffers = lapseOffers;
  const exec0 = R.exec;
  R.exec = function (S, cmd) { const r = exec0(S, cmd); lapseOffers(S); return r; };

  R.pendingFor = (S, hid) => S.proposals.filter(p => p.to === hid);
})(typeof window !== 'undefined' ? window : globalThis);
