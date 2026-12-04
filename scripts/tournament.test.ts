/**
 * Bot strength report. Not part of `npm test` (it takes a while):
 *   npm run bench:bots
 * Optional env: GAMES (per matchup, default 24).
 */
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { HardBot, runMatch, summarise, type BotSpec } from '../src/engine';

const GAMES = Number(process.env.GAMES ?? 24);
const hardNoDefence = () => new HardBot({ defence: false });
const matchups: [string, BotSpec, BotSpec][] = [
  ['easy vs easy', 'easy', 'easy'],
  ['medium vs easy', 'medium', 'easy'],
  ['hard vs easy', 'hard', 'easy'],
  ['hard (no defence) vs easy', hardNoDefence, 'easy'],
  ['hard vs medium', 'hard', 'medium'],
  ['medium vs hard', 'medium', 'hard'],
  ['hard vs hard (no defence)', 'hard', hardNoDefence],
  ['medium vs medium (control)', 'medium', 'medium'],
];

it('bot tournament', () => {
  const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
  const rows = [
    '| Test vs 3x baseline | Pts/hand (test) | Pts/hand (base) | Win (test) | Win (base) | Deal-in (test) | Deal-in (base) | Avg faan (test) | ms/decision (test) |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [name, test, base] of matchups) {
    const r = runMatch(test, base, GAMES, { seed: 99 });
    const t = summarise(r.test);
    const b = summarise(r.baseline);
    rows.push(
      `| ${name} | ${t.pointsPerHand.toFixed(2)} | ${b.pointsPerHand.toFixed(2)} | ${pct(t.winRate)} | ${pct(b.winRate)} | ${pct(t.dealInRate)} | ${pct(b.dealInRate)} | ${t.avgFaan.toFixed(1)} | ${t.msPerDecision.toFixed(2)} |`,
    );
  }
  const report = `Games per matchup: ${GAMES} (East round each)\n\n${rows.join('\n')}\n`;
  writeFileSync(process.env.REPORT ?? 'tournament-report.md', report);
  process.stdout.write('\n' + report);
}, 3_600_000);
