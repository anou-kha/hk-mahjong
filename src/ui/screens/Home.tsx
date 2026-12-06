import { DIFFICULTIES } from '../../engine';
import type { AppConfig } from '../../app/config';
import type { SavedGame } from '../../app/storage';
import { Tile } from '../tiles/Tile';

interface HomeProps {
  config: AppConfig;
  saved: SavedGame | null;
  onNewGame: () => void;
  onResume: () => void;
  onSettings: () => void;
  onStats: () => void;
  onGuide: () => void;
}

export function Home({ config, saved, onNewGame, onResume, onSettings, onStats, onGuide }: HomeProps) {
  const s = config.settings;
  const difficulty = DIFFICULTIES.find((d) => d.id === config.difficulty)!;
  const canResume = saved && saved.state.phase !== 'gameOver';
  return (
    <div className="screen">
      <div className="card home">
        {/* 香港麻雀: Hong Kong mahjong, as a red seal. */}
        <div className="home-seal zh-display" lang="zh-Hant" aria-hidden="true">
          {[...'香港麻雀'].map((ch) => (
            <span key={ch}>{ch}</span>
          ))}
        </div>
        <div className="home-tiles" aria-hidden="true">
          {[31, 32, 33, 27].map((k) => (
            <Tile key={k} kind={k} size="lg" />
          ))}
        </div>
        <h1 className="gold-text">HK Mahjong</h1>
        <p className="home-sub">Hong Kong Old Style practice table</p>
        <div className="gold-rule" aria-hidden="true" />
        <div className="home-buttons">
          {canResume && (
            <button className="btn primary big" onClick={onResume}>
              Resume game
              <span className="small">
                Hand {saved.state.handNumber} · you {saved.state.players[0].score >= 0 ? '+' : ''}
                {saved.state.players[0].score}
              </span>
            </button>
          )}
          <button className={`btn big${canResume ? '' : ' primary'}`} onClick={onNewGame}>
            New game
          </button>
          <div className="home-secondary">
            <button className="btn ghost" onClick={onStats}>
              Stats
            </button>
            <button className="btn ghost" onClick={onGuide}>
              Scoring guide
            </button>
            <button className="btn ghost" onClick={onSettings}>
              Settings
            </button>
          </div>
        </div>
        <ul className="rule-chips">
          <li>{difficulty.label} bots</li>
          <li>Min {s.minFaan} faan</li>
          <li>Cap {s.faanCap}</li>
          <li>{s.payoutScheme === 'halfSpicy' ? 'Half spicy' : 'Full spicy'}</li>
          <li>{s.rounds === 4 ? 'Full game' : s.rounds === 1 ? 'East round' : `${s.rounds} rounds`}</li>
        </ul>
      </div>
    </div>
  );
}
