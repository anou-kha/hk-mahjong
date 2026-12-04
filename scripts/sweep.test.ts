/** Parameter sweep for the Hard bot (development tool). */
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { HardBot, runMatch, summarise, type BotSpec, type HardOptions } from '../src/engine';

const GAMES = Number(process.env.GAMES ?? 16);
// A variant of {"bot":"medium"} or {"bot":"easy"} runs that bot instead, as a control.
const variants: [string, HardOptions & { bot?: 'medium' | 'easy' }][] = JSON.parse(process.env.VARIANTS ?? '[["default",{}]]');

it('sweep', () => {
  const rows = [
    '| Variant | vs easy pts/hand | win | deal-in | vs medium pts/hand | win | deal-in |',
    '|---|---|---|---|---|---|---|',
  ];
  const p = (x: number) => (100 * x).toFixed(1) + '%';
  for (const [name, opts] of variants) {
    const spec: BotSpec = opts.bot ?? (() => new HardBot(opts));
    const seed = Number(process.env.SEED ?? 7);
    const e = summarise(runMatch(spec, 'easy', GAMES, { seed }).test);
    const m = summarise(runMatch(spec, 'medium', GAMES, { seed }).test);
    rows.push(
      `| ${name} | ${e.pointsPerHand.toFixed(2)} | ${p(e.winRate)} | ${p(e.dealInRate)} | ${m.pointsPerHand.toFixed(2)} | ${p(m.winRate)} | ${p(m.dealInRate)} |`,
    );
  }
  writeFileSync(process.env.REPORT!, rows.join('\n') + '\n');
}, 3_600_000);
