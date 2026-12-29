/* Imperium: The Civil Wars — rules engine.
   All game state lives in one plain JSON object; every change goes through exec(S, cmd).
   Randomness uses the seeded generator in S.rng, so a game replays identically. */
(function (root) {
  'use strict';
  const R = {};
  let MAP = null;
  R.init = function (map) { MAP = map; R.MAP = map; };

  // ------------------------------------------------------------------ constants
  const UNITS = {
    PG: { name: 'Praetorian Guard', short: 'PG', atk: 80, def: 80, mv: 2, cost: 15, kind: 'land' },
    CA: { name: 'Cataphracts', short: 'CA', atk: 65, def: 65, mv: 2, cost: 12, kind: 'land' },
    E: { name: 'Equites', short: 'E', atk: 50, def: 40, mv: 2, cost: 7, kind: 'land' },
    CO: { name: 'Comitatenses', short: 'CO', atk: 50, def: 50, mv: 1, cost: 6, kind: 'land' },
    L: { name: 'Limitanei', short: 'L', atk: 20, def: 40, mv: 1, cost: 3, kind: 'land' },
    WE: { name: 'War Elephants', short: 'WE', atk: 70, def: 20, mv: 1, cost: 8, kind: 'land' },
    A: { name: 'Archers', short: 'A', atk: 20, def: 70, mv: 1, cost: 8, kind: 'land' },
    B: { name: 'Ballistas', short: 'B', atk: 50, def: 30, mv: 1, cost: 4, kind: 'land' },
    T: { name: 'Triremes', short: 'T', atk: 45, def: 45, mv: 3, cost: 4, kind: 'ship', cap: 2 },
    Q: { name: 'Quinqueremes', short: 'Q', atk: 55, def: 55, mv: 2, cost: 8, kind: 'ship', cap: 3 },
    SIC: { name: 'Sicarius', short: 'S', atk: 0, def: 0, mv: 1, cost: 3, kind: 'spy' },
    // non-player forces
    REB: { name: 'Rebel', short: 'R', atk: 50, def: 50, mv: 0, kind: 'land' },
    LEVY: { name: 'Rebel Levy Spears', short: 'L', atk: 20, def: 40, mv: 0, kind: 'land' },
    RARCH: { name: 'Rebel Archers', short: 'A', atk: 20, def: 70, mv: 0, kind: 'land' },
    BARB: { name: 'Barbarian', short: 'B', atk: 50, def: 50, mv: 0, kind: 'land' },
    HUN: { name: 'Hun', short: 'H', atk: 50, def: 50, mv: 1, kind: 'land' },
    KING: { name: 'Steppe King', short: 'K', atk: 80, def: 80, mv: 1, kind: 'land' },
    WAR: { name: 'Warband', short: 'W', atk: 50, def: 50, mv: 1, kind: 'land' }
  };
  const BUYABLE = ['PG', 'CA', 'E', 'CO', 'L', 'WE', 'A', 'B', 'T', 'Q'];
  const SIC_LV = [null,
    { ok: 25, safe: 50, mv: 1, cost: 3 }, { ok: 40, safe: 65, mv: 1, cost: 6 }, { ok: 50, safe: 75, mv: 2, cost: 9 },
    { ok: 60, safe: 80, mv: 2, cost: 12 }, { ok: 75, safe: 90, mv: 3, cost: 16 }];
  const HOUSES = [
    { id: 'aurelian', name: 'Aurelian', nomen: 'Aurelius', fem: 'Aurelia', cap: 'thracia', color: '#c0392b', bonus: 'Restitutor Orbis', bonusText: '+10 attack for all units against rebels, barbarians, Huns, Franks, Goths and Persians.' },
    { id: 'constantine', name: 'Constantine', nomen: 'Constantius', fem: 'Constantia', cap: 'belgica', color: '#2f5fc4', bonus: 'Deus Vult', bonusText: 'Christianity bonus doubled: +20% denarii and +6 approval per turn.' },
    { id: 'julian', name: 'Julian', nomen: 'Julius', fem: 'Julia', cap: 'syria', color: '#1e8f52', bonus: 'Apostasy', bonusText: 'While not Christian, +10 defense for all units against Christians.' },
    { id: 'severus', name: 'Severus', nomen: 'Severus', fem: 'Severa', cap: 'leptis', color: '#e07b22', bonus: 'Breadbasket', bonusText: 'Newly founded cities start at 4 denarii instead of 3.' },
    { id: 'theodosius', name: 'Theodosius', nomen: 'Theodosius', fem: 'Theodosia', cap: 'carthagonova', color: '#7d3fb0', bonus: 'Cunctos Populos', bonusText: 'While Christian, +10 attack against non-Christians.' },
    { id: 'maximus', name: 'Maximus', nomen: 'Maximus', fem: 'Maxima', cap: 'britannia', color: '#0f8c9c', bonus: 'Dominari Fluctus', bonusText: 'All ships +10 attack. Ships you destroy have a 50% chance to join your fleet. Free trireme at the start.' },
    { id: 'flavius', name: 'Flavius', nomen: 'Flavius', fem: 'Flavia', cap: 'alexandria', color: '#c9a227', bonus: 'Triumpho Titi', bonusText: '+30 attack for all units against rebels.' },
    { id: 'claudius', name: 'Claudius', nomen: 'Claudius', fem: 'Claudia', cap: 'roma', color: '#b0186a', bonus: 'Principate', bonusText: 'Starts at 70 approval with a free Praetorian Guard. Roma begins at size 15.' }
  ];
  const FACTIONS = {
    rebels: { name: 'Rebels', color: '#6e6a63' },
    barbarians: { name: 'Barbarians', color: '#4f5b36' },
    huns: { name: 'Huns', color: '#2b2321', entry: 'noricum' },
    franks: { name: 'Franks', color: '#5c7c91', entry: 'belgica' },
    goths: { name: 'Goths', color: '#7b5534', entry: 'thracia' },
    picts: { name: 'Picts', color: '#2d5f9e', entry: 'britannia' },
    persians: { name: 'Persians', color: '#8d6e1c', entry: 'syria' }
  };
  const FOREIGN = ['huns', 'franks', 'goths', 'picts', 'persians'];
  const TYPES = ['insane', 'stupid', 'lazy', 'competent', 'revered', 'legendary'];
  const TYPE_INFO = {
    legendary: { name: 'Legendary', pct: 30, maint: 3, appr: 10 },
    revered: { name: 'Revered', pct: 20, maint: 1, appr: 5 },
    competent: { name: 'Competent', pct: 0, maint: 0, appr: 0 },
    lazy: { name: 'Lazy', pct: -10, maint: 0, appr: -5 },
    stupid: { name: 'Stupid', pct: -20, maint: 0, appr: -10 },
    insane: { name: 'Insane', pct: -30, maint: 0, appr: -20 }
  };
  // Parents' skill → forbidden child types (keys are sorted pairs of type names)
  const PARENT_RULES = {};
  (function () {
    const t = [
      ['legendary', 'insane', 'legendary revered stupid insane'], ['legendary', 'stupid', 'legendary stupid insane'],
      ['legendary', 'lazy', 'stupid insane'], ['legendary', 'competent', 'stupid insane'], ['legendary', 'revered', 'lazy stupid insane'],
      ['legendary', 'legendary', 'competent lazy stupid insane'], ['revered', 'insane', 'insane revered legendary'],
      ['revered', 'stupid', 'insane legendary'], ['revered', 'lazy', 'insane'], ['revered', 'competent', 'insane'],
      ['revered', 'revered', 'stupid insane'], ['competent', 'insane', 'legendary revered'], ['competent', 'stupid', 'legendary'],
      ['competent', 'lazy', ''], ['competent', 'competent', ''], ['lazy', 'insane', 'legendary revered'], ['lazy', 'stupid', 'legendary'],
      ['lazy', 'lazy', ''], ['stupid', 'stupid', 'revered legendary'], ['stupid', 'insane', 'competent revered legendary'],
      ['insane', 'insane', 'lazy competent revered legendary']];
    t.forEach(([a, b, f]) => { PARENT_RULES[[a, b].sort().join('|')] = f ? f.split(' ') : []; });
  })();
  R.childForbid = (a, b) => (a && b && PARENT_RULES[[a, b].sort().join('|')]) || []; // child types a couple can never have
  const TAXES = {
    crippling: { name: 'Crippling', d: 6, appr: -15 }, high: { name: 'High', d: 3, appr: -7 }, normal: { name: 'Normal', d: 0, appr: 0 },
    low: { name: 'Low', d: -3, appr: 7 }, token: { name: 'Token', d: -6, appr: 15 }
  };
  const TAX_ORDER = ['token', 'low', 'normal', 'high', 'crippling'];
  const VASSAL_TAX = { high: 3, normal: 2, low: 1, stimulus: 0 };
  const STANDINGS = [
    { min: 91, name: 'Father to his Subjects', free: 10 }, { min: 81, name: 'Brother in Arms', free: 7 },
    { min: 71, name: 'Respected and Feared', free: 5 }, { min: 61, name: 'Feared', free: 3 }, { min: 51, name: 'Well-Liked', free: 1 },
    { min: 50, name: 'Indifferent', free: 0 }, { min: 41, name: 'Disliked', free: 0, revolt: 20, rebels: [2, 1] },
    { min: 31, name: 'Disrespected', free: 0, revolt: 30, rebels: [2, 1] }, { min: 21, name: 'Figure of Fun', free: 0, revolt: 40, rebels: [2, 1] },
    { min: 11, name: 'Despised', free: 0, revolt: 50, rebels: [2, 2] }, { min: 1, name: 'Held in Contempt', free: 0, revolt: 70, rebels: [3, 3] },
    { min: -Infinity, name: 'Universally Hated', free: 0, revolt: 100, rebels: [5, 5] }];
  const RELIGIONS = {
    christianity: { name: 'Christianity', text: '+10% denarii, +3 approval each turn.' },
    imperial: { name: 'Imperial Cult', text: 'Free Limitanei when you found a city; free Praetorian Guard when a city reaches maximum output; +1 denarius per unit or character you kill; all units cost 1 less.' },
    zoroastrianism: { name: 'Zoroastrianism', text: 'Persians never attack your holdings or units.' },
    baal: { name: 'Cult of Baal-Hammon', text: 'Sacrifice a child for a free War Elephant (-5 approval each time).' }
  };
  const EXEMPT = ['hibernia', 'caledonia', 'frisii', 'gepidi', 'bohemia', 'dacia', 'crimea', 'noricum'];
  const NAMES_M = ['Marcus', 'Lucius', 'Gaius', 'Titus', 'Quintus', 'Gnaeus', 'Publius', 'Decimus', 'Sextus', 'Aulus', 'Servius', 'Tiberius', 'Manius', 'Appius', 'Spurius', 'Valens', 'Gratian', 'Magnus', 'Septimus', 'Octavian', 'Florian', 'Valerian', 'Probus', 'Tacitus', 'Carus', 'Numerian', 'Gallus', 'Crispus', 'Jovian', 'Honorius'];
  const FEM_ORD = ['', 'Maior', 'Minor', 'Tertia', 'Quarta', 'Quinta', 'Secunda', 'Prima', 'Aemilia', 'Helena', 'Fausta', 'Galla', 'Placidia', 'Domitia', 'Livia', 'Marcia', 'Valeria', 'Pulcheria', 'Eudoxia', 'Justina'];
  const COMMONER_M = ['Brutus', 'Varro', 'Felix', 'Rufus', 'Albinus', 'Celer', 'Priscus', 'Verus'];
  const COMMONER_F = ['Tullia', 'Fabia', 'Junia', 'Cornelia', 'Antonia', 'Lucilla', 'Sabina', 'Vipsania', 'Octavia', 'Paulina'];

  Object.assign(R, { UNITS, BUYABLE, SIC_LV, HOUSES, FACTIONS, FOREIGN, TYPES, TYPE_INFO, TAXES, TAX_ORDER, VASSAL_TAX, STANDINGS, RELIGIONS, EXEMPT, PARENT_RULES });
  R.houseInfo = id => HOUSES.find(h => h.id === id);
  R.isFaction = id => !!FACTIONS[id];

  // ------------------------------------------------------------------ RNG
  function rnd(S) { // mulberry32
    let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const d100 = S => 1 + Math.floor(rnd(S) * 100);
  R.rnd = rnd; R.d100 = d100;

  // ------------------------------------------------------------------ logging & effects
  function log(S, house, icon, text, extra) {
    const e = Object.assign({ r: S.round, h: house || null, i: icon, t: text, n: S.logSeq = (S.logSeq || 0) + 1 }, extra || {});
    S.log.push(e);
    if (S.log.length > 1500) S.log.splice(0, S.log.length - 1500);
    return e;
  }
  function fx(S, e) { (S.fx || (S.fx = [])).push(e); }
  function card(S, house, c) { // dramatic event shown to players
    c.n = (S.cardSeq = (S.cardSeq || 0) + 1); c.r = S.round; c.h = house || null;
    S.cards.push(c); if (S.cards.length > 200) S.cards.splice(0, S.cards.length - 200);
  }
  R.log = log;

  // ------------------------------------------------------------------ helpers
  const H = (S, id) => S.houses[id];
  const reg = id => MAP.byId[id];
  R.reg = reg;
  const rs = (S, id) => S.regions[id];
  function unitsAt(S, rid, pred) { const out = []; for (const k in S.units) { const u = S.units[k]; if (u.loc === rid && (!pred || pred(u))) out.push(u); } return out; }
  function unitsOf(S, owner, pred) { const out = []; for (const k in S.units) { const u = S.units[k]; if (u.owner === owner && (!pred || pred(u))) out.push(u); } return out; }
  R.unitsAt = unitsAt; R.unitsOf = unitsOf;
  const isShip = u => UNITS[u.type].kind === 'ship';
  const isSpy = u => u.type === 'SIC';
  const isLand = u => UNITS[u.type].kind === 'land';
  R.isShip = isShip; R.isSpy = isSpy; R.isLand = isLand;
  const onLand = u => !u.ship && reg(u.loc).type === 'land';
  R.onLand = onLand;
  function newUnit(S, type, owner, loc, extra) {
    const id = 'u' + (S.nextId++);
    const u = Object.assign({ id, type, owner, loc, mv: 0 }, extra || {});
    if (type === 'SIC' && !u.lvl) u.lvl = 1;
    S.units[id] = u; return u;
  }
  function killUnit(S, u) {
    if (isShip(u)) for (const c of cargoOf(S, u)) delete S.units[c.id];
    delete S.units[u.id];
  }
  function cargoOf(S, ship) { const out = []; for (const k in S.units) if (S.units[k].ship === ship.id) out.push(S.units[k]); return out; }
  R.cargoOf = cargoOf;
  function charsOf(S, hid, pred) { const out = []; for (const k in S.chars) { const c = S.chars[k]; if (c.house === hid && c.alive && (!pred || pred(c))) out.push(c); } return out; }
  R.charsOf = charsOf;
  const rank = t => TYPES.indexOf(t);
  R.rank = rank;
  function charName(c) { return c.name; }

  function standing(appr) { return STANDINGS.find(s => appr >= s.min); }
  R.standing = standing;
  function addAppr(S, hid, v, why) {
    const h = H(S, hid); if (!h || h.skipped || !v) return;
    h.approval = Math.max(-50, Math.min(100, h.approval + v));
    if (why) fx(S, { type: 'appr', h: hid, v, why });
  }
  R.addAppr = addAppr;

  // fealty / alliances -------------------------------------------------
  function topLiege(S, hid) { const h = H(S, hid); if (!h || !h.liege) return hid; return h.liege; }
  R.topLiege = topLiege;
  function marriedAllies(S, a, b) {
    for (const k in S.chars) {
      const c = S.chars[k]; if (!c.alive || !c.spouse) continue;
      const sp = S.chars[c.spouse]; if (!sp || !sp.alive) continue;
      if ((c.house === a && sp.house === b) || (c.house === b && sp.house === a)) return true;
      if ((c.house === a && c.origin === b) || (c.house === b && c.origin === a)) { if (c.role === 'spouse') return true; }
    }
    return false;
  }
  R.marriedAllies = marriedAllies;
  function bound(S, a, b) { // binding non-aggression: direct fealty or marriage
    if (a === b) return true;
    const ha = H(S, a), hb = H(S, b); if (!ha || !hb) return false;
    if (ha.liege === b || hb.liege === a) return true;
    return marriedAllies(S, a, b);
  }
  R.bound = bound;
  const tkey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  function truce(S, a, b) { return !!S.truces[tkey(a, b)]; }
  R.truce = truce;
  function friendly(S, a, b) { return a === b || bound(S, a, b) || truce(S, a, b); }
  R.friendly = friendly;
  // Can units of `att` fight units of `own`?
  function hostile(S, att, own) {
    if (att === own) return false;
    const fa = R.isFaction(att), fo = R.isFaction(own);
    if (fa && fo) return false;
    if (fa) { // foreign force vs house
      const h = H(S, own); if (!h) return true;
      if (h.liege === att) return false;
      if (att === 'persians' && h.religion === 'zoroastrianism') return false;
      if ((att === 'rebels' || att === 'barbarians')) return true;
      return true;
    }
    if (fo) { const h = H(S, att); return !(h && h.liege === own); }
    const ha = H(S, att), ho = H(S, own);
    if (ho && ho.skipped) return true;
    if (ha && ha.skipped) return true;
    return !friendly(S, att, own);
  }
  R.hostile = hostile;
  // Can `att` initiate an attack on `own` at all (binding alliances forbid it)?
  function mayAttack(S, att, own) {
    if (att === own) return false;
    if (R.isFaction(own)) { const h = H(S, att); return !(h && h.liege === own); }
    const ho = H(S, own); if (ho && ho.skipped) return true;
    return !bound(S, att, own);
  }
  R.mayAttack = mayAttack;

  // bonuses a house may use (own + emperor's)
  function bonusHouses(S, hid) { const h = H(S, hid); if (!h) return []; const out = [hid]; if (h.liege && H(S, h.liege)) out.push(h.liege); return out; }
  R.hasBonus = (S, hid, bid) => bonusHouses(S, hid).includes(bid);
  const hasBonus = R.hasBonus;
  function religionOf(S, owner) { const h = H(S, owner); return h ? h.religion : null; }

  // ------------------------------------------------------------------ setup
  R.newGame = function (cfg) {
    // cfg.players: { houseId: { ctrl:'human'|'easy'|'normal'|'hard', religion, name? } } — missing = skipped
    const S = {
      v: 1, seed: cfg.seed >>> 0, rng: cfg.seed | 0, round: 1, turn: 0, order: [], phase: 'play', winner: null,
      houses: {}, regions: {}, units: {}, chars: {}, nextId: 1, log: [], cards: [], fx: [], truces: {}, proposals: [],
      watch: { commander: null, cmdTurns: 0 }, horde: [], raided: {}, battle: null, online: !!cfg.online, cfg: { names: cfg.names || {} }
    };
    for (const hi of HOUSES) {
      const p = cfg.players[hi.id];
      const h = {
        id: hi.id, name: hi.name, color: hi.color, capital: hi.cap, ctrl: p ? p.ctrl : null, skipped: !p, alive: true,
        denarii: 0, approval: 50, religion: p ? (p.religion || 'christianity') : null, tax: 'normal', forcedToken: false,
        liege: null, swornRound: -1, vassalTax: 'normal', stimulus: 0, caesar: null, playerName: p && p.name ? String(p.name).slice(0, 24) : null,
        stats: { kills: 0, losses: 0, sacks: 0 }, nameIdx: 0, femIdx: 0, sacrificed: 0
      };
      S.houses[hi.id] = h;
      if (p) S.order.push(hi.id);
    }
    for (const r of MAP.regions) {
      if (r.type !== 'land') { S.regions[r.id] = { owner: null, city: null }; continue; }
      S.regions[r.id] = { owner: null, city: null, cleared: false };
    }
    // capitals
    for (const hi of HOUSES) {
      const h = S.houses[hi.id], st = rs(S, hi.cap);
      st.owner = hi.id;
      st.city = { size: 10, max: 15, capitalOf: hi.id };
      if (h.skipped) {
        st.city = { size: 10, max: 15, capitalOf: hi.id };
        newUnit(S, 'CA', hi.id, hi.cap, { garrison: true });
        for (let i = 0; i < 3; i++) newUnit(S, 'L', hi.id, hi.cap, { garrison: true });
      }
    }
    // rebels & barbarians
    for (const r of MAP.regions) {
      if (r.type !== 'land' || r.id === 'noricum') continue;
      const st = rs(S, r.id); if (st.owner) continue;
      spawnNative(S, r.id);
    }
    // houses
    for (const id of S.order) {
      const h = S.houses[id];
      const c = makeChar(S, id, 'm', 'competent', { role: 'caesar', origin: id, reign: 0 });
      h.caesar = c.id;
      if (id === 'claudius') { h.approval = 70; rs(S, 'roma').city.size = 15; newUnit(S, 'PG', id, 'roma'); }
      if (id === 'maximus') newUnit(S, 'T', id, preferSea('britannia'));
      h.denarii = rs(S, h.capital).city.size;
    }
    // shuffle nothing: turn order follows the manual's list
    log(S, null, 'laurel', 'The civil wars begin. ' + S.order.map(id => 'House ' + S.houses[id].name).join(', ') + ' contend for the purple.', { big: true });
    // every Caesar starts married to a Competent wife, and their children are rolled before the first turn,
    // so each house has heirs to marry from the start (all-human games included)
    for (const id of S.order) {
      const h = S.houses[id]; if (h.skipped) continue;
      const c = S.chars[h.caesar];
      const w = makeChar(S, id, 'f', 'competent', { role: 'spouse', origin: id, spouse: c.id });
      c.spouse = w.id;
      R.rollChildren(S, c);
    }
    S.fx = [];
    const skipped = HOUSES.filter(h => S.houses[h.id].skipped);
    if (skipped.length) log(S, null, 'shield', 'Absent houses (' + skipped.map(h => h.name).join(', ') + ') hold their capitals with garrisons and send Limitanei to the Imperial Watch.');
    beginTurn(S);
    return S;
  };
  function preferSea(rid) { const r = reg(rid); return r.seaAdj.slice().sort((a, b) => reg(b).area - reg(a).area)[0]; }
  function spawnNative(S, rid) {
    const r = reg(rid), st = rs(S, rid);
    if (r.kind === 'fringe') { for (let i = 0; i < 5; i++) newUnit(S, 'BARB', 'barbarians', rid); }
    else newUnit(S, 'REB', 'rebels', rid);
    st.cleared = false;
  }

  function makeChar(S, hid, gender, type, extra) {
    const h = H(S, hid);
    const hi = R.houseInfo(hid);
    let name;
    if (extra && extra.commoner) name = gender === 'm' ? COMMONER_M[Math.floor(rnd(S) * COMMONER_M.length)] : COMMONER_F[Math.floor(rnd(S) * COMMONER_F.length)];
    else if (gender === 'm') { name = NAMES_M[h.nameIdx % NAMES_M.length] + ' ' + hi.nomen; if (h.nameIdx >= NAMES_M.length) name += ' II'; h.nameIdx++; }
    else { name = hi.fem + (FEM_ORD[h.femIdx % FEM_ORD.length] ? ' ' + FEM_ORD[h.femIdx % FEM_ORD.length] : ''); h.femIdx++; }
    const c = Object.assign({ id: 'c' + (S.nextId++), name, gender, type, house: hid, origin: hid, role: 'heir', alive: true, spouse: null, parent: null, birth: S.round, order: 0, reign: 0, hadChildren: false }, extra || {});
    if (c.commoner) delete c.commoner;
    S.chars[c.id] = c; return c;
  }
  function rollType(S, p1, p2) {
    const forb = p1 && p2 ? (PARENT_RULES[[p1, p2].sort().join('|')] || []) : [];
    for (let tries = 0; tries < 200; tries++) {
      const d = d100(S);
      const t = d > 89 ? 'legendary' : d > 79 ? 'revered' : d > 69 ? 'competent' : d > 39 ? 'lazy' : d > 19 ? 'stupid' : 'insane';
      if (!forb.includes(t)) return { t, d };
    }
    return { t: 'competent', d: 0 };
  }
  R.rollTypeName = d => d > 89 ? 'legendary' : d > 79 ? 'revered' : d > 69 ? 'competent' : d > 39 ? 'lazy' : d > 19 ? 'stupid' : 'insane';

  R._i = { rnd, d100, log, fx, card, H, reg, rs, unitsAt, unitsOf, newUnit, killUnit, cargoOf, charsOf, makeChar, rollType, spawnNative,
    addAppr, standing, hostile, mayAttack, friendly, bound, truce, tkey, hasBonus, religionOf, topLiege, isShip, isSpy, isLand, onLand, preferSea, rank };
  root.IMP_RULES = R;
  // further sections appended in rules_turn.js / rules_war.js / rules_cmd.js
  function beginTurn(S) { return R.beginTurn(S); }
})(typeof window !== 'undefined' ? window : globalThis);
