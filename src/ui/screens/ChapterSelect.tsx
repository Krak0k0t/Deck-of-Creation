import type { TranslationKey } from '../../i18n';
import { CHAPTERS, REWARDS } from '../../progression/chapters';
import { Button, FullscreenButton } from '../components/Controls';
import { CheckIcon, LockIcon } from '../components/Icons';
import { useApp, useT, useUi } from '../context';

/** Only unlocked chapters reveal a name or description. */
const CHAPTER_TEXT: Record<string, [TranslationKey, TranslationKey]> = {
  '1_1': ['chapter1Name', 'chapter1Desc'],
};

export function ChapterSelect() {
  const app = useApp();
  const t = useT();
  const save = useUi((s) => s.save);
  return (
    <section className="chapters">
      <div className="corner-buttons">
        <FullscreenButton />
      </div>
      <div className="chapters-panel panel">
        <header className="chapters-header">
          <h2>{t('chapterSelect')}</h2>
          <span className="act">{t('actOne')}</span>
        </header>
        <ol className="chapter-grid">
          {CHAPTERS.map((chapter) => {
            const unlocked = chapter.playable && save.unlockedChapters.includes(chapter.id);
            const completed = save.completedChapters.includes(chapter.id);
            const status = completed ? 'completed' : unlocked ? 'available' : 'locked';
            const text = unlocked ? CHAPTER_TEXT[chapter.id] : undefined;
            const rewards = REWARDS.filter((r) => r.chapterId === chapter.id && save.rewards.includes(r.id));
            return (
              <li key={chapter.id}>
                <button
                  type="button"
                  className={`chapter-card ${status}`}
                  disabled={!unlocked}
                  data-chapter={chapter.id}
                  onClick={() => app.startChapter(chapter.id)}
                >
                  <span className="chapter-number">{t('chapterN', { n: chapter.number })}</span>
                  <span className="chapter-name">{text ? t(text[0]) : '· · ·'}</span>
                  {text && <span className="chapter-desc">{t(text[1])}</span>}
                  <span className="chapter-status">
                    {status === 'locked' ? <LockIcon /> : status === 'completed' ? <CheckIcon /> : <span className="dot" />}
                    {t(status)}
                  </span>
                  {rewards.map((reward) => (
                    <span key={reward.id} className="chapter-reward">
                      {reward.nameKey}
                    </span>
                  ))}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="relics">
          <h3>{t('relics')}</h3>
          <p>{save.rewards.length ? save.rewards.join(' · ') : t('noRelics')}</p>
        </div>
        <Button variant="ghost" onClick={() => app.back()}>
          {t('back')}
        </Button>
      </div>
    </section>
  );
}
