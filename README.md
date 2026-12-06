# HK Mahjong

A Hong Kong Old Style mahjong trainer: React + TypeScript (Vite), no backend.
The goal is practice, so rules accuracy and learning features come first.

## Scripts

```sh
npm install
npm run dev        # start the app
npm test           # run the test suite once (Vitest)
npm run test:watch
npm run build      # typecheck + production build
npm run bench:bots # bot-vs-bot tournament report (slow; GAMES=48 for more games)
npm run audit:hints # checks every hint against independently recomputed facts (slow)
```

## Deploying to GitHub Pages

`.github/workflows/deploy.yml` runs the tests, builds the app and publishes
`dist/` to GitHub Pages on every push to `main` (or by hand from the Actions
tab). One-time setup in the repo: **Settings → Pages → Build and deployment →
Source: GitHub Actions**. The site is then at `https://<user>.github.io/<repo>/`.
The build uses relative paths (`base: './'` in `vite.config.ts`), so the repo
can have any name. Settings, the saved game and stats live in the browser's
localStorage, per device.

## Status

- [x] **1. Engine core:** tiles, seeded wall, dealing, turn loop, claims, kongs, win detection, tests
- [x] **2. Faan scoring and payouts:** full faan table, limit hands, breakdowns, half/full spicy, settlement
- [x] **3. Playable UI against simple bots:** SVG tiles, claim prompts with timer, results with faan breakdown, settings, autosave
- [x] **4. Medium and Hard bots:** shanten/acceptance analysis, efficiency bot, value + defence bot, tournament harness
- [x] **5. Practice features:** tile tracker, discard hints, hand review, stats with charts
- [x] **6. Polish:** shared discard table, readable tiles, hover matching, claim review and hints, scoring guide, dark mode

## Architecture

```
src/
  engine/            pure TypeScript, no React/DOM (enforced by a test)
    tiles.ts         tile kinds/ids, notation parser, counting helpers
    rng.ts           seeded PRNG (mulberry32), seed derivation, shuffle
    wall.ts          wall shuffling and deal order
    win.ts           win-shape detection, decompositions, waiting tiles
    shanten.ts       shanten (tiles from ready) and accepting tiles
    hints.ts         recommended discard + explanation; verdicts for the review
    review.ts        replay a finished hand and judge one player's discards
    scoring.ts       faan table and scoreHand (best decomposition, breakdown)
    payouts.ts       faan -> points, who pays
    game.ts          the reducer: createGame / applyAction / legalActions
    view.ts          per-seat redacted view (for bots and future network clients)
    scenario.ts      build a rigged wall that deals given hands (tests, puzzles)
    settings.ts      table rules and defaults
    types.ts         all state / action types
    bots/            Bot interface and registry; easy / medium / hard bots;
                     analysis.ts (hand evaluation, danger model); tournament.ts
    __tests__/
  app/               React-free glue: GameSession (bots, timers, autosave), config,
                     localStorage, practice stats (stats.ts)
  ui/                React components; render from the human's PlayerView only
scripts/             dev tools: tournament, Hard-bot parameter sweep, danger calibration,
                     hint audit
    tiles/           SVG tile faces (open the app with #tiles for a gallery)
    practice/        hint panel, tile tracker, hand review
    charts/          small SVG line/column charts for the stats screen
```

**Bots** implement one interface: `chooseAction(view: PlayerView, { rng }) => Action`.
A bot sees only its own seat's view (`view.legal` lists its legal moves) and gets
a seeded RNG, so bot games are reproducible too. Add a bot by implementing `Bot`
and registering it in `engine/bots/index.ts`.

**Session.** `app/session.ts` is the only code with timers. It applies the
human's actions, lets bots move after a short delay, auto-passes the human's
claim prompt when its timer runs out, and saves `{ state, actions }` to
localStorage after every action, so a reload resumes the game.

## Bots

All bots see only their own seat's view and pick from its legal actions.

- **Easy:** keeps pairs and connected tiles, likes scoring honour pungs, claims
  eagerly, and picks its discard semi-randomly from its least useful tiles.
- **Medium:** tile efficiency. It discards to minimise shanten (tiles from
  ready), then to maximise accepting tiles. A ready hand whose waits can't reach
  the minimum faan counts as one step worse. It claims only when a claim gets
  the hand closer to ready without wrecking its faan, or when the pung itself
  scores (dragons, its seat wind, the prevailing wind). It has no defence.
