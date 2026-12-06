import { useState, type ReactNode } from 'react';
import { DIFFICULTIES, type Settings } from '../../engine';
import { quality } from '../fx/quality';
import { sound } from '../sound/sound';
import { DEFAULT_CONFIG, type AppConfig, type BotSpeed } from '../../app/config';

interface SettingsScreenProps {
  config: AppConfig;
  onSave: (config: AppConfig) => void;
  onCancel: () => void;
}

export function SettingsScreen({ config, onSave, onCancel }: SettingsScreenProps) {
  const [draft, setDraft] = useState<AppConfig>(config);
  const set = <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const rule = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setDraft((d) => ({ ...d, settings: { ...d.settings, [key]: value } }));
  const s = draft.settings;

  return (
    <div className="screen">
      <div className="card settings">
        <h1>Settings</h1>
        <p className="muted">Rule changes apply from the next new game.</p>

        <h2>Table rules</h2>
        <Field label="Minimum faan to win" hint="Most Hong Kong tables play 3.">
          <select value={s.minFaan} onChange={(e) => rule('minFaan', +e.target.value)}>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Faan cap (limit)" hint="Limit hands score exactly this.">
          <select value={s.faanCap} onChange={(e) => rule('faanCap', +e.target.value)}>
            {[8, 10, 13].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Payout scheme" hint="Half spicy: doubling slows after 4 faan.">
          <Segmented
            value={s.payoutScheme}
            options={[
              ['halfSpicy', 'Half spicy 半辣'],
              ['fullSpicy', 'Full spicy 全辣'],
            ]}
            onChange={(v) => rule('payoutScheme', v)}
          />
        </Field>
        <Field label="Discard win payment" hint="Self-drawn wins: everyone pays half either way.">
          <Segmented
            value={s.discardPayment}
            options={[
              ['discarderPaysAll', 'Discarder pays all'],
              ['discarderPaysHalf', 'Discarder pays half'],
            ]}
            onChange={(v) => rule('discardPayment', v)}
          />
        </Field>
        <Field label="Game length">
          <Segmented
            value={String(s.rounds)}
            options={[
              ['1', 'East round'],
              ['2', 'East + South'],
              ['4', 'Full game'],
            ]}
            onChange={(v) => rule('rounds', +v as Settings['rounds'])}
          />
        </Field>
        <Check
          label="Several players can win on one discard"
          hint="Off = head bump: the first player in turn order wins."
          checked={s.multipleWinners}
          onChange={(v) => rule('multipleWinners', v)}
        />
        <Check label="Dealer keeps the deal after a drawn hand" checked={s.dealerKeepsOnDraw} onChange={(v) => rule('dealerKeepsOnDraw', v)} />
        <Field label="Dead wall" hint="Tiles left unplayed at the end of the wall.">
          <select value={s.reservedTiles} onChange={(e) => rule('reservedTiles', +e.target.value)}>
            {[0, 14, 16].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'None' : `${n} tiles`}
              </option>
            ))}
          </select>
        </Field>

        <h2>Opponents</h2>
        <div className="difficulty-options">
          {DIFFICULTIES.map((d) => (
            <label key={d.id} className={`option-card${draft.difficulty === d.id ? ' checked' : ''}${d.available ? '' : ' disabled'}`}>
              <input
                type="radio"
                name="difficulty"
                value={d.id}
                checked={draft.difficulty === d.id}
                disabled={!d.available}
                onChange={() => set('difficulty', d.id)}
              />
              <strong>{d.label}</strong>
              <span className="muted small">{d.available ? d.description : 'Coming in the next milestone'}</span>
            </label>
          ))}
        </div>
        <Field label="Bot speed">
          <Segmented
            value={draft.botSpeed}
            options={[
              ['slow', 'Slow'],
              ['normal', 'Normal'],
              ['fast', 'Fast'],
            ]}
            onChange={(v) => set('botSpeed', v as BotSpeed)}
          />
        </Field>

        <h2>Display</h2>
        <Field label="Theme">
          <Segmented
            value={draft.theme}
            options={[
              ['system', 'System'],
              ['light', 'Day'],
              ['dark', 'Night'],
            ]}
            onChange={(v) => set('theme', v)}
          />
        </Field>

        <Field
          label="Animations"
          hint={
            draft.animationLevel === 'off'
              ? 'Nothing moves except the game itself.'
              : draft.animationLevel === 'subtle'
                ? 'Flying tiles, shout-outs and score counters; no celebrations.'
                : 'Everything, including short sequences for wins and drawn hands. Click, tap or press Esc to skip them.'
          }
        >
          <Segmented
            value={draft.animationLevel}
            options={[
              ['off', 'Off'],
              ['subtle', 'Subtle'],
              ['full', 'Full'],
            ]}
            onChange={(v) => set('animationLevel', v)}
          />
        </Field>
        <Check
          label="Ridiculous Mode"
          hint={
            draft.animationLevel === 'full'
              ? 'Dragons, phoenixes and golden lightning for the big moments. Looks only: rules and results are unchanged.'
              : 'Needs animations set to Full.'
          }
          checked={draft.ridiculous}
          disabled={draft.animationLevel !== 'full'}
          onChange={(v) => set('ridiculous', v)}
        />
        <Check
          label="Shorter big animations"
          hint="Play win and drawn-hand sequences at a brisker pace."
          checked={draft.shortAnimations}
          disabled={draft.animationLevel !== 'full'}
          onChange={(v) => set('shortAnimations', v)}
        />
        <p className="muted small settings-note">Animations are always off if your system asks for reduced motion.</p>
        {draft.animationLevel === 'full' && quality.level !== 'high' && (
          <p className="muted small settings-note">Big effects are running with less detail on this device, to keep them smooth.</p>
        )}

        <Check
          label="Sound effects"
          hint="Tile clacks, claim calls and win chimes; with full animations, gongs too (and dragons and thunder in Ridiculous Mode)."
          checked={draft.sound}
          onChange={(v) => set('sound', v)}
        />
        <Field label="Volume">
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={draft.volume}
            disabled={!draft.sound}
            onChange={(e) => set('volume', +e.target.value)}
            onPointerUp={(e) => sound.preview(+e.currentTarget.value)}
            onKeyUp={(e) => sound.preview(+e.currentTarget.value)}
            aria-label="Volume"
          />
        </Field>

        <h2>Play</h2>
        <Field label="Claim timer" hint="Time to decide on Pung / Chow / Win before passing automatically.">
          <select value={draft.claimSeconds} onChange={(e) => set('claimSeconds', +e.target.value)}>
            {[0, 5, 8, 12, 20].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'No timer' : `${n} seconds`}
              </option>
            ))}
          </select>
        </Field>
        <Check label="Show index labels on tiles (1-9, E/S/W/N)" checked={draft.showLabels} onChange={(v) => set('showLabels', v)} />
        <Check
          label="Highlight matching tiles on hover"
          hint="Hover any tile to light up every visible copy of it: hands, melds and discards."
          checked={draft.highlightMatches}
          onChange={(v) => set('highlightMatches', v)}
        />
        <Check
          label="Show the discard hint automatically"
          hint="Otherwise ask for it with the Hint button or H."
          checked={draft.autoHint}
          onChange={(v) => set('autoHint', v)}
        />
        <Field label="Your name">
          <input type="text" value={draft.playerName} maxLength={16} onChange={(e) => set('playerName', e.target.value)} />
        </Field>

        <footer className="settings-footer">
          <button className="btn ghost" onClick={() => setDraft(DEFAULT_CONFIG)}>
            Reset to defaults
          </button>
          <div className="buttons">
            <button className="btn" onClick={onCancel}>
              Cancel
            </button>
            <button className="btn primary" onClick={() => onSave(draft)}>
              Save
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        {hint && <span className="muted small">{hint}</span>}
      </div>
      <div className="field-control">{children}</div>
    </div>
  );
}

function Check({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className={`field check${disabled ? ' disabled' : ''}`}>
      <div className="field-label">
        <span>{label}</span>
        {hint && <span className="muted small">{hint}</span>}
      </div>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}
