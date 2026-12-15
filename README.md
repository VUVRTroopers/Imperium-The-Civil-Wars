# Imperium: The Civil Wars

A browser version of the Roman grand-strategy board game. Open `index.html` in a modern browser such as Chrome, Edge, Firefox or Safari. It needs no build step or server. All libraries are included in `js/`. Only the two Google fonts load from the web, and the game falls back to system serif fonts without them.

## Playing

- **Tutorial.** New players should start with *Tutorial* on the title screen. It plays the first three rounds of a real match as House Aurelian against three Easy CPU houses.
  - A coach card explains each part of the game, and a pulsing gold ring marks exactly what to click.
  - Each step moves on by itself once you've done it.
  - It covers the treasury, approval, taxes, the dynasty, recruiting, attacking and battles, founding a city, marriage alliances, investing, the Imperial Watch and diplomacy.
  - When it ends, the match is yours to finish. You can skip a step or end the tutorial at any time.
  - A tutorial in progress never overwrites your saved game.
- **Setup screen.** Each of the eight houses can be set to *Off*, *Human*, or CPU *Easy* / *Normal* / *Hard*. Pick a religion for each house; for CPUs, the dice button lets them choose their own.
- **Houses set to Off** are skipped, as the "smaller parties" rules describe:
  - Their capital holds 1 Cataphract and 3 Limitanei.
  - They send a Limitanei to the Imperial Watch every round.
  - Taking their capital gives you a size-5 city and 5 denarii.
- **Hot-seat (pass and play).** Set two or more houses to *Human*. Between human turns a curtain hides the board until the next player clicks *Begin turn*. Assassin missions and envoys stay private.
- **Online.** Click *Online* on the setup screen:
  - **Host:** create a room and share the 6-letter code. Each friend who joins takes a house.
  - **Peer-to-peer:** play runs over WebRTC through the free PeerJS broker. Every player needs internet access.
  - **Where it works:** only in the standalone files. It does not work inside the claude.ai preview, which blocks WebRTC.
- **Saving.** The game autosaves in this browser at the start of every turn and when the page closes; *Continue* on the setup screen resumes it. *Menu → Save & load → Export* gives the whole game as text to copy, and *Import* loads it again, even on another machine.

## Controls

- Click a territory or an army to select it. Highlighted territories show where it can go, and a red marker shows attack odds.
- Drag to pan, scroll or pinch to zoom, and right-drag to tilt.
- The bottom ribbon counts what you can still do this turn: armies that can move, cities to found or invest in, recruiting, Sicarii, envoys and marriages.
- The top bar opens the panels: Dynasty, Diplomacy, Imperial Watch, Chronicle and Menu.
- The **Chronicle** on the right logs every move, roll and automatic board action in order. Filter it by *Major*, *War* or *Mine*, and open any battle for a round-by-round report with every die roll.

## Rule interpretations (as agreed)

- **Combat:** "duels to the end".
  - Units pair off. The attacker strikes first: rolling d100 ≤ ATK hits, and the target blocks on d100 ≤ DEF. If the attacker misses, the defender strikes back.
  - Every defeated unit gets one counter-strike before it is removed.
  - Rounds repeat until one side is destroyed or the attacker retreats.
- **Revolts** get more likely as approval falls: 20 / 30 / 40 / 50 / 70% ("or lower" in every tier), and automatic below 1.
- **Empty land:**
  - Claimed land without a city reverts to rebels if it is empty at the end of a round. A city secures land without a garrison.
  - The frontier provinces respawn all five barbarians.
- **Huns:**
  - A wave comes every round from round 3: 1 group, then 2 from round 6, 3 from round 9 and 4 from round 12.
  - Each group rolls its own size and has its own Steppe King.
- **Character rolls** are used as written: 90+ Legendary, 80+ Revered, 70+ Competent, 40+ Lazy, 20+ Stupid, otherwise Insane.
- **Each house starts** with a Competent, unmarried Caesar.
- **Praetorian Guard** cuts the approval lost to assassinations by 20%.
- **Victory:**
  - Every surviving house must be sworn to one emperor.
  - Every territory must hold a city of his bloc, except Hibernia, Caledonia, Frisii, Gepidi, Bohemia, Dacia, Crimea and Noricum.
- **Fealty** can only be left by swearing it to someone else.
- **Invaders** (Huns, Franks, Goths, Picts, Persians) march on the richest city they can reach and sack the first city worth plundering on the way (output halved, owner −20 approval). Then they go home with the plunder. The owner keeps the territory. This is our reading of the manual's "attack the richest holdings they can find"; it replaced an earlier reading in which raiders moved on to the next city, which let hordes pile up and swamp every house. A ruined city (output 1) holds nothing worth taking and is not raided; a band that finds nothing to plunder withdraws after two rounds.
- **Retaking your own revolted city** counts as a sack: you get loot, its output is halved, and you gain +30 approval.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page, styles and HUD layout |
| `js/mapdata.js`, `js/mapgen.js` | Province shapes and the generated map (adjacency, coast, relief) |
| `js/rules*.js` | The rules engine: state, economy, dynasty, battles, intrigue, invasions, victory |
| `js/ai.js` | CPU players |
| `js/render.js` | WebGL board (three.js): terrain shader, sea, cities, pieces, particles, camera |
| `js/ui.js`, `js/icons.js` | HUD, panels, chronicle, battle reports, sound |
| `js/net.js`, `js/main.js` | Online play and the game controller |
