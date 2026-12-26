import type { CSSProperties } from 'react';
import { DIFFICULTIES, type DifficultyId } from '../../game/difficulty';
import type { TranslationKey } from '../../i18n';
import { getLanguage } from '../../i18n/languages';
import { Button, FullscreenButton, MiniPlayer } from '../components/Controls';
import { DruidEmblem, GlobeIcon } from '../components/Icons';
import { useApp, useT, useUi } from '../context';

export const DIFFICULTY_KEYS: Record<DifficultyId, [TranslationKey, TranslationKey]> = {
  story: ['diffStory', 'diffStoryHint'],
  classic: ['diffClassic', 'diffClassicHint'],
  veteran: ['diffVeteran', 'diffVeteranHint'],
  nightmare: ['diffNightmare', 'diffNightmareHint'],
};

export function DifficultyPicker() {
  const app = useApp();
  const t = useT();
  const selected = useUi((s) => s.settings.difficulty);
  const color = DIFFICULTIES.find((d) => d.id === selected)!.color;
  return (
    <div className="difficulty" style={{ '--accent': color } as CSSProperties}>
      <span className="label">{t('difficulty')}</span>
      <div className="segmented" role="radiogroup" aria-label={t('difficulty')}>
        {DIFFICULTIES.map((preset) => (
          <Button
            key={preset.id}
            role="radio"
            aria-checked={preset.id === selected}
            className={preset.id === selected ? 'segment active' : 'segment'}
            onClick={() => app.setDifficulty(preset.id)}
          >
            {t(DIFFICULTY_KEYS[preset.id][0])}
          </Button>
        ))}
      </div>
      <p className="difficulty-hint">{t(DIFFICULTY_KEYS[selected][1])}</p>
    </div>
  );
}

export function MainMenu() {
  const app = useApp();
  const t = useT();
  const hasSave = useUi((s) => s.hasSave);
  const unlocked = useUi((s) => s.music.unlocked);
  const language = useUi((s) => s.settings.language);
  return (
    <section className="menu">
      <div className="corner-buttons">
        <Button className="language-button" aria-label={t('language')} onClick={() => app.setOverlay('settings', 'language')}>
          <GlobeIcon />
          <span>{getLanguage(language).name}</span>
        </Button>
        <FullscreenButton />
      </div>
      <div className="menu-column">
        <header className="brand">
          <DruidEmblem className="brand-emblem" />
          <h1 dir="ltr">
            <span>Deck of</span> Creation
          </h1>
          <p>{t('subtitle')}</p>
        </header>
        <nav className="menu-buttons">
          {hasSave && (
            <Button variant="primary" onClick={() => app.continueGame()}>
              {t('continue')}
            </Button>
          )}
          <Button variant={hasSave ? 'normal' : 'primary'} onClick={() => app.newGame()}>
            {t('newGame')}
          </Button>
          <Button onClick={() => app.openChapters()}>{t('chapterSelect')}</Button>
          <Button onClick={() => app.setOverlay('settings', 'graphics')}>{t('settings')}</Button>
        </nav>
        <DifficultyPicker />
        <div className="menu-foot">
          <MiniPlayer />
          {!unlocked && <p className="sound-hint">{t('soundHint')}</p>}
        </div>
      </div>
    </section>
  );
}
