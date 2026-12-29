import { useEffect, useRef, useState } from 'react';
import { AppController, type Overlay } from './app/AppController';
import { getLanguage } from './i18n/languages';
import { ConfirmDialog, OutcomeDialog, PauseMenu } from './ui/screens/Dialogs';
import { ChapterSelect } from './ui/screens/ChapterSelect';
import { Hud } from './ui/screens/Hud';
import { MainMenu } from './ui/screens/MainMenu';
import { SettingsModal } from './ui/screens/SettingsModal';
import { DruidEmblem } from './ui/components/Icons';
import { AppContext, useT, useUi } from './ui/context';

function LoadingScreen() {
  const t = useT();
  const progress = useUi((s) => s.progress);
  const failed = useUi((s) => s.failed);
  return (
    <div className="loading">
      <DruidEmblem className="loading-emblem" />
      <h1 dir="ltr">Deck of Creation</h1>
      {failed ? (
        <p className="error-text">{t('errorWebgl')}</p>
      ) : (
        <>
          <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
            <div style={{ width: `${progress * 100}%` }} />
          </div>
          <p>{t('loading')}</p>
        </>
      )}
    </div>
  );
}

/** Keeps a closed overlay mounted for a moment so it can fade out. */
function useExit(overlay: Overlay, duration: number) {
  const [shown, setShown] = useState(overlay);
  useEffect(() => {
    if (overlay !== 'none') {
      setShown(overlay);
      return;
    }
    const timer = window.setTimeout(() => setShown('none'), duration);
    return () => window.clearTimeout(timer);
  }, [overlay, duration]);
  const visible = overlay === 'none' ? shown : overlay;
  return { visible, leaving: overlay === 'none' && visible !== 'none' };
}

function Interface() {
  const t = useT();
  const ready = useUi((s) => s.ready);
  const screen = useUi((s) => s.screen);
  const round = useUi((s) => s.hud?.round ?? 1);
  const toast = useUi((s) => s.toast);
  const language = getLanguage(useUi((s) => s.settings.language));
  const graphics = useUi((s) => s.settings.graphics);
  const { visible: overlay, leaving } = useExit(
    useUi((s) => s.overlay),
    graphics === 'low' ? 0 : 180,
  );
  return (
    <div className={`ui q-${graphics} screen-${screen}`} lang={language.htmlLang} dir={language.dir}>
      {!ready && <LoadingScreen />}
      {ready && screen === 'menu' && <MainMenu />}
      {ready && screen === 'chapters' && <ChapterSelect />}
      {ready && screen === 'game' && <Hud />}
      <div className={leaving ? 'overlay leaving' : 'overlay'}>
        {overlay === 'pause' && <PauseMenu />}
        {overlay === 'settings' && <SettingsModal />}
        {overlay === 'confirmNewGame' && <ConfirmDialog kind="newGame" />}
        {overlay === 'confirmChapters' && <ConfirmDialog kind="chapters" />}
        {(overlay === 'victory' || overlay === 'defeat') && <OutcomeDialog outcome={overlay} round={round} />}
      </div>
      {toast && <div className="toast panel">{t(toast)}</div>}
    </div>
  );
}

export function App() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [app, setApp] = useState<AppController | null>(null);
  useEffect(() => {
    const controller = new AppController();
    setApp(controller);
    void controller.mount(sceneRef.current!);
    return () => controller.dispose();
  }, []);
  return (
    <>
      <div className="scene" ref={sceneRef} />
      {app && (
        <AppContext.Provider value={app}>
          <Interface />
        </AppContext.Provider>
      )}
    </>
  );
}
