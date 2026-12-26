import { useEffect, useState } from 'react';
import type { SettingsTab } from '../../app/AppController';
import type { TranslationKey } from '../../i18n';
import { LANGUAGES } from '../../i18n/languages';
import { ACTIONS, BINDING_SLOTS, canBind, formatCode, mouseCode, type ActionId } from '../../settings/bindings';
import { QUALITY_LEVELS, type QualityLevel } from '../../settings/quality';
import { Button, MiniPlayer, Modal } from '../components/Controls';
import { useApp, useT, useUi } from '../context';

const QUALITY_KEYS: Record<QualityLevel, [TranslationKey, TranslationKey]> = {
  low: ['qLow', 'qLowHint'],
  medium: ['qMedium', 'qMediumHint'],
  high: ['qHigh', 'qHighHint'],
  ultra: ['qUltra', 'qUltraHint'],
};

const TABS: [SettingsTab, TranslationKey][] = [
  ['graphics', 'graphics'],
  ['controls', 'controls'],
  ['audio', 'audio'],
  ['language', 'language'],
];

function GraphicsTab() {
  const app = useApp();
  const t = useT();
  const level = useUi((s) => s.settings.graphics);
  return (
    <div className="quality-grid" role="radiogroup" aria-label={t('graphics')}>
      {QUALITY_LEVELS.map((id, index) => (
        <Button key={id} role="radio" aria-checked={id === level} data-quality={id} className={id === level ? 'quality-card active' : 'quality-card'} onClick={() => app.setGraphics(id)}>
          <span className="quality-pips" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} className={i <= index ? 'on' : ''} />
            ))}
          </span>
          <strong>{t(QUALITY_KEYS[id][0])}</strong>
          <small>{t(QUALITY_KEYS[id][1])}</small>
        </Button>
      ))}
    </div>
  );
}

function useCapture(onCapture: (action: ActionId, slot: number, code: string) => void) {
  const [capture, setCapture] = useState<{ action: ActionId; slot: number } | null>(null);
  useEffect(() => {
    if (!capture) return;
    const stop = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const finish = (code: string | null) => {
      if (code) onCapture(capture.action, capture.slot, code);
      setCapture(null);
    };
    const onKey = (event: KeyboardEvent) => {
      stop(event);
      if (event.code === 'Escape' && capture.action !== 'pause') finish(null);
      else if (canBind(capture.action, event.code)) finish(event.code);
    };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return setCapture(null);
      stop(event);
      // Swallow the click or context menu that follows this press.
      const swallow = (e: Event) => stop(e);
      const types = ['click', 'contextmenu', 'auxclick'] as const;
      for (const type of types) window.addEventListener(type, swallow, { capture: true, once: true });
      window.setTimeout(() => types.forEach((type) => window.removeEventListener(type, swallow, { capture: true })), 400);
      const code = mouseCode(event.button, event.shiftKey);
      finish(canBind(capture.action, code) ? code : null);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  }, [capture, onCapture]);
  return [capture, setCapture] as const;
}

function ControlsTab() {
  const app = useApp();
  const t = useT();
  const bindings = useUi((s) => s.settings.bindings);
  const touch = useUi((s) => s.touch);
  const [capture, setCapture] = useCapture((action, slot, code) => app.bind(action, slot, code));
  const mouseNames = [t('mouseLeft'), t('mouseMiddle'), t('mouseRight')] as const;
  return (
    <div className="controls-tab">
      <p className="hint-text">{touch ? t('touchHelp') : t('rebindHint')}</p>
      <ul className="binding-list">
        {ACTIONS.map((action) => (
          <li key={action}>
            <span>{t(action)}</span>
            <span className="binding-slots" dir="ltr">
              {Array.from({ length: BINDING_SLOTS }, (_, slot) => {
                const waiting = capture?.action === action && capture.slot === slot;
                const code = bindings[action][slot];
                return (
                  <Button key={slot} data-binding={`${action}-${slot}`} className={waiting ? 'key waiting' : 'key'} onClick={() => setCapture({ action, slot })}>
                    {waiting ? t('pressKey') : code ? formatCode(code, mouseNames) : '—'}
                  </Button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
      <Button variant="ghost" onClick={() => app.resetBindings()}>
        {t('restoreDefaults')}
      </Button>
      {!touch && <p className="hint-text">{t('touchHelp')}</p>}
    </div>
  );
}

function AudioTab() {
  const app = useApp();
  const t = useT();
  const settings = useUi((s) => s.settings);
  const rows = [
    ['musicVolume', 'music'],
    ['ambientVolume', 'ambience'],
    ['sfxVolume', 'effects'],
  ] as const;
  return (
    <div className="audio-tab">
      {rows.map(([key, label]) => (
        <label key={key} className="volume-row">
          <span>{t(label)}</span>
          <input className="slider" type="range" min={0} max={1} step={0.01} value={settings[key]} onChange={(e) => app.setVolume(key, Number(e.target.value))} />
          <output>{Math.round(settings[key] * 100)}%</output>
        </label>
      ))}
      <MiniPlayer />
    </div>
  );
}

function LanguageTab() {
  const app = useApp();
  const language = useUi((s) => s.settings.language);
  return (
    <div className="language-grid">
      {LANGUAGES.map((item) => (
        <Button key={item.id} lang={item.htmlLang} data-language={item.id} className={item.id === language ? 'language-option active' : 'language-option'} onClick={() => app.setLanguage(item.id)}>
          {item.name}
        </Button>
      ))}
    </div>
  );
}

export function SettingsModal() {
  const app = useApp();
  const t = useT();
  const tab = useUi((s) => s.settingsTab);
  return (
    <Modal title={t('settings')} onClose={() => app.back()} wide>
      <div className="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <Button key={id} role="tab" aria-selected={tab === id} data-tab={id} className={tab === id ? 'tab active' : 'tab'} onClick={() => app.setOverlay('settings', id)}>
            {t(label)}
          </Button>
        ))}
      </div>
      <div className="tab-content" role="tabpanel">
        {tab === 'graphics' && <GraphicsTab />}
        {tab === 'controls' && <ControlsTab />}
        {tab === 'audio' && <AudioTab />}
        {tab === 'language' && <LanguageTab />}
      </div>
    </Modal>
  );
}