- **Hard:** efficiency first, then value, plus defence.
  - *Value:* among equally fast discards it prefers the hand worth more points.
    It estimates faan from one-suit plans, honour pungs, all pungs, concealment
    and flowers, and scores ready hands' waits exactly. It accepts being one
    step slower only for a much bigger hand.
  - *Defence:* for each opponent it estimates the chance they are ready *and*
    could win off a discard, what they are collecting (one-suit hands,
    dragon/wind sets), and which tiles are safe (their own discards, tiles they
    just passed on, honours with copies visible). While pushing it avoids
    dangerous tiles. It folds when someone is fairly likely to be ready and its
    own hand is too slow or cheap for the risk.
  - The danger numbers are calibrated from self-play (`scripts/calibrate.test.ts`).
    Because of the 3-faan minimum, many ready hands can't win off a discard, so
    real danger is much lower than in rule sets without a minimum.
  - The parameters were tuned with 128-game matches (`scripts/sweep.test.ts`).

### Strength

One bot plays against three copies of a baseline bot. Seats rotate, each game is
an East round, and points use the default rules. From `npm run bench:bots` with
48 games per matchup:

| Test vs 3x baseline | Pts/hand (test) | Pts/hand (base) | Win (test) | Win (base) | Deal-in (test) | Deal-in (base) | Avg faan (test) | ms/decision (test) |
|---|---|---|---|---|---|---|---|---|
| easy vs easy | 0.19 | -0.06 | 10.3% | 9.4% | 7.2% | 6.4% | 4.6 | 0.15 |
| medium vs easy | 4.54 | -1.51 | 46.4% | 5.3% | 3.6% | 10.2% | 3.3 | 0.65 |
| hard vs easy | 3.77 | -1.26 | 35.5% | 5.3% | 2.6% | 9.0% | 3.4 | 0.44 |
| hard (no defence) vs easy | 5.00 | -1.67 | 36.7% | 5.8% | 3.5% | 8.5% | 3.6 | 0.56 |
| hard vs medium | 0.77 | -0.26 | 17.2% | 22.1% | 8.0% | 9.7% | 3.8 | 0.40 |
| medium vs hard | 0.46 | -0.15 | 24.4% | 19.8% | 10.2% | 9.0% | 3.3 | 0.35 |
| hard vs hard (no defence) | 1.04 | -0.35 | 23.0% | 20.7% | 8.0% | 10.4% | 3.5 | 0.41 |
| medium vs medium (control) | 0.64 | -0.21 | 21.6% | 21.4% | 8.8% | 8.8% | 3.4 | 0.34 |

How to read this:
- **Noise:** Medium against three Medium copies should score 0 but shows +0.64,
  so differences under about ±0.7 points/hand are noise at this sample size.
- **Easy** is clearly weakest. Both Medium and Hard win 35–46% of hands
  against it.
- **Hard vs Medium:** Hard has the lowest deal-in rate in every matchup.
  Head-to-head it's modestly ahead of Medium: about +0.7 to +1.3 points/hand in
  each of three independent runs of 64–128 games, but inside the noise in this
  48-game run.
- **Defence pays off against strong opponents:** +1.04 against Hard without
  defence. It costs a little against Easy bots, which claim so much they look
  readier than they are.
- **Speed:** all bots decide in under 1 ms.

## Practice features

All of these use only what you could legitimately see, except the hand review,
which shows everyone's tiles once the hand is over.

- **Tile tracker** (sidebar tab, **T**): how many copies of each tile you haven't
  seen yet (4 minus those in your hand, any meld, or the discards), and which
  flowers and seasons are out. Zero is red, one is amber.
