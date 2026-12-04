import { FAAN_TABLE, faanPoints, parseKinds, type FaanId, type Settings } from '../../engine';
import { formatPoints } from '../format';
import { Tile } from '../tiles/Tile';

/** Example hands in tile notation; spaces separate the groups shown. */
const EXAMPLES: Partial<Record<FaanId, string>> = {
  thirteenOrphans: '19m 19p 19s ESWN CFP P',
  nineGates: '1112345678999m 5m',
  allKongs: '1111m EEEE CCCC 9999p 55s',
  greatWinds: 'EEE SSS WWW NNN 11m',
  allHonours: 'EEE SSS CCC FFF PP',
  allTerminals: '111m 999m 111p 999s 11s',
  greatDragons: 'CCC FFF PPP 123m EE',
  smallWinds: 'EEE SSS WWW NN 123m',
  concealedPungs: '111m 555p 777s EEE NN',
  commonHand: '123m 456p 789s 234s NN',
  allPungs: '111m 555p 777s 999s NN',
  mixedOneSuit: '123m 456m 789m EEE NN',
  pureOneSuit: '123m 345m 567m 789m 99m',
  mixedOrphans: '111m 999p EEE CCC 11s',
  smallDragons: 'CCC FFF PP 123m 456p',
  dragonPung: 'CCC',
  ownFlower: '2f',
  allFlowers: '1234f',
};

const LIMITS: FaanId[] = [
  'thirteenOrphans',
  'nineGates',
  'allKongs',
  'greatWinds',
  'smallWinds',
  'greatDragons',
  'allHonours',
  'allTerminals',
  'concealedPungs',
  'heavenly',
  'earthly',
];
const GROUPS: { title: string; ids: FaanId[] }[] = [
  { title: 'Hand patterns', ids: ['commonHand', 'allPungs', 'mixedOneSuit', 'pureOneSuit', 'mixedOrphans', 'smallDragons'] },
  { title: 'Honour pungs', ids: ['dragonPung', 'seatWind', 'prevailingWind'] },
  { title: 'Flowers and seasons', ids: ['noFlowers', 'ownFlower', 'ownSeason', 'allFlowers', 'allSeasons'] },
  {
    title: 'How you won',
    ids: ['selfDrawn', 'concealedHand', 'robbingKong', 'kongReplacement', 'doubleKongReplacement', 'bonusReplacement', 'lastTile'],
  },
];

function Example({ notation }: { notation: string }) {
  return (
    <span className="example">
      {notation.split(' ').map((group, g) => (
        <span key={g} className="example-group">
          {parseKinds(group).map((k, i) => (
            <Tile key={i} kind={k} size="sm" />
          ))}
        </span>
      ))}
    </span>
  );
}

function Row({ id, value }: { id: FaanId; value: string }) {
  const info = FAAN_TABLE[id];
  const example = EXAMPLES[id];
  return (
    <tr>
      <td>
        <strong>{info.name}</strong> <span className="zh muted">{info.chinese}</span>
        <div className="muted small">{info.description}</div>
        {example && <Example notation={example} />}
      </td>
      <td className="num faan-value">{value}</td>
    </tr>
  );
}

const GLOSSARY: [string, string][] = [
  ['Chow', 'Three in a row in one suit (e.g. 3-4-5 Dots). Only from the player on your left.'],
  ['Pung / Kong', 'Three / four of the same tile. A kong draws a replacement tile from the back of the wall.'],
  ['Pair', 'Two of the same tile; every standard hand has exactly one.'],
  ['Ready', 'One tile away from a complete hand (also called tenpai).'],
  ['Tiles from ready', 'How many more useful tiles you need before you are ready (shanten). 0 = ready.'],
  ['Useful tiles', 'Unseen tiles that would bring your hand closer to ready (or win it, when ready).'],
  ['Self-drawn', 'Winning with a tile you drew from the wall: everyone pays.'],
  ['Deal in', 'Discarding the tile another player wins with: you pay.'],
  ['Head bump', 'If two players can win on one discard, the first in turn order takes it.'],
  ['Limit', 'The maximum a hand can score (the faan cap). Limit hands are worth exactly this.'],
];

export function GuideContent({ settings }: { settings: Settings }) {
  const cap = settings.faanCap;
  const faans = Array.from({ length: cap + 1 }, (_, i) => i).filter((f) => f >= settings.minFaan || f === 0);
  return (
    <div className="guide">
      <section>
        <h2>How a hand scores</h2>
        <p>
          A winning hand is four sets (chow, pung or kong) plus a pair, or Thirteen Orphans. You need at least{' '}
          <strong>{settings.minFaan} faan</strong> to win. Add up every item below that your hand has. Limit hands are worth exactly
          the cap ({cap} faan) and score nothing else, and any hand reaching {cap} is capped there.
        </p>
      </section>

      <section>
        <h2>Limit hands · {cap} faan</h2>
        <table className="guide-table">
          <tbody>
            {LIMITS.map((id) => (
              <Row key={id} id={id} value="Limit" />
            ))}
          </tbody>
        </table>
      </section>

      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2>{g.title}</h2>
          <table className="guide-table">
            <tbody>
              {g.ids.map((id) => (
                <Row key={id} id={id} value={`${FAAN_TABLE[id].faan}`} />
              ))}
            </tbody>
          </table>
        </section>
      ))}

      <section>
        <h2>Payouts</h2>
        <p className="muted small">
          Points for each faan total. On a self-draw each opponent pays half; on a discard win{' '}
          {settings.discardPayment === 'discarderPaysAll' ? 'the discarder pays it all' : 'the discarder pays half and the others a quarter each'}.
        </p>
        <table className="score-table payout-table">
          <thead>
            <tr>
              <th>Faan</th>
              <th className={`num${settings.payoutScheme === 'halfSpicy' ? ' current' : ''}`}>Half spicy</th>
              <th className={`num${settings.payoutScheme === 'fullSpicy' ? ' current' : ''}`}>Full spicy</th>
            </tr>
          </thead>
          <tbody>
            {faans.map((f) => (
              <tr key={f}>
                <td>{f === cap ? `${f} (limit)` : f}</td>
                <td className={`num${settings.payoutScheme === 'halfSpicy' ? ' current' : ''}`}>{formatPoints(faanPoints(f, 'halfSpicy'))}</td>
                <td className={`num${settings.payoutScheme === 'fullSpicy' ? ' current' : ''}`}>{formatPoints(faanPoints(f, 'fullSpicy'))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Words used in hints</h2>
        <dl className="glossary">
          {GLOSSARY.map(([term, def]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{def}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

export function GuideScreen({ settings, onBack }: { settings: Settings; onBack: () => void }) {
  return (
    <div className="screen">
      <div className="card guide-card">
        <header className="stats-header">
          <h1>Scoring guide</h1>
          <button className="btn" onClick={onBack}>
            Back
          </button>
        </header>
        <GuideContent settings={settings} />
      </div>
    </div>
  );
}

export function GuideModal({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal guide-modal" role="dialog" aria-labelledby="guide-title">
        <header className="modal-header">
          <h2 id="guide-title">Scoring guide</h2>
          <button className="btn" onClick={onClose} autoFocus>
            Close
          </button>
        </header>
        <GuideContent settings={settings} />
      </div>
    </div>
  );
}
