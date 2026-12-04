/**
 * Hint audit (development tool): plays real games and, at every decision for
 * seat 0, checks each hint's claims against independently recomputed facts.
 *   GAMES=20 npx vitest run --config vitest.bench.config.ts scripts/audit-hints.test.ts
 */
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import {
  applyAction,
  claimAdvice,
  createBot,
  createGame,
  createRng,
  deriveSeed,
  discardHint,
  formatKinds,
  getPlayerView,
  judgeDiscard,
  kindName,
  kindOf,
  pendingSeats,
  scoreHand,
  shanten,
  type Action,
  type GameState,
  type Meld,
  type PlayerView,
  type TileId,
  type WinContext,
} from '../src/engine';

const GAMES = Number(process.env.GAMES ?? 20);
const ME = 0;

// ---------------------------------------------------------------------------
// Independent facts (only shanten() and scoreHand() from the engine).

function countsOf(view: PlayerView): number[] {
  const c = new Array(34).fill(0);
  for (const t of view.players[ME].concealed!) c[kindOf(t)]++;
  return c;
}

function visibleOf(view: PlayerView): number[] {
  const v = new Array(34).fill(0);
  const add = (t: TileId) => {
    const k = kindOf(t);
    if (k < 34) v[k]++;
  };
  view.players[ME].concealed!.forEach(add);
  for (const p of view.players) {
    p.melds.forEach((m) => m.tiles.forEach(add));
    p.discards.filter((d) => d.claimedBy === undefined).forEach((d) => add(d.tile));
  }
  return v;
}

function faanOf(view: PlayerView, counts: number[], melds: Meld[], w: number, selfDrawn: boolean): number {
  const ids: number[] = [];
  const c = counts.slice();
  c[w]++;
  for (let k = 0; k < 34; k++) for (let j = 0; j < c[k]; j++) ids.push(k * 4 + j);
  const me = view.players[ME];
  const ctx: WinContext = {
    seat: ME, seatWind: me.seatWind, prevailingWind: view.prevailingWind, isDealer: view.dealer === ME,
    selfDrawn, discarder: selfDrawn ? null : 1, winningTile: w * 4, kongReplacement: false, doubleKongReplacement: false,
    bonusReplacement: false, robbingKong: false, lastTileDraw: false, lastTileDiscard: false, heavenly: false, earthly: false,
  };
  return scoreHand({ concealed: ids, melds, bonus: me.bonus, context: ctx }, view.settings)?.faan ?? -1;
}

interface Facts {
  shanten: number; // effective: a ready hand that can't win counts as 1
  raw: number;
  accepting: number;
  waits: { kind: number; unseen: number; self: number; discard: number }[];
}

/** Facts about the hand of 3n+1 tiles `counts` (after a discard). */
function facts(view: PlayerView, counts: number[], melds: Meld[], visible: number[]): Facts {
  const m = melds.length;
  const s = shanten(counts, m);
  const unseen = (k: number) => 4 - visible[k];
  if (s === 0) {
    const waits: Facts['waits'] = [];
    for (let w = 0; w < 34; w++) {
      if (unseen(w) <= 0) continue;
      const c = counts.slice();
      c[w]++;
      if (shanten(c, m) === -1) waits.push({ kind: w, unseen: unseen(w), self: faanOf(view, counts, melds, w, true), discard: faanOf(view, counts, melds, w, false) });
    }
    const live = waits.filter((x) => x.self >= view.settings.minFaan);
    return { shanten: live.length ? 0 : 1, raw: 0, accepting: live.reduce((n, x) => n + x.unseen, 0), waits: live };
  }
  let acc = 0;
  for (let k = 0; k < 34; k++) {
    if (unseen(k) <= 0) continue;
    const c = counts.slice();
    c[k]++;
    if (shanten(c, m) < s) acc += unseen(k);
  }
  return { shanten: s, raw: s, accepting: acc, waits: [] };
}

// ---------------------------------------------------------------------------

type Finding = { check: string; detail: string };
const findings: Finding[] = [];
const counts: Record<string, number> = {};
const tally = (check: string) => (counts[check] = (counts[check] ?? 0) + 1);
const fail = (check: string, view: PlayerView, detail: string) =>
  findings.push({ check, detail: `${detail}  | hand ${formatKinds(view.players[ME].concealed!.map(kindOf))} melds ${view.players[ME].melds.length}` });

