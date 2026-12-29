import { Button, MiniPlayer, Modal } from '../components/Controls';
import { useApp, useT } from '../context';

export function PauseMenu() {
  const app = useApp();
  const t = useT();
  return (
    <Modal title={t('paused')} onClose={() => app.resume()}>
      <nav className="menu-buttons">
        <Button variant="primary" data-action="resume" onClick={() => app.resume()}>
          {t('resume')}
        </Button>
        <Button data-action="settings" onClick={() => app.setOverlay('settings', 'graphics')}>
          {t('settings')}
        </Button>
        <Button data-action="chapters" onClick={() => app.setOverlay('confirmChapters')}>
          {t('chapterSelect')}
        </Button>
        <Button data-action="main-menu" onClick={() => app.openMenu()}>
          {t('mainMenu')}
        </Button>
      </nav>
      <MiniPlayer compact />
    </Modal>
  );
}

export function ConfirmDialog({ kind }: { kind: 'newGame' | 'chapters' }) {
  const app = useApp();
  const t = useT();
  return (
    <Modal title={t(kind === 'newGame' ? 'newGame' : 'chapterSelect')}>
      <p className="confirm-text">{t(kind === 'newGame' ? 'confirmNewGame' : 'confirmChapters')}</p>
      <div className="confirm-actions">
        <Button variant="ghost" data-action="cancel" onClick={() => app.back()}>
          {t('cancel')}
        </Button>
        <Button variant="primary" data-action="confirm" onClick={() => (kind === 'newGame' ? app.newGame(true) : app.abandonForChapters())}>
          {t('confirm')}
        </Button>
      </div>
    </Modal>
  );
}

export function OutcomeDialog({ outcome, round }: { outcome: 'victory' | 'defeat'; round: number }) {
  const app = useApp();
  const t = useT();
  const victory = outcome === 'victory';
  return (
    <Modal title={t(victory ? 'victory' : 'defeat')}>
      <p className="confirm-text">{t(victory ? 'victoryDesc' : 'defeatDesc', { n: round })}</p>
      <div className="confirm-actions">
        <Button variant="ghost" data-action="main-menu" onClick={() => app.openMenu()}>
          {t('mainMenu')}
        </Button>
        <Button variant="primary" data-action="play-again" onClick={() => app.newGame(true)}>
          {t('playAgain')}
        </Button>
      </div>
    </Modal>
  );
}
