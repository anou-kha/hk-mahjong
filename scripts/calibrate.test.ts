/**
 * Calibrate the Hard bot's danger model from self-play (development tool).
 * At every discard decision, for each opponent, records what the decider could
 * see (turn, exposed melds, tile category) against the truth (is the opponent
 * ready, and which tiles would let them win on a discard).
 */
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import {
  applyAction,
  assessThreats,
  countTiles,
  createBot,
  createGame,
  createRng,
  deriveSeed,
  getPlayerView,
  isHonor,
  kindOf,
  pendingSeats,
  rankOf,
  scoreHand,
  shanten,
  visibleCounts,
  waitingKinds,
  type GameState,
  type WinContext,
} from '../src/engine';

const GAMES = Number(process.env.GAMES ?? 40);

type Bucket = { n: number; hit: number };
const inc = (m: Map<string, Bucket>, key: string, hit: boolean) => {
  const b = m.get(key) ?? { n: 0, hit: 0 };
  b.n++;
  if (hit) b.hit++;
  m.set(key, b);
};

it('calibrate', () => {
  const tenpai = new Map<string, Bucket>();
  const waits = new Map<string, Bucket>();
  for (let g = 0; g < GAMES; g++) {
    const kinds = (process.env.BOTS ?? 'medium,medium,hard,easy').split(',') as ('easy' | 'medium' | 'hard')[];
    const bots = kinds.map((k) => createBot(k));
    let s: GameState = createGame({ seed: deriveSeed(555, g), settings: { rounds: 1 } });
    for (let n = 0; s.phase !== 'gameOver' && n < 100000; n++) {
      if (s.phase === 'betweenHands') {
        s = applyAction(s, { type: 'startHand' });
        continue;
      }
      const seat = pendingSeats(s)[0];
      const view = getPlayerView(s, seat);
      const step = s.hand!.step;
      if (step.type === 'discard' && step.seat === seat) {
        const visible = visibleCounts(view);
        const threats = assessThreats(view);
        for (const t of threats) {
          const p = s.hand!.players[t.seat];
          const opp = view.players[t.seat];
          const counts = countTiles(p.concealed);
          const ready = shanten(counts, p.melds.length) === 0;
          // Which kinds would actually let them win off a discard (min faan included)?
          const winners = new Set<number>();
          if (ready) {
            for (const w of waitingKinds(counts, p.melds.length)) {
              const ctx: WinContext = {
                seat: t.seat, seatWind: opp.seatWind, prevailingWind: view.prevailingWind, isDealer: false,
                selfDrawn: false, discarder: seat, winningTile: w * 4, kongReplacement: false,
                doubleKongReplacement: false, bonusReplacement: false, robbingKong: false,
                lastTileDraw: false, lastTileDiscard: false, heavenly: false, earthly: false,
              };
              const sc = scoreHand({ concealed: [...p.concealed, w * 4], melds: p.melds, bonus: p.bonus, context: ctx }, s.settings);
              if (sc && sc.faan >= s.settings.minFaan) winners.add(w);
            }
          }
          const exposed = opp.melds.filter((m) => !m.concealed).length;
          const turn = Math.min(Math.floor(opp.discards.length / 3) * 3, 18);
          inc(tenpai, `turn ${String(turn).padStart(2)}+ melds ${exposed}`, winners.size > 0);
          if (!winners.size) continue;
          // Wait rates by category, for the tiles the decider holds.
          for (const tile of new Set(view.players[seat].concealed!.map(kindOf))) {
            const unseen = 4 - visible[tile];
            let cat: string;
            if (isHonor(tile)) cat = `honour, ${unseen} unseen`;
            else {
              const r = rankOf(tile);
              cat = r === 1 || r === 9 ? 'terminal' : r === 2 || r === 8 ? '2/8' : '3-7';
            }
            const hit = winners.has(tile);
            inc(waits, cat, hit);
            if (t.passed.has(tile)) inc(waits, 'passed since their turn', hit);
            if (t.ownDiscards.has(tile)) inc(waits, 'in their own discards', hit);
            if (t.flushSuit >= 0) inc(waits, isHonor(tile) || Math.floor(tile / 9) === t.flushSuit ? 'flush read: in suit/honour' : 'flush read: other suit', hit);
            if (t.hotHonours.has(tile)) inc(waits, 'hot honour', hit);
          }
        }
      }
      const a = bots[seat].chooseAction(view, { rng: createRng(deriveSeed(g, n)) });
      s = applyAction(s, a);
    }
  }
  const table = (m: Map<string, Bucket>) =>
    [...m.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, b]) => `${k.padEnd(30)} ${(b.hit / b.n).toFixed(3)}  (n=${b.n})`)
      .join('\n');
  writeFileSync(process.env.REPORT!, `P(ready and can win on a discard)\n${table(tenpai)}\n\nP(tile is a winning tile | opponent ready)\n${table(waits)}\n`);
}, 3_600_000);