- **Hints** (**Hint** button or **H**; or turn on "Show the discard hint
  automatically" in Settings). On your turn you get the recommended discard. On
  a claim prompt you get what to do (win, pung, chow or pass) and why, with the
  recommended button outlined and the discard to follow a claim. For discards: the recommended discard is outlined in your hand.
  The sidebar explains it: how far from ready you'd be, how many unseen tiles
  help, your waits and their faan when ready, the danger level, and a table of
  the top options. It says when it prefers a more valuable hand over a faster one,
  and when it's telling you to play safe and why the tile is safe. Hints use the
  Hard bot's policy, so they match how the strongest bot plays.
- **Hand review** ("Review hand" on the result screen): step through the hand
  move by move (arrow keys). Each of your discards *and claim decisions*
  (including passes) is graded against the hint's choice. Passing on a winning
  tile, or discarding when you could have declared a self-drawn win, is always a
  mistake; a missed scoring pung or a claim that wrecked your hand's value is an
  inaccuracy. For discards:
  - *Mistake*: it went backwards (more tiles from ready), or you threw a
    dangerous tile when folding was right.
  - *Inaccuracy*: noticeably fewer useful tiles (at least 4 fewer, and under 70%
    of the best), a needlessly risky tile, or giving up hand value.
  - *Best* or *Fine* otherwise.
  - A discard that fed someone's win is marked *Dealt in*.
  - For each move you see your hand with your discard and the recommendation
    marked, the options table, and every opponent's actual hand at that moment,
    including what anyone ready was waiting on.
  - Filters: flagged moves, your discards, or all moves.
- **Scoring guide** (home screen, or **Guide** in game): every faan item and
  limit hand with an example hand, the payout table for your rules (your scheme
  highlighted) and a glossary of the terms the hints use.
- **Stats** (home screen): win rate, deal-in rate, average faan, self-draw %,
  points per hand, decision accuracy (discards and claims) and games played. Charts show win/deal-in
  rate, points and mistakes per game, plus a game-history table. You can filter
  by bot difficulty. Stats are kept in localStorage, one record per finished hand
  and per finished game, and can be reset.

## Playing

- **The table:** all discards sit on one shared table in the middle, each
  player's pond on their own side (pinwheel style, like a real table), around
  the round, wall count and dealer. The pond of the player whose turn it is is
  outlined, the latest discard is highlighted, and claimed discards are faded.
  Opponents' hands, melds and flowers are around the edges.
- **Readable tiles:** tiles scale with the window height. Discards are about
  38px on a 768px laptop and up to 50px on a large screen; your hand is
  46–64px. Corner indexes (1–9, E/S/W/N) can be turned off in Settings.
- **Matching tiles:** hovering any tile highlights every visible copy of it in
  blue: in hands, melds, discards, the log and the tracker. *Setting:*
  "Highlight matching tiles on hover" (on by default).
- Click a tile to select it and click it again to discard it (or press Enter;
  arrow keys move the selection). A freshly drawn tile sits apart on the right.
- **Drag controls** (mouse or touch): drag tiles along your hand to rearrange
  it, and drag a tile onto the table to discard it (the table lights up with
  "Drop to discard"). Your arrangement is kept for the rest of the hand: tiles
  you draw or claim slot in next to their twins, or beside their neighbours in
  sort order. **Sort hand** puts it back in order, and each new deal starts
  sorted. A short press still counts as a click.
- When you can claim a discard, a prompt shows **Win / Kong / Pung / Chow / Pass**
  with a countdown (*setting*: claim timer, default 8s). It passes automatically
  when the countdown runs out, except when you can win: winning tiles wait for you.
- **Theme:** light, dark, or follow the system (Settings → Display). Tiles stay
  ivory in dark mode, like real tiles.
- **Animations:**
  - *Tiles:* discards fly from the player to the table, a drawn tile drops into
    your hand, a new deal cascades in, and melds land with a slam.
  - *Shout-outs:* claims, kongs, flowers and wins pop up by the player's seat
    (碰 Pung!, 上 Chow!, 槓 Kong!, 花, 食糊 / 自摸).
  - *Wins:* the winning tiles flip in one by one, the faan lines appear in
    sequence, totals count up, limit hands get a 爆棚 stamp, and your wins get
    confetti.
  - *Scores and tension:* score changes float up by each seat, and the active
    player's pond glows. The claim countdown turns red for its last 3 seconds,
    and the wall meter pulses on the last tiles.
  - *Off switch:* all decorative and never slow the game. Turn them off in
    Settings → Display; they're always off if your system asks for reduced
    motion.
- **Sound effects:** synthesised in the browser with the Web Audio API, so
  there are no audio files.
  - *Tiles:* a clack when a tile hits the table, a soft tick when you draw or
    select a tile, and a shuffle rattle at the deal.
  - *Claims:* one slam for a chow, two for a pung, three plus a thump for a
    kong.
  - *Prompts:* a chime when you can claim, and ticks in the countdown's last 3
    seconds. Flowers get a small sparkle.
  - *Results:* a pentatonic bell run when you win (longer for limit hands), a
    soft "wah-wah" when you deal in, and short neutral phrases for other wins
    and drawn hands.
  - *Controls:* on/off and volume in Settings → Display, and a 🔊/🔇 button in
    the game sidebar. The mapping from game events to sounds is in
    `ui/sound/cues.ts` (unit-tested); the synthesis is in `ui/sound/sound.ts`.
- Shortcuts: **W** win, **P** pung, **K** kong, **C** chow, **Space/Esc** pass,
  **H** hint, **T** tile tracker.
- Seats: *Right* plays after you and *Left* plays before you, so you can only
  chow Left's discards.
- After each hand, the result shows every winner's tiles, the faan breakdown,
  and the payments. "View table" hides it so you can study everyone's revealed hands.
  The hand seed is shown so a deal can be reproduced.

**State and actions.** The whole game is one JSON-serialisable `GameState`.
`applyAction(state, action)` is pure: it returns a new state and never mutates
its input (a test deep-freezes every state to check this). There are five actions:
`startHand`, `discard`, `kong`, `selfDrawWin`, and `claim` (pass / win / pung /
kong / chow). `legalActions(state, seat)` lists what a seat may do, and
`pendingSeats(state)` says whose input the game is waiting for.

**Reproducibility.** The game seed derives a seed for each hand, and each hand's
seed determines its wall. A game is reproduced exactly by `replay(createGame(...),
actions)`. A single hand is reproduced by `{ type: 'startHand', seed }` using its
recorded seed.

**Multiplayer-ready.** Nothing in the engine touches the network or the browser.
A server can hold the authoritative `GameState` and send each client only
`getPlayerView(state, seat)`, which hides the wall, other players' concealed tiles
and drawn tiles, and other seats' claim options.

### Tile notation

Used in tests and debugging: `123m` Characters, `456p` Dots, `789s` Bamboo,
`E S W N` winds, `C F P` dragons (中 Red / 發 Green / 白 White; `1z`-`7z` also
work), `1f`-`4f` flowers, `1x`-`4x` seasons. Example: `parseKinds('123m 55p EEE C')`.

## Rule choices

Hong Kong tables vary. These are the defaults (the most common convention as far
as I know). Items marked *setting* can be changed in `Settings`.

**Wall and deal**
- 144 tiles. The dealer gets 14 tiles and everyone else 13. Flowers and seasons
  are set aside at once and replaced from the back of the wall, dealer first,
  chaining if a replacement is also a bonus tile.
- Play continues until the wall is empty. *Setting:* `reservedTiles` (default 0)
  leaves a dead wall.

**Claims**
- Priority is win > pung/kong > chow. Chow is allowed only from the player
  immediately before you.
- If several players win on the same discard, the first in turn order after the
  discarder wins ("head bump", 截糊). *Setting:* `multipleWinners` lets all of them win.
- The final discard of the hand can only be claimed for a win.
- Passing on a winning discard doesn't stop you winning on a later discard
  (there's no "furiten").
- You can't declare a self-drawn win right after claiming a discard. Claim it as
  a win instead.

**Kongs**
- Concealed kong, exposed kong from a discard, or promoting an exposed pung, all
  on your own turn (including right after claiming). Each kong draws a
  replacement from the back. No kong is allowed if no replacement tile is left.
- Only a promoted kong can be robbed (搶槓). A concealed kong can't be robbed, not
  even for Thirteen Orphans.
- A flower drawn as a kong replacement is replaced again. A win on that tile still
  counts as a win on the kong replacement.

**Special wins** (recorded in each win's `WinContext`)
- Heavenly hand (天糊): the dealer wins on the dealt hand.
- Earthly hand (地糊): a non-dealer wins on the dealer's first discard, with no
  kong declared before it.
- Kong replacement (槓上開花), and two kongs in a row (槓上槓).
- Robbing the kong, last tile of the wall (海底撈月), win on the final discard
  (河底撈魚), win on a flower replacement (花上自摸).

**Winning shapes**
- Four sets (pung / kong / chow) plus a pair, or Thirteen Orphans (which must be
  fully concealed). Seven Pairs isn't a winning hand in Old Style.
- A win needs at least `minFaan` faan (*setting*, default 3), counting every
  item, flowers included. Hands below the minimum aren't offered as a claim and
  can't be declared.

**Dealer and rounds**
- The dealer keeps the deal after winning or after a drawn hand. *Setting:*
  `dealerKeepsOnDraw`. Otherwise the deal passes to the right.
- The prevailing wind advances once every player has dealt. A full game is four
  winds. *Setting:* `rounds` (1-4).

## Faan table

Every winning hand is scored for each way it can be split into sets, and the
best split counts. A win records the full breakdown (`WinRecord.score.items`).

**Limit hands** are worth exactly the faan cap (*setting* `faanCap`, default 10)
and score nothing else. If a hand qualifies for several, one is shown.

| Hand | | Condition |
|---|---|---|
| Heavenly Hand | 天糊 | Dealer wins with the dealt hand |
| Earthly Hand | 地糊 | Non-dealer wins on the dealer's first discard |
| Thirteen Orphans | 十三么 | One of each terminal and honour plus one duplicate (concealed) |
| Nine Gates | 九子連環 | 1112345678999 of one suit plus any tile of it, fully concealed |
| All Kongs | 十八羅漢 | Four kongs and a pair |
| Great Winds | 大四喜 | Pungs of all four winds |
| All Honours | 字一色 | Only winds and dragons |
| All Terminals | 清么九 | Only 1s and 9s |
| Great Dragons | 大三元 | Pungs of all three dragons |
| Small Winds | 小四喜 | Pungs of three winds, pair of the fourth |
| Self-Drawn Concealed Pungs | 坎坎糊 | Four concealed pungs/kongs, self-drawn |

**Other hands** add up the items below. A total at or above the cap is paid as
the cap and shown as a limit.

| Item | | Faan | Notes |
|---|---|---|---|
| Common Hand | 平糊 | 1 | Four chows; any pair; flowers allowed |
| All Pungs | 對對糊 | 3 | |
| Mixed One Suit | 混一色 | 3 | One suit plus honours |
| Pure One Suit | 清一色 | 7 | |
| Mixed Orphans | 花么九 | 1 | Only terminals and honours; stacks with All Pungs |
| Small Dragons | 小三元 | 5 | Two dragon pungs plus a dragon pair; includes those two pungs |
| Dragon Pung | 三元牌 | 1 each | |
| Seat Wind / Prevailing Wind | 門風 / 圈風 | 1 each | Both if they're the same wind (2) |
| No Flowers | 無花 | 1 | No flowers or seasons |
| Own Flower / Own Season | 正花 | 1 each | Number matching your seat (East = 1) |
| All Four Flowers / Seasons | 一台花 | 2 each | Replaces Own Flower / Own Season for that set |
| Self-Drawn | 自摸 | 1 | |
| Concealed Hand | 門前清 | 1 | No exposed melds; concealed kongs OK; stacks with Self-Drawn |
| Robbing the Kong | 搶槓 | 1 | |
| Win on Kong Replacement | 槓上開花 | 1 | On top of Self-Drawn (2 together) |
| Win on Double Kong | 槓上槓 | 8 | Replaces Self-Drawn and Kong Replacement |
| Win on Flower Replacement | 花上自摸 | 1 | Not added if it's also a kong replacement |
| Last Tile | 海底撈月 | 1 | Last tile of the wall, or the final discard |

### Scoring choices

The table mostly follows the
[Wikipedia HK scoring rules](https://en.wikipedia.org/wiki/Hong_Kong_mahjong_scoring_rules),
with these differences or decisions:
- Great Dragons and Small Winds are limit hands here, as on many HK tables.
  Wikipedia gives them 8 and 6 faan.
- Self-Drawn Concealed Pungs requires a self-draw. Four concealed pungs won on a
  discard score normally (All Pungs + Concealed Hand + ...).
- Seven Pairs isn't a hand in Old Style.
- Not implemented: instant wins from collecting seven or eight bonus tiles, and
  responsibility payments (包, e.g. for feeding the third dragon pung). These vary
  most between tables and could be added as settings.

## Payouts

Faan converts to points (*setting* `payoutScheme`):

| Faan | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Half spicy (default) | 1 | 2 | 4 | 8 | 16 | 24 | 32 | 48 | 64 | 96 | 128 | 192 | 256 | 384 |
| Full spicy | 1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 512 | 1024 | 2048 | 4096 | 8192 |

Who pays:
- **Self-drawn:** each of the other three pays half the table value, so the
  winner collects 1.5×.
- **Discard win, `discarderPaysAll` (default):** the discarder pays the full
  table value.
- **Discard win, `discarderPaysHalf`:** the discarder pays half and the other two
  a quarter each.
- **Robbing the kong:** settled like a discard by the player who declared the kong.
- **Multiple winners:** the discarder pays each winner separately.

The dealer neither pays nor receives extra. Scores are in table points, start at
`startingPoints` (default 0) and can go negative.
