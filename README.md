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
- **Marriages and CPUs.** Easy and Normal CPU houses are generous to human suitors: they accept most proposals (95% and 90%), and sometimes part even with their only heir (60% and 35%), which can leave their own line without a successor. Hard houses weigh each proposal and never give away their only heir. Every CPU house with a daughter to spare offers her first to a house whose Caesar is unmarried, and CPU houses court brides for their first heir (asking any one house at most once every three rounds).
- **Moving armies.** Click one of your armies to select it; clicking another of your armies always selects that one instead. Clicking a glowing territory opens a small card that names the order (march, claim, attack with its odds) and asks you to confirm: press its button, click the territory again, or press Enter. Esc cancels. If you have units in that territory, the card also offers to select them instead.
- **Overtaken marriage offers lapse.** An offer that can no longer be honoured is withdrawn at once, with a line in the chronicle saying why: for example, a daughter offered as a bride who has since become Empress (an Empress never leaves her house; she can only take a husband into it), or a partner who has died or married.
- **Marriage proposals** show both people: their house, place in the line of succession and character type, who leaves home, and warnings when your first or only heir would leave, when the partner is Stupid or Insane, or when the couple's children could never be Competent, Revered or Legendary.
- **Keeping your line alive.** A Caesar is safe for two turns, then may die each turn (10%, 20%, 35%, 50%, then 75%), and when Caesar dies, unmarried brothers and sisters of the heir leave the court. The Dynasty button and the Marry chip in the bottom bar turn red when your house hangs on one unmarried Caesar who may die next turn, and a warning appears when your first heir should marry before Caesar dies. *Ask every house* in the Dynasty panel proposes to every CPU house that has a match, likeliest first, until one says yes.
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

## On the board

Everything that happens is shown where it happens on the map, and the Chronicle records it in words.

- **Battles** are fought on the contested territory. Both armies stand in two lines and each duel plays out: the striker lunges, sparks mean a wound, a blue flash a block and dust a miss. A figure falls when every unit it stands for is dead. The bar under the top HUD counts the living on each side. In your own battles the battle panel docks at the bottom of the screen so the field stays in view.
- **Armies** march along their route behind a standard; fleets sail.
- **Territory changing hands** sweeps the new owner's colour across the province from the side it was taken from, and a banner is planted. Taking another house's land shows a *Captured* plaque.
- **Cities** rise when founded and grow as you invest. A sacked city burns, and a plaque shows the output it lost.
- **Recruits** muster at the city, with a chip naming the new units.
- **Invasions:** the Huns gather at their camp, ride on Noricum, and are either held by the Watch or break through. Franks, Goths, Picts and Persians cross the frontier with a plaque naming the warbands. Raiders that sack a city ride home.
- **Dynasty and diplomacy:** a marriage draws a gold arc between the two capitals. Births, deaths, successions, oaths of fealty, truces, gifts, assassinations, sacrifices and fallen houses each get a plaque at the place concerned.
- **Turns** open with a banner naming the house and the round. The board's own actions at the end of a round (income, revolts, rebels, invasions) play out one after another.

**Menu → Settings** sets the CPU animation speed (*Instant*, *Fast*, *Normal* or *Slow*), whether the camera follows the action, sound, and **Graphics**:
- *Auto* (the default) uses glow and colour grading, keeps the drawing resolution within about 4.6 million pixels, and lowers the resolution, then turns off the glow, if frames start arriving late. It climbs back up when frames are on time again.
- *High* draws every pixel at full resolution with glow, whatever the cost.
- *Low* draws fewer pixels and no glow.

