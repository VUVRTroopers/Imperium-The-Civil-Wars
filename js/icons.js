/* Imperium — symbolic icon set (24×24 stroke icons) */
(function (root) {
  'use strict';
  const P = {
    coin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><path d="M12 9.5v5"/>',
    laurel: '<path d="M12 21c-5-1.5-8-6-7.5-12"/><path d="M12 21c5-1.5 8-6 7.5-12"/><path d="M5.2 13.5c-2 0-3-1.5-3-3 1.8 0 3 1 3 3z"/><path d="M6.2 9.5c-1.8-.6-2.3-2.2-2-3.5 1.6.5 2.4 1.8 2 3.5z"/><path d="M7.8 16.8c-1.9.6-3.4-.3-4-1.6 1.7-.5 3.2 0 4 1.6z"/><path d="M18.8 13.5c2 0 3-1.5 3-3-1.8 0-3 1-3 3z"/><path d="M17.8 9.5c1.8-.6 2.3-2.2 2-3.5-1.6.5-2.4 1.8-2 3.5z"/><path d="M16.2 16.8c1.9.6 3.4-.3 4-1.6-1.7-.5-3.2 0-4 1.6z"/>',
    scales: '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/><path d="M5 19h14"/>',
    scroll: '<path d="M7 4h11a2 2 0 0 1 2 2v1h-4"/><path d="M16 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1h11"/><path d="M7 4a2 2 0 0 0-2 2v11"/><path d="M8 9h5M8 12.5h5"/>',
    tower: '<path d="M6 21V9h12v12"/><path d="M5 9V4h2.5v2h2V4h5v2h2V4H19v5"/><path d="M10 21v-4a2 2 0 0 1 4 0v4M4 21h16"/>',
    book: '<path d="M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5z"/><path d="M12 6v14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
    helmet: '<path d="M4 15a8 8 0 0 1 16 0v2H13v4h-2v-4H4z"/><path d="M12 7c0-3 3-4 6-4-1 2-2 3-6 4z"/>',
    swords: '<path d="M4 4l10 10M4 4h3l9 9M4 4v3l9 9"/><path d="M20 4L10 14M20 4h-3M20 4v3"/><path d="M13 17l4 4M11 17l-4 4M17 13l4 4M7 13l-4 4"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v8M8 12h8"/>',
    hammer: '<path d="M14 6l4 4M9 11l-6 6 3 3 6-6"/><path d="M8 7l5-4 8 8-4 5z"/>',
    up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
    dagger: '<path d="M12 2l2 4v9h-4V6z"/><path d="M7 15h10M12 15v4"/><circle cx="12" cy="20.5" r="1.5"/>',
    hand: '<path d="M2 12l4-4h4l3 2 3-2h4l2 4"/><path d="M6 8l-4 6 6 5 2-1 2 1 2-1 2 1 6-5-2-3"/><path d="M10 10l-3 3 2 2"/>',
    fire: '<path d="M12 21c-4 0-7-3-7-7 0-4 4-6 4-11 3 2 5 5 5 8 1-1 2-2 2-4 2 2 3 4 3 7 0 4-3 7-7 7z"/><path d="M12 21c-2 0-3-1.5-3-3.5 0-2 3-3.5 3-5.5 1 1 3 3 3 5.5S14 21 12 21z"/>',
    boot: '<path d="M7 3h6v8l6 3a2 2 0 0 1 1 2v3H5V3z"/><path d="M5 15h15M9 7h4"/>',
    ship: '<path d="M2 15h20l-3 5H5z"/><path d="M12 15V3M12 4l7 8h-7M12 6l-5 6h5"/>',
    flag: '<path d="M5 21V3M5 4h11l-2 4 2 4H5"/>',
    skull: '<path d="M12 3a8 8 0 0 0-8 8c0 3 1.5 5 4 6v3h8v-3c2.5-1 4-3 4-6a8 8 0 0 0-8-8z"/><circle cx="9" cy="11" r="1.8"/><circle cx="15" cy="11" r="1.8"/><path d="M11 16h2M10 20v-2M14 20v-2"/>',
    heart: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>',
    child: '<circle cx="12" cy="6" r="3"/><path d="M8 21v-6l-2-3 3-2h6l3 2-2 3v6M12 15v6"/>',
    ring: '<circle cx="12" cy="14" r="6.5"/><path d="M9 7.5L10.5 4h3L15 7.5"/>',
    horse: '<path d="M7 21l1-6-3-2 2-5 4-4 1-2 2 2c3 1 5 4 5 8v9"/><path d="M5 13l2 1M12 9l2-1"/><circle cx="10.5" cy="8.5" r=".6"/>',
    axe: '<path d="M14 3l7 7M5 21L17 9"/><path d="M13 4c-4 0-7 3-7 7l4-2 3-3 2-2z"/>',
    temple: '<path d="M3 9l9-5 9 5z"/><path d="M5 9v10M9.5 9v10M14.5 9v10M19 9v10M3 21h18M4 19h16"/>',
    anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 10h8M4 14c0 4 4 7 8 7s8-3 8-7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="M4 12l5 5L20 6"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9L7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    save: '<path d="M5 3h11l4 4v14H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    city: '<path d="M3 21h18M5 21V11l4-3v13M9 21V6l5-3v18M14 21V10l5 2v9"/><path d="M7 14h0M11.5 9h0M11.5 13h0M16.5 15h0"/>',
    chirho: '<path d="M12 3v18M8 7h0"/><path d="M12 3h3a3.5 3.5 0 0 1 0 7h-3"/><path d="M7 11l10 7M17 11L7 18"/>',
    eagle: '<path d="M12 6c-1 0-2 1-2 2l2 2 2-2c0-1-1-2-2-2z"/><path d="M10 9C7 7 4 7 2 8c2 2 4 3 8 4M14 9c3-2 6-2 8-1-2 2-4 3-8 4"/><path d="M10 12l2 8 2-8M9 20h6"/>',
    flame: '<path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3-1-3 0-6 1-8z"/><path d="M6 21h12M8 18h8"/>',
    horns: '<circle cx="12" cy="14" r="4"/><path d="M5 4c0 5 3 6 7 6s7-1 7-6"/><path d="M12 18v3M9 21h6"/>',
    elephant: '<path d="M4 18v-6a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v3c0 2-1 3-2 3"/><path d="M8 18v-3M15 18v-3M20 15c1 0 2 1 2 3"/><circle cx="16" cy="10" r=".7"/>',
    bow: '<path d="M6 3c8 3 8 15 0 18"/><path d="M6 3v18M3 12h15M15 9l3 3-3 3"/>',
    spear: '<path d="M5 19L18 6M18 6l1-4-4 1-1 3M4 20l2-2"/><path d="M8 13l3 3"/>',
    ballista: '<path d="M3 10c5-4 13-4 18 0"/><path d="M3 10l9 3 9-3M12 13v6M6 21l6-2 6 2M12 6v7"/>',
    pitchfork: '<path d="M12 21V8M8 3v4a4 4 0 0 0 8 0V3M12 3v5"/>',
    star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.5.6 4 2.6 4 6"/>',
    cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
    off: '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    play: '<path d="M7 4l13 8-13 8z"/>',
    ff: '<path d="M3 5l9 7-9 7zM12 5l9 7-9 7z"/>',
    retreat: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r=".8"/><circle cx="15" cy="15" r=".8"/><circle cx="15" cy="9" r=".8"/><circle cx="9" cy="15" r=".8"/><circle cx="12" cy="12" r=".8"/>',
    king: '<path d="M4 10l4 3 4-6 4 6 4-3-1 9H5z"/><circle cx="12" cy="4" r="1.3"/>'
  };
  // unit glyphs
  const UNIT_ICON = { PG: 'helmet', CA: 'horse', E: 'horse', CO: 'shield', L: 'spear', WE: 'elephant', A: 'bow', B: 'ballista', T: 'ship', Q: 'ship', SIC: 'dagger',
    REB: 'pitchfork', LEVY: 'spear', RARCH: 'bow', BARB: 'axe', HUN: 'horse', KING: 'king', WAR: 'axe' };
  const REL_ICON = { christianity: 'chirho', imperial: 'eagle', zoroastrianism: 'flame', baal: 'horns' };
  function icon(name, cls) {
    const p = P[name] || P.info;
    return '<svg class="i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
  }
  root.IMP_ICONS = { icon, P, UNIT_ICON, REL_ICON };
})(typeof window !== 'undefined' ? window : globalThis);