function auditDiscard(view: PlayerView) {
  const hint = discardHint(view);
  const c = countsOf(view);
  const vis = visibleOf(view);
  const melds = view.players[ME].melds;
  tally('discard positions');

  if (hint.options[0].kind !== hint.best.kind) fail('best is first option', view, '');
  if (!hint.headline.includes(kindName(hint.best.kind))) fail('headline names the best tile', view, hint.headline);

  for (const o of hint.options) {
    const after = c.slice();
    after[o.kind]--;
    const f = facts(view, after, melds, vis);
    tally('option numbers');
    if (o.shanten !== f.shanten) fail('tiles from ready', view, `discard ${kindName(o.kind)}: hint ${o.shanten}, actual ${f.shanten} (raw ${f.raw})`);
    if (o.accepting !== f.accepting) fail('useful tiles', view, `discard ${kindName(o.kind)}: hint ${o.accepting}, actual ${f.accepting} (shanten ${f.shanten}, raw ${f.raw})`);
    if (f.raw === 0 && f.shanten === 1 && !o.deadReady) fail('dead ready hand flagged', view, `discard ${kindName(o.kind)}: ready but no wait reaches the minimum, and the hint doesn't say so`);
  }

  const text = hint.details.join(' ');
  const best = c.slice();
  best[hint.best.kind]--;
  const bf = facts(view, best, melds, vis);
  if (!hint.fold && bf.shanten === 0) {
    tally('ready explanations');
    const names = bf.waits.map((w) => kindName(w.kind));
    if (bf.waits.length <= 3 && !names.every((n) => text.includes(n))) fail('ready: waits listed', view, `${text} | actual waits ${names.join(', ')}`);
    const allDiscard = bf.waits.every((w) => w.discard >= view.settings.minFaan);
    if (text.includes("anyone's discard") !== allDiscard) fail('ready: discard-win claim', view, `${text} | waits ${JSON.stringify(bf.waits)}`);
    const m = text.match(/Worth ([\d/]+) faan/);
    if (m) {
      const stated = m[1].split('/').map(Number);
      const actual = [...new Set(bf.waits.map((w) => (w.discard >= view.settings.minFaan ? w.discard : w.self)))].sort((a, b) => a - b);
      if (stated.join() !== actual.join()) fail('ready: faan stated', view, `stated ${stated} actual ${actual}`);
    }
  }

  if (hint.fold) {
    tally('fold explanations');
    const m = text.match(/^(.*?) is safe because (.*)\.$/m) ?? text.match(/(\S+ \S+) is safe because ([^.]*)\./);
    const why = m?.[2] ?? '';
    // Find the named threat: the first detail starts with their name.
    const threatName = hint.details[0].split(' (')[0].split(' may ')[0];
    const t = view.players.find((p) => p.name === threatName);
    if (!t) fail('fold: threat named', view, hint.details[0]);
    else if (why.startsWith('they discarded it themselves') && !t.discards.some((d) => kindOf(d.tile) === hint.best.kind)) {
      fail('fold: "they discarded it" is true', view, `${threatName} never discarded ${kindName(hint.best.kind)}`);
    } else if (why.startsWith('it was discarded since their last turn')) {
      // Independently: discarded by someone after the threat's last discard/claim.
      let ok = false;
      for (let i = view.log.length - 1; i >= 0; i--) {
        const e = view.log[i];
        if ((e.type === 'discard' || e.type === 'claim') && e.seat === t.seat) break;
        if (e.type === 'discard' && kindOf(e.tile) === hint.best.kind) ok = true;
      }
      if (!ok) fail('fold: "discarded since their last turn" is true', view, kindName(hint.best.kind));
    } else if (why.startsWith('the other copies are already visible') && 4 - vis[hint.best.kind] > 1) {
      fail('fold: "other copies visible" is true', view, `${kindName(hint.best.kind)} has ${4 - vis[hint.best.kind]} unseen`);
    }
  } else {
    // A visibly better option (closer to ready, or clearly more useful tiles)
    // must come with an explanation.
    const b = hint.best;
    const better = hint.options.find(
      (o) => o.shanten < b.shanten || (o.shanten === b.shanten && o.accepting >= b.accepting + 4 && o.accepting > b.accepting * 1.15),
    );
    tally('recommendations explained');
    if (better && !/would leave more (useful|winning) tiles|would get you closer to ready/.test(text)) {
      fail('unexplained recommendation', view, `recommends ${kindName(b.kind)} (${b.shanten} from ready, ${b.accepting} useful) over ${kindName(better.kind)} (${better.shanten}, ${better.accepting}) | "${text}"`);
    }
  }

  // Review verdict numbers for every option.
  for (const o of hint.options) {
    const v = judgeDiscard(view, o.tile);
    tally('verdicts');
    const back = v.reason.match(/leaves you (.*?), while .* kept you (.*)\./);
    if (back && !(v.chosen.shanten > v.recommended.shanten)) fail('verdict: goes backwards', view, v.reason);
    const fewer = v.reason.match(/: (\d+) left, versus (\d+)/);
    if (fewer && (+fewer[1] !== v.chosen.accepting || +fewer[2] !== v.recommended.accepting)) fail('verdict: fewer numbers', view, v.reason);
  }
}

/** Respond to the open claim window: `mine` for seat 0, pass for everyone else. */
function resolveWith(s: GameState, mine: Action): GameState {
  for (const seat of pendingSeats(s)) {
    s = applyAction(s, seat === ME ? mine : { type: 'claim', seat, decision: { type: 'pass' } });
  }
  return s;
}

