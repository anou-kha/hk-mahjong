import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { AppConfig } from '../app/config';
import { GameSession, HUMAN_SEAT, type SessionOptions } from '../app/session';
import { gameRecord, handRecord, recordGame, recordHand } from '../app/stats';
import { clearGame, loadConfig, loadGame, saveConfig, saveGame, type SavedGame } from '../app/storage';
import { GameScreen } from './game/GameScreen';
import { Home } from './screens/Home';
import { SettingsScreen } from './screens/Settings';
import { StatsScreen } from './screens/Stats';
import { GuideScreen } from './screens/Guide';
import { HoverMatch } from './tiles/HoverMatch';
import { Landscape } from './art/Landscape';
import { TileLabelContext } from './tiles/Tile';
import { applyMotionSettings, currentMotion, MotionContext, type MotionSettings } from './motion/motion';
import { loadRidiculous } from './fx/lazyRidiculous';
import { sound } from './sound/sound';

type Screen = 'home' | 'settings' | 'game' | 'stats' | 'guide';

/** Persist the game and record practice stats as hands and games finish. */
function sessionOptions(difficulty: AppConfig['difficulty']): SessionOptions {
  return {
    persist: (g: SavedGame) => saveGame(g),
    onHandEnd: (state, review) => recordHand(handRecord(state, HUMAN_SEAT, difficulty, review)),
    onGameEnd: (state) => recordGame(gameRecord(state, HUMAN_SEAT, difficulty)),
  };
}

export function App() {
  const [config, setConfig] = useState<AppConfig>(loadConfig);
  const [screen, setScreen] = useState<Screen>('home');
  const [session, setSession] = useState<GameSession | null>(null);
  const saved = screen === 'home' ? loadGame() : null;

  // Apply the colour theme ("system" leaves it to the OS via prefers-color-scheme).
  useEffect(() => {
    const root = document.documentElement;
    if (config.theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = config.theme;
  }, [config.theme]);

  useEffect(() => sound.configure(config.sound, config.volume), [config.sound, config.volume]);

  const toggleSound = () => {
    const next = { ...config, sound: !config.sound };
    setConfig(next);
    saveConfig(next);
  };

  const motion = useMemo<MotionSettings>(
    () => ({ level: config.animationLevel, ridiculous: config.ridiculous, short: config.shortAnimations }),
    [config.animationLevel, config.ridiculous, config.shortAnimations],
  );
  useLayoutEffect(() => applyMotionSettings(motion), [motion]);
  // Ridiculous Mode's effects are a separate download: fetch them while the
  // player is still on the menu.
  useEffect(() => {
    if (currentMotion().ridiculous) loadRidiculous().catch(() => {});
  }, [motion]);

  const start = (next: GameSession) => {
    session?.dispose();
    setSession(next);
    setScreen('game');
  };

  const newGame = () => {
    const inProgress = loadGame();
    if (inProgress && inProgress.state.phase !== 'gameOver' && inProgress.state.handNumber > 1) {
      if (!window.confirm('Start a new game? The current game will be lost.')) return;
    }
    clearGame();
    const s = GameSession.newGame(config, undefined, sessionOptions(config.difficulty));
    s.nextHand();
    start(s);
  };

  const resume = () => {
    const g = loadGame();
    if (!g) return;
    // Keep the saved game's rules and opponents; take play preferences from the current config.
    const merged: AppConfig = { ...config, settings: g.config.settings, difficulty: g.config.difficulty };
    start(GameSession.restore({ ...g, config: merged }, sessionOptions(merged.difficulty)));
  };

  const toMenu = () => {
    session?.dispose();
    setSession(null);
    setScreen('home');
  };

  return (
    <MotionContext.Provider value={motion}>
    <TileLabelContext.Provider value={config.showLabels}>
      <Landscape />
      <HoverMatch enabled={config.highlightMatches} />
      {screen === 'home' && (
        <Home
          config={config}
          saved={saved}
          onNewGame={newGame}
          onResume={resume}
          onSettings={() => setScreen('settings')}
          onStats={() => setScreen('stats')}
          onGuide={() => setScreen('guide')}
        />
      )}
      {screen === 'guide' && <GuideScreen settings={config.settings} onBack={() => setScreen('home')} />}
      {screen === 'stats' && <StatsScreen onBack={() => setScreen('home')} />}
      {screen === 'settings' && (
        <SettingsScreen
          config={config}
          onCancel={() => setScreen('home')}
          onSave={(c) => {
            setConfig(c);
            saveConfig(c);
            setScreen('home');
          }}
        />
      )}
      {screen === 'game' && session && <GameScreen
          key={session.getSnapshot().state.seed}
          session={session}
          onMenu={toMenu}
          onNewGame={newGame}
          onStats={() => {
            toMenu();
            setScreen('stats');
          }}
          soundOn={config.sound}
          onToggleSound={toggleSound}
        />}
    </TileLabelContext.Provider>
    </MotionContext.Provider>
  );
}