Below the buttons a line shows the graphics card in use, the drawing size and the frame rate. The board draws at most 60 frames a second, and 30 while nothing on it is moving. If the browser is drawing without the graphics card (software rendering, which is slow and makes the computer's fan spin), the game says so and explains how to turn on hardware acceleration in Chrome and Firefox.

## Rule interpretations (as agreed)

- **Combat:** "duels to the end".
  - **The attacking side rolls against Attack in every roll; the side defending the territory rolls against Defence in every roll** (striking, blocking, striking back and counter-striking). An attack bonus applies to a unit's rolls when it attacks, a defence bonus when it defends.
  - Units pair off. The attacker strikes first: rolling d100 ≤ its ATK hits, and the defender blocks on d100 ≤ its DEF. If the attacker misses or is blocked, the defender strikes back on d100 ≤ its DEF, and the attacker blocks on d100 ≤ its ATK.
  - Every defeated unit gets one counter-strike before it is removed, with the same number.
  - Rounds repeat until one side is destroyed or the attacker retreats.
- **Revolts** get more likely as approval falls: 20 / 30 / 40 / 50 / 70% ("or lower" in every tier), and automatic below 1.
- **Empty land:**
  - Claimed land without a city reverts to rebels if it is empty at the end of a round. A city secures land without a garrison.
  - The frontier provinces respawn all five barbarians.
- **Huns:**
  - A wave comes every round from round 3: 1 group, then 2 from round 6, 3 from round 9 and 4 from round 12.
  - Each group rolls its own size and has its own Steppe King.
- **Character rolls** are used as written: 90+ Legendary, 80+ Revered, 70+ Competent, 40+ Lazy, 20+ Stupid, otherwise Insane.
- **Each house starts** with a Competent Caesar married to a Competent wife (no approval cost). Their children are rolled before the first turn, so every house, human or CPU, has heirs to marry from the start. (Changed from the earlier unmarried start, which left all-human games with nobody to marry.)
- **Praetorian Guard** cuts the approval lost to assassinations by 20%.
- **Sack penalty follows the damage.** The owner of a sacked city loses 4 approval for each point of output destroyed, at most the manual's 20: halving a city of 10 costs 20, a city of 3 costs 8, a city of 2 costs 4, and a city of 1 costs nothing. This applies to sacks by players and by invaders. The sacker's gain is unchanged (+20, or +30 from rebels). Under the flat −20, a quarter of all sacks hit cities of output 3 or less, and repeated raids kept houses stuck on token taxes; in testing this change cut those spells by more than half and raised the share of CPU games ending in victory from 45% to about 70%.
- **Take in place.** An army standing in another house's territory that no army defends, for example one that marched in under a truce, may take it where it stands: select the territory and press *Take* (or *Take and sack*) under your army. It counts as marching in: the land changes hands and a city there is sacked. Only units that have not moved this turn may do it; it breaks any truce, and a marriage alliance or an oath of fealty forbids it. Like Attack in place, only human players use it; CPU houses play as before.
- **Losses at the Wall cost no approval.** Troops sent to Noricum are given to the Imperial Watch for good, so their deaths no longer cost the house that sent them approval (−2, or −4 to rebels). The troops themselves are the price. Kills they make still earn approval as before.
- **Attack in place.** Units that have not moved this turn may attack another house's army standing in the same territory, for example after a truce: select the territory and press *Attack here* under that army. It is a normal battle with no retreat, and it breaks any truce with that house. Marriage and fealty alliances still forbid it. (A Sicarius turncoat attack in the same spot also kills one enemy unit per attacking unit before the battle.)
- **Victory:**
  - Every surviving house must be sworn to one emperor.
  - Every territory must hold a city of his bloc, except Hibernia, Caledonia, Frisii, Gepidi, Bohemia, Dacia, Crimea and Noricum.
- **Fealty** can only be left by swearing it to someone else.
- **Invaders** (Huns, Franks, Goths, Picts, Persians) march on the richest city they can reach and sack the first city worth plundering on the way (output halved; the owner loses approval in step with the damage, see below). Then they go home with the plunder. The owner keeps the territory. This is our reading of the manual's "attack the richest holdings they can find"; it replaced an earlier reading in which raiders moved on to the next city, which let hordes pile up and swamp every house. A ruined city (output 1) holds nothing worth taking and is not raided; a band that finds nothing to plunder withdraws after two rounds.
- **Retaking your own revolted city** counts as a sack: you get loot, its output is halved, and you gain +30 approval.
- **Women who rule or will rule** can take a husband into their own house. The manual's marriage alliance has one house give a daughter as a bride. In addition, a woman who is Caesar (an Empress), or the daughter first in line to the throne, may marry an unmarried son of another house; he joins her house and their children are hers. It is a normal marriage alliance: +3 approval to each house, and they may not attack each other while the couple lives. Other daughters are still given away as brides.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page, styles and HUD layout |
| `js/mapdata.js`, `js/mapgen.js` | Province shapes and the generated map (adjacency, coast, relief) |
| `js/rules*.js` | The rules engine: state, economy, dynasty, battles, intrigue, invasions, victory |
| `js/ai.js` | CPU players |
| `js/render.js` | WebGL board (three.js): terrain shader, sea, cities, pieces, particles, glow and colour grading, camera |
| `js/scenes.js` | Board animations: battles fought on the map, marches, invasions, claims, and a plaque or chip for every event |
| `js/ui.js`, `js/icons.js` | HUD, panels, chronicle, battle reports, sound |
| `js/tutorial.js` | The guided tutorial |
| `js/net.js`, `js/main.js` | Online play and the game controller |