function auditClaim(state: GameState, view: PlayerView) {
  const adv = claimAdvice(view);
  const text = adv.details.join(' ');
  tally('claim positions');
  const c = countsOf(view);
  const vis = visibleOf(view);
  const melds = view.players[ME].melds;
  const now = facts(view, c, melds, vis);

  const pass = adv.options.find((o) => o.decision.type === 'pass')!;
  if (pass.shanten !== now.shanten) fail('claim: pass "from ready"', view, `hint ${pass.shanten} actual ${now.shanten}`);

  if (adv.recommended.type === 'win') {
    tally('win claims');
    const after = resolveWith(state, { type: 'claim', seat: ME, decision: { type: 'win' } });
    const w = after.hand!.result?.type === 'win' ? after.hand!.result.wins.find((x) => x.seat === ME) : undefined;
    const stated = adv.options[0].faan;
    if (w && w.score.faan !== stated) {
      fail('claim: win faan', view, `hint "${text}" but the win scored ${w.score.faan} (${w.score.items.map((i) => i.id).join(', ')})`);
    }
    return;
  }

  if (adv.recommended.type === 'pung' || adv.recommended.type === 'chow') {
    tally('claim then-discard');
    const after = resolveWith(state, { type: 'claim', seat: ME, decision: adv.recommended });
    const step = after.hand!.step;
    const m = text.match(/Then discard (.*)\./);
    if (step.type === 'discard' && step.seat === ME && m) {
      const next = discardHint(getPlayerView(after, ME));
      if (kindName(next.best.kind) !== m[1]) fail('claim: then-discard matches the next hint', view, `claim hint says discard ${m[1]}, discard hint then says ${kindName(next.best.kind)}`);
    }
    const ft = text.match(/from (.*?) to (.*?)\./);
    if (ft) {
      // Independent: best effective shanten over discards after the claim.
      const hand = after.hand!.players[ME];
      const cc = new Array(34).fill(0);
      hand.concealed.forEach((t) => cc[kindOf(t)]++);
      let bestS = 99;
      for (let k = 0; k < 34; k++) {
        if (!cc[k]) continue;
        const x = cc.slice();
        x[k]--;
        bestS = Math.min(bestS, facts(getPlayerView(after, ME), x, hand.melds, visibleOf(getPlayerView(after, ME))).shanten);
      }
      const desc = (s: number) => (s === 0 ? 'ready' : s === 1 ? '1 tile from ready' : `${s} tiles from ready`);
      if (ft[1] !== desc(now.shanten) || ft[2] !== desc(bestS)) fail('claim: from/to', view, `"${ft[0]}" actual from ${desc(now.shanten)} to ${desc(bestS)}`);
    }
  }

  if (adv.recommended.type === 'pass' && text.includes("wouldn't bring you closer")) {
    tally('claim pass reasons');
    for (const o of adv.options.filter((o) => o.decision.type !== 'pass')) {
      if (o.shanten < now.shanten) fail('claim: "not closer" is true', view, `${o.label} reaches ${o.shanten} from ${now.shanten}`);
    }
  }
}

it('audit hints', () => {
  for (let g = 0; g < GAMES; g++) {
    const bots = [createBot('medium'), createBot('hard'), createBot('hard'), createBot('hard')];
    let s: GameState = createGame({ seed: deriveSeed(4242, g), settings: { rounds: 1 } });
    for (let n = 0; s.phase !== 'gameOver' && n < 100000; n++) {
      if (s.phase === 'betweenHands') {
        s = applyAction(s, { type: 'startHand' });
        continue;
      }
      const seat = pendingSeats(s)[0];
      const step = s.hand!.step;
      if (pendingSeats(s).includes(ME)) {
        const v = getPlayerView(s, ME);
        if (step.type === 'discard' && step.seat === ME && !v.legal.some((a) => a.type === 'selfDrawWin')) auditDiscard(v);
        if ((step.type === 'claims' || step.type === 'robKong') && v.step?.type !== 'discard' && v.step && 'myOptions' in v.step && v.step.myOptions) {
          auditClaim(s, v);
        }
      }
      const a = bots[seat].chooseAction(getPlayerView(s, seat), { rng: createRng(deriveSeed(g, n)) });
      s = applyAction(s, a);
    }
  }
  const byCheck = new Map<string, Finding[]>();
  for (const f of findings) byCheck.set(f.check, [...(byCheck.get(f.check) ?? []), f]);
  const lines = [`Checks run: ${JSON.stringify(counts)}`, `Findings: ${findings.length}`, ''];
  for (const [check, fs] of byCheck) {
    lines.push(`## ${check} (${fs.length})`);
    for (const f of fs.slice(0, 4)) lines.push(`- ${f.detail}`);
    lines.push('');
  }
  writeFileSync(process.env.REPORT ?? 'hint-audit.md', lines.join('\n'));
}, 3_600_000);
