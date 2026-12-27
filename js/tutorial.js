/* Imperium — guided tutorial. Plays the opening rounds of a real match as House Aurelian:
   a coach card explains each part of the game and a gold ring marks what to click. Action steps
   advance by themselves once the player has done what was asked; the player can skip a step or
   end the tutorial at any time and simply keep playing the match. */
(function (root) {
  'use strict';
  const T = {};
  root.IMP_TUT = T;
  const R = root.IMP_RULES, BD = root.IMP_BOARD, U = root.IMP_UI, AI = root.IMP_AI, IC = root.IMP_ICONS;
  const P = 'aurelian';
  let GM = null, steps = [], idx = -1, ctx = {}, on = false, timer = 0, raf = 0, minimized = false, shownKey = '', spot = null;
  let coach = null, ring = null, scrolledFor = -1, framedFor = -1;

  // ------------------------------------------------------------------ helpers
  const S = () => GM && GM.S;
  const me = () => S().houses[P];
  const caesar = () => S().chars[me().caesar];
  const married = () => { const c = caesar(); return !!(c && c.spouse); };
  const myTurn = () => !!S() && S().phase === 'play' && R.active(S()) === P && GM.canAct();
  // another house is moving (unlike !myTurn(), not fooled by a brief animation lock during the player's own turn)
  const othersTurn = () => !!S() && S().phase === 'play' && R.active(S()) !== P;
  const modal = () => U.modalKind();
  const sel = () => U.selected();
  const q = s => document.querySelector(s);
  const nm = rid => R.reg(rid).name;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = n => IC.icon(n);
  const visible = el => !!el && el.getClientRects().length > 0;
  const den = () => me().denarii;
  const readyUnits = rid => Object.values(S().units).filter(u => u.owner === P && u.loc === rid && u.mv > 0 && !u.watch && !u.garrison && u.type !== 'SIC' && !R.isShip(u) && !u.ship);
  const armyLoc = () => { const by = {}; for (const u of Object.values(S().units)) if (u.owner === P && u.mv > 0 && !u.watch && !u.garrison && u.type !== 'SIC' && !R.isShip(u) && !u.ship && R.reg(u.loc).type === 'land') by[u.loc] = (by[u.loc] || 0) + 1; return Object.keys(by).sort((a, b) => by[b] - by[a])[0] || null; };
  const myBattle = () => { const s = S(); if (s.battle && s.battle.att === P) return s.battle; const b = s.lastBattle; return b && b.att === P && b.round0 === s.round ? b : null; };
  const won = () => { const b = ctx.battle && (S().battles || []).concat(S().lastBattle || []).find(x => x && x.id === ctx.battle); return !!(b && b.result === 'att'); };
  const brideHouse = () => S().order.filter(k => k !== P && S().houses[k].alive && !S().houses[k].skipped && R.charsOf(S(), k, x => R.canGive(x)).length)
    .sort((a, b) => spare(b) - spare(a) || R.charsOf(S(), b, x => R.canGive(x)).length - R.charsOf(S(), a, x => R.canGive(x)).length)[0] || null;
  const spare = k => R.charsOf(S(), k, x => x.role === 'heir').length >= 2; // she is not the house's only heir
  const children = () => { const c = caesar(); return c ? R.charsOf(S(), P, x => x.parent === c.id && x.alive) : []; };
  function bestAttack() {
    const s = S(), cur = sel(); if (!cur || !cur.ids.length) return null;
    const reach = R.reach(s, P, cur.ids); let best = null;
    for (const t in reach) {
      if (reach[t].kind !== 'attack' || R.reg(t).kind === 'fringe') continue;
      const p = AI.simWin(s, P, cur.ids.map(id => s.units[id].type), R.hostileHere(s, P, t, false), t, 200);
      if (!best || p > best.p) best = { rid: t, p };
    }
    return best;
  }
  const claimable = () => { const loc = armyLoc() || 'thracia'; return R.reg(loc).landAdj.find(t => !S().regions[t].owner && R.reg(t).kind !== 'fringe') || null; };

  // ------------------------------------------------------------------ the lesson plan
  // fields: id, r (round), title, text, act (what to do), target (selector | {rid} | fn), next (button label),
  // done(), skip(), enter(), modal (kinds the step lives in), back (step to return to if that modal closes),
  // wait (shown while the CPUs move), any (shown whoever's turn it is)
  function plan() {
    return [
      // ---------------------------------------------------------- round 1
      { id: 'welcome', r: 1, title: 'Ave, Caesar!', next: 'Begin',
        text: 'Welcome to <b>Imperium: The Civil Wars</b>. The Empire has shattered, and noble houses fight for the purple. You lead <b>House Aurelian</b> of Thracia.<br><br>This tutorial plays the opening rounds of a real match with you. I explain each part of the screen, then tell you exactly what to click. A <b>pulsing gold ring</b> marks the spot, and once you have done it I move on by myself. Your rivals are three CPU houses on Easy: Claudius in Rome, Julian in Syria and Constantine in Belgica. The other houses sit this match out and simply guard their capitals.' },
      { id: 'goal', r: 1, title: 'How to win', next: 'Next',
        text: 'To win you must <b>unify the Empire</b>: every surviving house must swear fealty to you, and every territory must hold a city belonging to you or your sworn governors. The wild frontier lands, Crimea and Noricum are exempt.<br><br>You lose if your bloodline dies out or you lose all your land. So you will need land, cities, heirs, and friends.' },
      { id: 'map', r: 1, title: 'Thracia, your capital', next: 'Next', target: { rid: 'thracia' }, enter: () => BD.focus('thracia', { dist: 520 }),
        text: 'This is <b>Thracia</b>, shaded in your house\'s red. The crown badge beneath it (<b>10/15</b>) is your capital\'s output: it pays 10 denarii of taxes every turn and can be grown to 15.<br><br>The grey badges on other lands are <b>rebels</b>, one unit each; most of the Empire starts in their hands. Lands with an <b>axe</b> badge are the barbarian frontier, held by five barbarians apiece.' },
      { id: 'camera', r: 1, title: 'Moving the camera', next: 'Next',
        text: '<b>Drag</b> to pan the map, <b>scroll</b> (or pinch) to zoom, and <b>right-drag</b> to turn and tilt it. Hover over any territory to see who holds it and what stands there.<br><br>Try it now, then press Next.' },
      { id: 'denarii', r: 1, title: 'Treasury', next: 'Next', target: '#stDen',
        text: () => 'Your treasury holds <b>' + den() + ' denarii</b>. The line beneath shows what the next tax collection will bring.<br><br>Taxes are collected at the <b>end of your turn</b>, so what you spend now is what you have now. Denarii pay for troops, new cities and growing old ones.' },
      { id: 'approval', r: 1, title: 'Approval', next: 'Next', target: '#stAppr',
        text: () => 'This is how your subjects feel about you: <b>' + me().approval + '</b>, ' + R.standing(me().approval).name + '. Above 50 you earn free upkeep for extra troops.<br><br>Below 50, your provinces may <b>revolt</b> at the start of your turn, and the lower it sinks the likelier that becomes. Rebels then seize your richest city. Victories, children and low taxes raise approval; defeats, high taxes and scandal lower it.' },
      { id: 'taxes', r: 1, title: 'Taxes', next: 'Next', target: '#taxPips',
        text: 'Every turn you set one tax level for all your cities: <b>T</b>oken (−6 a city, +15 approval), <b>L</b>ow (−3, +7), <b>N</b>ormal, <b>H</b>igh (+3, −7) or <b>C</b>rippling (+6, −15). High taxes are the only way to take more than a city\'s output.<br><br>Normal is right for now. When approval sags, lower taxes for a turn or two.' },
      { id: 'faith', r: 1, title: 'Faith and Caesar', next: 'Next', target: () => visible(q('#stRel')) ? '#stRel' : null,
        text: () => 'Your house follows <b>Christianity</b>: +10% denarii and +3 approval every turn. The other faiths grant other gifts (hover over this box to read yours; converting costs 50 denarii).<br><br>Beneath the faith is your ruler, <b>' + esc(caesar().name) + '</b>, a ' + R.TYPE_INFO[caesar().type].name + ' Caesar.' },
      { id: 'chronicle', r: 1, title: 'The Chronicle', next: 'Next', target: () => visible(q('#chron')) ? '#chron' : '#bChron',
        text: 'Everything that happens is written here, in order: every move, every battle, every die roll, and every event the board triggers by itself. Filter it with <b>Major</b>, <b>War</b> or <b>Mine</b>, and click an entry to see where it happened. Battle entries open a full report of every duel.' },
      { id: 'dyn-open', r: 1, title: 'Your family', target: '#bDyn', done: () => modal() === 'dynasty',
        text: 'A house is only as strong as its bloodline: if Caesar dies with no heir, your house falls. The <b>crown</b> button opens your dynasty; its red mark warns that something needs attention.',
        act: 'Click the crown button at the top right.' },
      { id: 'dyn-caesar', r: 1, title: 'Caesar', next: 'Next', modal: 'dynasty', back: 'dyn-open', target: '#modalBody .card',
        text: 'This is your Caesar. His <b>type</b> (Legendary, Revered, Competent, Lazy, Stupid or Insane) changes your income, free upkeep and approval.<br><br><b>Death risk</b> grows with age. He is safe in his first two turns, then dies on a roll of 10%, 20%, 35%, 50% and finally 75% each turn. When he dies, the next heir in the line of succession takes the throne.' },
      { id: 'dyn-wife', r: 1, title: 'No wife, no heirs', next: 'Next', modal: 'dynasty', back: 'dyn-open', target: () => { const b = q('#modalBody [data-a="seek"]'); return b ? b.closest('.card') : null; },
        text: 'Caesar is <b>unmarried</b>, and only married couples have children. You can <b>marry a commoner</b> at once (−20 approval), or <b>seek a bride from another house</b>. A marriage alliance gives both houses +3 approval, and they <b>cannot attack each other</b> while the couple lives.<br><br>Right now no house has a daughter to offer, because every Caesar starts unmarried. So we will wait, and court a bride next round.' },
      { id: 'dyn-close', r: 1, title: 'Close the window', modal: ['dynasty'], target: '#modalX', done: () => !modal(),
        text: 'You can come back to your dynasty at any time.', act: 'Close the window with the × in its top corner.' },
      { id: 'rec-open', r: 1, title: 'Raise an army', target: '.ri[data-k="rec"]', done: () => modal() === 'recruit',
        text: 'Land is taken by armies. You can recruit in your capital, in any city grown to full output, and at Noricum for the Imperial Watch.<br><br>The bar at the bottom lists what you can still do this turn; the green numbers count your options.',
        act: 'Click Recruit in the bottom bar.' },
      { id: 'rec-cards', r: 1, title: 'Choosing troops', next: 'Next', modal: 'recruit', back: 'rec-open', target: '#modalBody .grid2',
        text: 'Each card shows a unit\'s <b>attack</b> and <b>defence</b>: in battle it hits, or blocks, on a d100 roll at or below these numbers. It also shows how far the unit <b>moves</b> and what it costs.<br><br>Your house gift, <i>Restitutor Orbis</i>, adds +10 attack against rebels, barbarians, Huns, Franks, Goths and Persians. You may keep twice as many units as you hold territories for free; beyond that you pay upkeep every turn.' },
      { id: 'rec-e', r: 1, title: 'Recruit cavalry', modal: 'recruit', back: 'rec-open', target: '[data-buy="E"]', enter: () => { ctx.units0 = R.unitsOf(S(), P).length; },
        done: () => R.unitsOf(S(), P).length > ctx.units0,
        text: '<b>Equites</b> are fast cavalry: attack 50, defence 40, and they move two territories a turn. They cost 7 denarii.',
        act: 'Click Recruit on the Equites card.' },
      { id: 'rec-l', r: 1, title: 'Add a spearman', next: 'Skip', modal: 'recruit', back: 'rec-open', target: '[data-buy="L"]',
        done: () => R.unitsOf(S(), P).length > ctx.units0 + 1 || den() < 3,
        text: () => 'You have <b>' + den() + ' denarii</b> left. <b>Limitanei</b> are cheap frontier spearmen (attack 20, defence 40) for 3 denarii. Two units fight better than one, because every soldier fights his own duel.',
        act: 'Click Recruit on the Limitanei card.' },
      { id: 'rec-close', r: 1, title: 'Your new army', modal: ['recruit'], target: '#modalX', done: () => !modal(),
        text: 'Your troops now stand in Thracia; the number on the army badge counts its units.', act: 'Close the window.' },
      { id: 'r1-rules', r: 1, title: 'The first turn', next: 'Next', target: { rid: 'thracia' },
        text: 'Nobody may march or attack on the first turn, and freshly recruited units must wait a turn before they can move.<br><br>Other things you can do on any turn: <b>invest</b> in a city (3 denarii per point of output) and <b>found a city</b> (10 denarii) on land you hold. Your treasury is spent, so your work this turn is done.' },
      { id: 'end1', r: 1, title: 'End the turn', target: '#endTurn', done: () => othersTurn() || S().round > 1,
        text: 'When you end your turn, taxes are collected, upkeep is paid and approval changes take effect. Then the CPU houses take their turns.',
        act: 'Click End turn.' },
      { id: 'cpu1', r: 1, wait: true, title: 'Your rivals move', done: () => S().round >= 2 && myTurn(),
        text: 'The other houses are taking their turns. Watch the map and the chronicle to see what they do.<br><br>At the end of every round <b>the board acts on its own</b>: rebels retake empty unsettled land, and later in the game barbarians and Huns invade. Cards at the top of the screen announce such events. Your turn will come round shortly.' },

      // ---------------------------------------------------------- round 2
      { id: 'envoy2', r: 2, title: 'An envoy arrives', skip: () => !R.pendingFor(S(), P).length, done: () => !R.pendingFor(S(), P).length,
        target: () => modal() === 'diplo' ? '#modalBody .prop' : '#bDip',
        text: 'Another house has sent you a proposal. A marriage offer is a gift: it brings an alliance and heirs.',
        act: 'Answer it with Accept or Decline (click the scroll button at the top if the window is closed).' },
      { id: 'r2', r: 2, title: 'Round 2', next: 'Next', target: '#stDen',
        text: () => 'Your taxes came in: you hold <b>' + den() + ' denarii</b>.<br><br>Your Caesar is in his second turn. From his third, a death roll is made at the start of each of your turns, and the chronicle records it.' },
      { id: 'select', r: 2, title: 'Select your army', target: () => ({ rid: armyLoc() }), skip: () => !armyLoc(),
        enter: () => { const l = armyLoc(); if (l) BD.focus(l, { dist: 460 }); },
        done: () => { const c = sel(); return !!(c && c.ids.length && readyUnits(c.rid).length); },
        text: 'Your army can march now. Click it to select it: its units light up in the panel, and every territory it can reach glows.',
        act: () => 'Click your army in ' + nm(armyLoc() || 'thracia') + '.' },
      { id: 'reach', r: 2, title: 'Where it can go', next: 'Next', skip: () => !(sel() && sel().ids.length),
        enter: () => { const b = bestAttack(); ctx.target = b ? b.rid : null; ctx.odds = b ? Math.round(b.p * 100) : 0; },
        target: () => ctx.target ? { rid: ctx.target } : null,
        text: 'The glowing lands are your options. <b style="color:#3f7d4a">Green</b> means march into your own or friendly land, <b style="color:#b98914">gold</b> means claim empty land, and <b style="color:#b8322a">red</b> means attack. Each attack marker shows your <b>chance of winning</b>, simulated with the real dice.<br><br>The frontier lands hold five barbarians each, far too strong for now. Moesia, Macedonia and Bithynia hold a single rebel each.' },
      { id: 'attack', r: 2, title: 'Attack!', skip: () => !ctx.target, target: () => ({ rid: ctx.target }),
        done: () => { const b = myBattle(); if (b) { ctx.battle = b.id; ctx.region = b.region; } return !!b; },
        text: () => 'Attack <b>' + nm(ctx.target) + '</b>: your odds there are about <b>' + ctx.odds + '%</b>. Every selected unit joins the attack.' + (ctx.odds < 55 ? ' Those odds are thin (two units would do much better), but win or lose, this battle will teach you how combat works.' : '') + (sel() && sel().ids.length ? '' : '<br><br>Your army is no longer selected: click ' + nm(armyLoc() || 'thracia') + ' again first.'),
        act: () => 'Click ' + nm(ctx.target) + ' on the map.' },
      { id: 'battle-how', r: 2, title: 'How battles work', next: 'Next', skip: () => !S().battle, modal: 'battle', target: '#modalBody .bf',
        text: 'Units pair off in <b>duels</b>. The striker hits on a d100 roll at or below its attack, and the target tries to block with a roll at or below its defence. If the striker misses, the target strikes back. A unit that falls still gets one last counter-strike.<br><br>Rounds repeat until one side is destroyed or the attacker retreats.' },
      { id: 'battle-round', r: 2, title: 'Fight a round', skip: () => !S().battle, target: '#bRound', done: () => !S().battle || S().battle.rounds.length > 0,
        text: 'Every duel shows both dice. The bar shows your chance of victory if you fight on.', act: 'Click Fight a round.' },
      { id: 'battle-end', r: 2, title: 'Finish the battle', skip: () => !S().battle, target: () => q('#bAuto') ? '#bAuto' : null, done: () => !S().battle,
        text: 'Fight on round by round, <b>fight to the end</b> at once, or <b>retreat</b> if the odds turn against you (your survivors fall back to where they came from).',
        act: 'Click Fight to the end, or keep fighting round by round.' },
      { id: 'battle-done', r: 2, title: () => !q('#bDone') ? 'The dice are rolling' : won() ? 'Victory!' : 'Defeat', skip: () => modal() !== 'battle', target: '#bDone', done: () => modal() !== 'battle',
        text: () => !q('#bDone') ? 'Watch the last duels play out in the battle window.' : won() ? 'Your troops carried the day. Every enemy you kill earns approval (+3 for each rebel); every unit you lose costs some (−2, or −4 against rebels).' : 'The defenders held this time, and lost units cost approval. Defeats are part of war: next turn, bring more troops or choose a weaker target.',
        act: () => q('#bDone') ? 'Click Continue.' : '' },
      { id: 'claimed', r: 2, title: () => nm(ctx.region) + ' is yours', next: 'Next', skip: () => !won(), target: () => ({ rid: ctx.region }),
        text: () => 'Winning moved your army in and <b>claimed</b> ' + nm(ctx.region) + ': it now flies your colours.<br><br>But land without a city is fragile. If you leave it <b>empty at the end of a round</b>, rebels return and take it back. Keep troops there, or better still, build a city.' },
      { id: 'found-sel', r: 2, title: 'Open the territory', skip: () => !won() || den() < R.buildCost || !!S().regions[ctx.region].city || S().regions[ctx.region].owner !== P,
        target: () => ({ rid: ctx.region }), done: () => !!(sel() && sel().rid === ctx.region),
        text: 'The panel on the left shows a territory\'s city, the troops standing there, and what you can do with it.', act: () => 'Click ' + nm(ctx.region) + ' to open its panel.' },
      { id: 'found', r: 2, title: 'Found a city', skip: () => !won() || den() < R.buildCost || !!S().regions[ctx.region].city || S().regions[ctx.region].owner !== P,
        target: '#panel [data-a="found"]', done: () => !!S().regions[ctx.region].city, check: () => (sel() && sel().rid === ctx.region) ? null : 'found-sel',
        text: () => 'A city costs ' + R.buildCost + ' denarii. It starts at an output of 3 (3 denarii a turn) and can be grown to 10 by investing. A city keeps the land yours even with no army on guard, and you need one in every territory to win.',
        act: 'Click Found a city.' },
      { id: 'marry-open', r: 2, title: 'Seek a marriage alliance', skip: () => married() || !brideHouse(), enter: () => { ctx.bride = brideHouse(); ctx.log0 = S().log.length; }, target: '#bDip', done: () => modal() === 'diplo',
        text: 'Last round the other houses married, and now they have daughters. A <b>marriage alliance</b> gives your Caesar a wife and heirs, gives both houses +3 approval, and bars them from attacking each other while the couple lives.',
        act: 'Click the scroll button at the top right to open Diplomacy.' },
      { id: 'marry-house', r: 2, title: 'Choose a house', skip: () => married() || !ctx.bride, modal: 'diplo', back: 'marry-open',
        target: () => '[data-k="marriage"][data-to="' + ctx.bride + '"]', done: () => !!q('#modalBody .form select[name="pair"]'),
        text: () => 'Each card is a rival house: its lands, cities, army, treasury, approval and Caesar. <b>House ' + esc(S().houses[ctx.bride].name) + '</b> has an unmarried daughter.',
        act: () => 'Click Marriage on House ' + S().houses[ctx.bride].name + '\'s card.' },
      { id: 'marry-send', r: 2, title: 'Propose the match', skip: () => married() || !ctx.bride, modal: 'diplo', back: 'marry-open', target: '#modalBody [data-send]',
        done: () => { if (married()) return true; const d = S().log.slice(ctx.log0 || 0).some(e => /declines/.test(e.t) && /Aurelian/.test(e.t)); if (d) ctx.refused = true; return d; },
        text: 'Choose the couple from the list (your Caesar should be the groom) and send the envoy. CPU houses answer at once; human players answer on their own turn.',
        act: 'Click Propose.' },
      { id: 'marry-result', r: 2, title: () => married() ? 'A wedding!' : 'Refused', next: 'Next', skip: () => !ctx.bride || (!married() && !ctx.refused),
        text: () => married() ? 'House ' + esc(S().houses[ctx.bride].name) + ' agreed. Your Caesar is married, his children were born at once (see the chronicle), and the alliance lasts as long as the couple lives.' : 'House ' + esc(S().houses[ctx.bride].name) + ' refused. Even a house that can spare a daughter may say no; the chronicle shows any reason it gives. You could court another house, but let us take the sure road.' },
      { id: 'commoner-open', r: 2, title: 'Marry a commoner', skip: () => married(), target: () => modal() && modal() !== 'dynasty' ? '#modalX' : '#bDyn', done: () => modal() === 'dynasty',
        text: 'Without a wife there will be no heirs, and from next turn your Caesar may die. A commoner bride costs 20 approval, but children are born at once.',
        act: () => modal() && modal() !== 'dynasty' ? 'Close this window, then click the crown button to open your dynasty.' : 'Click the crown button to open your dynasty.' },
      { id: 'commoner', r: 2, title: 'Marry a commoner', skip: () => married(), modal: ['dynasty', 'confirm'], back: 'commoner-open',
        target: () => modal() === 'confirm' ? '#cbYes' : '#modalBody [data-a="commoner"][data-c="' + caesar().id + '"]', done: () => married(),
        text: 'The people will grumble, but the line will be safe.', act: 'Click Marry a commoner, then confirm.' },
      { id: 'heirs', r: 2, title: 'Heirs', next: 'Next', skip: () => !married(),
        text: () => { const k = children(); return 'Your Caesar has <b>' + k.length + ' ' + (k.length === 1 ? 'child' : 'children') + '</b>' + (k.length ? ': ' + k.map(x => esc(x.name) + ' (' + R.TYPE_INFO[x.type].name + ')').join(', ') : '') + '. Each child\'s type was rolled, limited by the types of both parents.<br><br>The eldest son inherits first, then younger sons, then daughters. Daughters can be married into other houses to bind them to you, and sons can be sent to command the Imperial Watch.'; } },
      { id: 'close2', r: 2, title: 'Close the window', skip: () => !modal(), target: '#modalX', done: () => !modal(), text: 'Back to the map.', act: 'Close the window.' },
      { id: 'end2', r: 2, title: 'End round 2', target: '#endTurn', done: () => othersTurn() || S().round > 2,
        text: 'Well done. End your turn to collect taxes' + ' and let your rivals move.', act: 'Click End turn.' },
      { id: 'cpu2', r: 2, wait: true, title: 'The rivals answer', done: () => S().round >= 3 && myTurn(),
        text: 'Watch the chronicle while the other houses move. From the end of round 3, raiders appear: a Hun horde gathers beyond the Danube every round, and Franks, Goths, Picts or Persians may break into the Empire.' },

      // ---------------------------------------------------------- round 3
      { id: 'envoy3', r: 3, title: 'An envoy arrives', skip: () => !R.pendingFor(S(), P).length, done: () => !R.pendingFor(S(), P).length,
        target: () => modal() === 'diplo' ? '#modalBody .prop' : '#bDip',
        text: 'Another proposal has arrived. Read it in the Diplomacy window and decide.', act: 'Answer it with Accept or Decline.' },
      { id: 'r3', r: 3, title: 'Round 3', next: 'Next', target: '#stAppr',
        text: () => 'Taxes are in: <b>' + den() + ' denarii</b>. Keep an eye on your approval (<b>' + me().approval + '</b>): below 50, revolts become possible at the start of your turns.' +
          (me().approval < 50 ? ' Yours has fallen below 50, so a revolt roll was made as this turn began (see the chronicle). Win the people back with victories and children, or set <b>Low</b> taxes for a turn or two.' : '') +
          '<br><br>Your Caesar now faces a death roll each turn, which is why heirs matter.' },
      { id: 'inv-sel', r: 3, title: 'Grow your capital', skip: () => den() < R.investCost || !S().regions.thracia.city || S().regions.thracia.city.size >= S().regions.thracia.city.max || S().regions.thracia.owner !== P,
        target: { rid: 'thracia' }, enter: () => { ctx.size0 = S().regions.thracia.city.size; BD.focusIfFar('thracia'); }, done: () => !!(sel() && sel().rid === 'thracia'),
        text: 'Investing raises a city\'s output for good: 3 denarii buys +1 denarius every turn, so it pays for itself in three turns.', act: 'Click Thracia.' },
      { id: 'invest', r: 3, title: 'Invest', skip: () => ctx.size0 == null || den() < R.investCost, target: '#panel [data-a="inv1"]', check: () => (sel() && sel().rid === 'thracia') ? null : 'inv-sel',
        done: () => S().regions.thracia.city.size > ctx.size0,
        text: 'Thracia can grow to 15. Other cities top out at 10, and once a city is at full output you can recruit there too.', act: 'Click Invest +1.' },
      { id: 'watch-open', r: 3, title: 'The Imperial Watch', target: '#bWatch', done: () => modal() === 'watch',
        text: 'Far to the north-west lies <b>Noricum</b>, the Alpine fort that shields the Empire from the Huns.', act: 'Click the tower button at the top right.' },
      { id: 'watch', r: 3, title: 'Holding the passes', next: 'Next', modal: 'watch', back: 'watch-open',
        text: 'From the end of round 3, a Hun horde gathers every round and strikes Noricum the round after; this window shows the horde, the garrison and the odds.<br><br>Every house shares the Watch. Troops recruited at Noricum join it for good: they cost no upkeep and never leave. Heirs can be sent to command it, bringing Cataphracts. If the Huns break through, they ride for the richest cities they can reach and sack them.' },
      { id: 'watch-close', r: 3, title: 'Close the window', modal: ['watch'], target: '#modalX', done: () => !modal(), text: 'Back to the map.', act: 'Close the window.' },
      { id: 'ribbon', r: 3, title: 'What can I do?', next: 'Next', target: '#ribbon',
        text: 'The bottom bar is your to-do list. Each button counts the options you have left: armies that can still move, lands where you could found a city, cities you can invest in, recruiting, Sicarii ready for a mission, and envoys waiting for an answer. Greyed-out buttons have nothing to do; click one to jump to the next option.' },
      { id: 'expand', r: 3, title: 'Grow your realm', next: 'Next', target: () => { const c = claimable(); return c ? { rid: c } : null; },
        text: 'From here the pattern repeats. March into <b style="color:#b98914">gold</b> lands to claim them and <b style="color:#b8322a">red</b> lands to fight for them. Found cities to secure them, invest to grow them, and keep enough troops to defend them.<br><br>Remember: unsettled land left empty at the end of a round goes back to the rebels.' },
      { id: 'diplo', r: 3, title: 'Friends and vassals', next: 'Next', target: '#bDip',
        text: 'Diplomacy offers truces, loans, gifts, marriages and <b>fealty</b>. One house can swear to another and become its governor. The emperor collects tribute from his governors, who cannot attack him and gain +10% income from trade.<br><br>Victory needs every surviving house sworn to you, by persuasion, payment or force.' },
      { id: 'sicarii', r: 3, title: 'Daggers in the dark', next: 'Next', target: () => visible(q('.ri[data-k="spy"]')) ? '.ri[data-k="spy"]' : null,
        text: '<b>Sicarii</b> are assassins, bought in the Recruit window. Move one next to an enemy to murder family members or units, sabotage a city, steal a ship, or turn an enemy spy. Each success without capture raises his level; a captured Sicarius defects to his captor.' },
      { id: 'menu', r: 3, title: 'Rules, saving and speed', next: 'Next', target: '#bMenu',
        text: 'The menu holds the settings (CPU animation speed, camera, sound), saving and loading, and the full <b>Rules</b> with every table from the manual. The game also saves itself at the start of each of your turns.' },
      { id: 'finale', r: 3, any: true, title: 'The Empire awaits', next: 'Play on',
        text: 'That is the heart of the game, and the tutorial ends here. <b>This match is yours to finish</b>: expand, marry, build, and bend the other houses to your will.<br><br>Good luck, Caesar.' }
    ];
  }

  // ------------------------------------------------------------------ engine
  const val = v => typeof v === 'function' ? v() : v;
  function go(i) {
    for (;;) {
      idx = i; const st = steps[idx];
      if (!st) return T.stop(true);
      let skip = false; try { skip = !!(st.skip && st.skip()); } catch (e) { skip = true; }
      if (!skip) break;
      i++;
    }
    const st = steps[idx];
    try { if (st.enter) st.enter(); } catch (e) { console.warn('tutorial', st.id, e); }
    shownKey = ''; spot = null; scrolledFor = framedFor = -1; render(); place(true);
  }
  const goId = id => { const i = steps.findIndex(s => s.id === id); if (i >= 0) go(i); };
  function tick() {
    if (!on) return;
    const s = S();
    if (!s || !GM.tutorial) return T.stop(false);
    const st = steps[idx]; if (!st) return;
    if (s.phase !== 'play') return T.stop(false);
    if (!st.any) {
      if (!st.wait && othersTurn() && !s.battle) { // the player's turn is over: wait for the CPUs
        const w = steps.findIndex(x => x.wait && x.r === s.round);
        if (w >= 0) { if (w !== idx) return go(w); } else return goId('finale');
      }
      if (st.r < s.round && myTurn()) { // the player moved on faster than the lessons
        const f = steps.findIndex(x => x.r === s.round && !x.wait);
        return go(f >= 0 ? f : steps.findIndex(x => x.id === 'finale'));
      }
    }
    try {
      if (st.done && st.done()) return go(idx + 1);
      if (st.modal && st.back && ![].concat(st.modal).includes(modal())) return goId(st.back); // its window was closed: step back
      if (st.check) { const b = st.check(); if (b) return goId(b); }
    } catch (e) { console.warn('tutorial', st.id, e); }
    render();
  }

  // ------------------------------------------------------------------ coach card and spotlight
  function build() {
    if (!q('#coachCss')) {
      const css = document.createElement('style'); css.id = 'coachCss';
      css.textContent = `
      #coach{position:fixed;z-index:42;width:min(380px,calc(100vw - 20px));background:var(--marble,#f4eee3);color:var(--ink,#24190f);border:1px solid var(--line,#cbb894);border-radius:14px;box-shadow:0 12px 36px rgba(0,0,0,.4),0 0 0 3px rgba(224,189,101,.35);font:15px/1.5 var(--sans,'Alegreya Sans',sans-serif);display:flex;flex-direction:column;max-height:min(64vh,560px);transition:left .35s ease,top .35s ease,opacity .2s;pointer-events:auto}
      #coach .coH{display:flex;align-items:center;gap:8px;padding:10px 12px 8px 14px;border-bottom:1px solid var(--line,#cbb894);cursor:default}
      #coach .coH b{font:700 17px var(--serif,'Cinzel',serif);flex:1;min-width:0}
      #coach .coN{font:800 11px var(--sans,sans-serif);color:#fff;background:var(--tyr,#64173f);border-radius:9px;padding:2px 8px;white-space:nowrap}
      #coach .coMin{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:var(--marble2,#e9e0cf);flex:none}
      #coach .coMin svg{width:16px;height:16px}
      #coach .coB{padding:10px 14px 4px;overflow:auto}
      #coach .coDo{margin:8px 14px 4px;padding:8px 10px;border-radius:10px;background:#fff6dc;border:1px solid #e6c873;font-weight:700;display:flex;gap:8px;align-items:flex-start}
      #coach .coDo svg{width:18px;height:18px;flex:none;color:#b0852c;margin-top:2px}
      #coach .coF{display:flex;gap:8px;align-items:center;padding:10px 14px 12px;flex-wrap:wrap}
      #coach .coF .sp{flex:1}
      #coach .coLink{background:none;font:700 13px var(--sans,sans-serif);color:var(--muted,#6f6150);padding:4px 2px;text-decoration:underline;text-underline-offset:2px}
      #coach .coLink:hover{color:var(--tyr,#64173f)}
      #coach .coWait{display:flex;gap:8px;align-items:center;font-weight:700;color:var(--muted,#6f6150);margin:8px 14px 2px}
      #coach.min{width:auto;max-width:calc(100vw - 20px)}
      #coach.min .coB,#coach.min .coDo,#coach.min .coF,#coach.min .coWait{display:none}
      #coach.min .coH{border-bottom:0}
      #coachRing{position:fixed;z-index:41;pointer-events:none;border:3px solid #f5c94a;border-radius:12px;box-shadow:0 0 0 3px rgba(100,23,63,.55),0 0 24px 6px rgba(245,201,74,.6);animation:coRing 1.3s ease-in-out infinite;transition:left .18s ease,top .18s ease,width .18s ease,height .18s ease}
      #coachRing.round{border-radius:50%}
      #coachRing.dim{box-shadow:0 0 0 3px rgba(100,23,63,.55),0 0 24px 6px rgba(245,201,74,.6),0 0 0 200vmax rgba(12,8,4,.26)}
      #coachRing .coTag{position:absolute;left:50%;bottom:100%;margin-bottom:8px;transform:translateX(-50%);background:#f5c94a;color:#2a1c08;font:800 12px var(--sans,sans-serif);letter-spacing:.06em;text-transform:uppercase;padding:3px 9px;border-radius:9px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.35)}
      #coachRing .coTag.below{bottom:auto;top:100%;margin:8px 0 0}
      @keyframes coRing{50%{border-color:#fff1b8;box-shadow:0 0 0 5px rgba(100,23,63,.35),0 0 34px 12px rgba(245,201,74,.75)}}
      #coachRing.dim{animation:none}
      body.tut #hint{display:none}
      @media (min-width:1200px){body.tut.coOpen #modal{padding-left:400px}body.tut.coOpen #modalBox{max-width:calc(100vw - 424px)}}
      @media (max-width:620px){#coach{max-height:42vh}#coach .coB{font-size:14px}}
      @media (prefers-reduced-motion:reduce){#coach,#coachRing{transition:none;animation:none}}
      `;
      document.head.appendChild(css);
    }
    coach = document.createElement('div'); coach.id = 'coach'; coach.setAttribute('role', 'dialog'); coach.setAttribute('aria-live', 'polite');
    ring = document.createElement('div'); ring.id = 'coachRing'; ring.innerHTML = '<span class="coTag">Click here</span>'; ring.style.display = 'none';
    document.body.appendChild(ring); document.body.appendChild(coach);
  }
  function render() {
    const st = steps[idx]; if (!st || !coach) return;
    const title = val(st.title), text = val(st.text), act = st.act && blocked() ? 'Close this window first (the × in its corner). Then: ' + val(st.act) : val(st.act);
    const key = idx + '|' + minimized + '|' + title + '|' + text + '|' + act;
    if (key === shownKey) return;
    shownKey = key;
    const n = steps.filter(x => !x.wait).length, k = steps.slice(0, idx + 1).filter(x => !x.wait).length;
    coach.classList.toggle('min', minimized);
    document.body.classList.toggle('coOpen', !minimized); // on wide screens, open windows slide right to make room for the coach
    coach.innerHTML = '<div class="coH"><span class="coN">' + (st.wait ? 'Waiting' : 'Tutorial ' + k + ' / ' + n) + '</span><b>' + esc(title) + '</b><button class="coMin" title="' + (minimized ? 'Show' : 'Minimise') + '" aria-label="' + (minimized ? 'Show the tutorial' : 'Minimise the tutorial') + '">' + ic(minimized ? 'plus' : 'minus') + '</button></div>' +
      '<div class="coB">' + text + '</div>' +
      (st.wait ? '<div class="coWait"><span class="spin"></span>The other houses are moving…</div>' : '') +
      (act ? '<div class="coDo">' + ic('target') + '<span>' + esc(act) + '</span></div>' : '') +
      '<div class="coF"><button class="coLink" data-c="end">End tutorial</button><span class="sp"></span>' +
      (!st.next && !st.wait ? '<button class="coLink" data-c="skip">Skip this step</button>' : '') +
      (st.next ? '<button class="btn pri" data-c="next">' + esc(st.next) + (st.id === 'finale' ? '' : ' ' + ic('arrow')) + '</button>' : '') + '</div>';
    coach.querySelector('.coMin').onclick = () => { minimized = !minimized; shownKey = ''; render(); place(true); };
    coach.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      const c = b.dataset.c;
      if (c === 'next') { if (st.id === 'finale') return T.stop(true); return go(idx + 1); }
      if (c === 'skip') return go(idx + 1);
      if (c === 'end') return T.stop(false);
    });
    place(true);
  }
  // an action step whose target is hidden behind a window the player opened: point at the window's close button instead
  function blocked() {
    const st = steps[idx]; if (!st || st.modal || st.next || st.wait || !modal()) return false;
    let t; try { t = val(st.target); } catch (e) { return false; }
    if (!t) return false;
    if (t.rid !== undefined) return true;
    const el = typeof t === 'string' ? q(t) : t;
    return !!el && !el.closest('#modal') && visible(q('#modalX'));
  }
  function targetRect() {
    const st = steps[idx]; if (!st || !st.target) return null;
    let t; try { t = blocked() ? '#modalX' : val(st.target); } catch (e) { t = null; }
    if (!t) return null;
    if (t.rid !== undefined) {
      if (!t.rid) return null;
      const p = BD.screenOf(t.rid); if (!p) return null;
      const r = 50; return { x: p.x - r, y: p.y - r - 12, w: r * 2, h: r * 2, round: true };
    }
    const el = typeof t === 'string' ? q(t) : t;
    if (!visible(el)) return null;
    let b = el.getBoundingClientRect();
    const box0 = scrolledFor !== idx && el.closest('#modalBody, #panel, #chron');
    if (box0) { // scrolled out of its window: bring it into view, once per step so the player can still scroll freely
      const cb = box0.getBoundingClientRect(); scrolledFor = idx;
      if (b.top < Math.max(0, cb.top) || b.bottom > Math.min(innerHeight, cb.bottom)) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); b = el.getBoundingClientRect(); }
    }
    if (b.width < 2 || b.bottom < 0 || b.top > innerHeight) return null;
    return { x: b.left - 6, y: b.top - 6, w: b.width + 12, h: b.height + 12, round: false };
  }
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const hit = (a, b) => a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const box = el => { if (!visible(el)) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  function place(force) {
    if (!coach) return;
    const vw = innerWidth, vh = innerHeight, tr = targetRect();
    const topH = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topH')) || 56) + 20;
    const W = coach.offsetWidth, H = coach.offsetHeight;
    if (vw >= 1200 && !minimized && visible(q('#modalBox'))) { spot = 'side'; coach.style.left = '12px'; coach.style.top = topH + 'px'; return; }
    if (vw <= 620) {
      let t = null; try { t = val(steps[idx].target); } catch (e) { t = null; }
      const onMap = !!(t && t.rid), y = onMap || (tr && tr.y < vh / 2) ? vh - H - 90 : topH;
      coach.style.left = '10px'; coach.style.top = y + 'px';
      if (onMap && framedFor !== idx) { // centre the territory in the strip of map left above the coach
        framedFor = idx; BD.focus(t.rid, { screenY: Math.max(0.12, (topH + y) / 2 / vh), dist: Math.min(BD.camState().dist, 620) });
      }
      return;
    }
    const spots = { tl: [12, topH], bl: [12, vh - H - 96], tr: [vw - W - 12, topH], br: [vw - W - 12, vh - H - 96], tc: [(vw - W) / 2, topH] };
    const mb = box(q('#modalBox'));
    const avoid = mb ? [[mb, 4]] : [[box(q('#panel')), 3], [box(q('#chron')), 1], [box(q('#ribbon')), 2]];
    let best = null, bestScore = Infinity;
    for (const k of ['tl', 'bl', 'tr', 'br', 'tc']) {
      const [x, y] = spots[k]; const r = { x, y, w: W, h: H };
      let sc = (k === 'tl' ? 0 : k === 'bl' ? 0.5 : k === 'tr' ? 1 : 1.5) * 0.4;
      if (tr && hit(r, { x: tr.x - 16, y: tr.y - 16, w: tr.w + 32, h: tr.h + 32 })) sc += 100;
      for (const [a, w] of avoid) if (hit(r, a)) sc += w * (0.25 + 0.75 * overlap(r, a) / (W * H));
      if (k === spot) sc -= 0.6; // stay put unless there is a real reason to move
      if (sc < bestScore) { bestScore = sc; best = k; }
    }
    if (!force && best === spot) return;
    spot = best; coach.style.left = Math.max(10, spots[best][0]) + 'px'; coach.style.top = Math.max(10, spots[best][1]) + 'px';
  }
  function frame() {
    if (!on) return;
    const st = steps[idx], tr = targetRect();
    if (tr && st) {
      ring.style.display = '';
      ring.style.left = tr.x + 'px'; ring.style.top = tr.y + 'px'; ring.style.width = tr.w + 'px'; ring.style.height = tr.h + 'px';
      ring.classList.toggle('round', tr.round);
      const action = !st.next && !st.wait;
      ring.classList.toggle('dim', action && !tr.round);
      const tag = ring.firstChild; tag.style.display = action ? '' : 'none';
      tag.classList.toggle('below', tr.y < 70 || tr.round); // on the map, attack markers float above the territory
    } else ring.style.display = 'none';
    raf = requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ public
  T.start = function (game) {
    T.stop(false, true);
    GM = game; GM.tutorial = true; on = true; document.body.classList.add('tut'); ctx = {}; minimized = false; spot = null;
    steps = plan(); build();
    timer = setInterval(() => { tick(); place(false); }, 250);
    raf = requestAnimationFrame(frame);
    go(0);
  };
  T.stop = function (completed, silent) {
    const was = on;
    on = false; clearInterval(timer); cancelAnimationFrame(raf); document.body.classList.remove('tut', 'coOpen');
    if (coach) coach.remove(); if (ring) ring.remove(); coach = ring = null;
    if (GM) GM.tutorial = false;
    if (U.updateInsets) U.updateInsets(); // the board may centre on the space beside the chronicle again
    if (was && !silent && GM && GM.S) U.toast({ icon: 'laurel', title: completed ? 'Tutorial complete' : 'Tutorial closed', text: 'The match is yours to finish. The Rules are in the menu.', color: '#b0852c', ms: 6000 });
  };
  T.active = () => on;
  T.state = () => { // read-only view of the current step (used by automated checks)
    const st = steps[idx]; if (!on || !st) return null;
    let point = null, t = null; try { t = val(st.target); } catch (e) { t = null; }
    if (t && t.rid && !blocked()) { const p = BD.screenOf(t.rid); if (p) point = { x: p.x, y: p.y, rid: t.rid }; }
    else { const r = targetRect(); if (r) point = { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
    return { id: st.id, next: !!st.next, wait: !!st.wait, point, title: val(st.title) };
  };
})(typeof window !== 'undefined' ? window : globalThis);
