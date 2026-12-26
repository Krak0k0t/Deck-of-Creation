import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { THEME_IDS } from '../../audio/themes';
import type { TranslationKey } from '../../i18n';
import { useApp, useT, useUi } from '../context';
import { CloseIcon, ExitFullscreenIcon, FullscreenIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon } from './Icons';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'normal' };

export function Button({ variant = 'normal', className = '', onClick, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={`button button-${variant} ${className}`}
      onClick={(event) => {
        onClick?.(event);
        // Keep Space and Enter free for game actions after mouse clicks.
        if (event.detail > 0) event.currentTarget.blur();
      }}
      {...rest}
    />
  );
}

export function IconButton({ label, children, className = '', ...rest }: ButtonProps & { label: string; children: ReactNode }) {
  return (
    <Button className={`icon-button tip ${className}`} aria-label={label} data-tip={label} {...rest}>
      {children}
    </Button>
  );
}

export function FullscreenButton({ className }: { className?: string }) {
  const app = useApp();
  const t = useT();
  const active = useUi((s) => s.fullscreen);
  return (
    <IconButton className={className} label={t(active ? 'exitFullscreen' : 'fullscreen')} onClick={() => app.toggleFullscreen()}>
      {active ? <ExitFullscreenIcon /> : <FullscreenIcon />}
    </IconButton>
  );
}

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose?: () => void; wide?: boolean }) {
  const t = useT();
  return (
    <div className="modal-backdrop">
      <div className={`modal panel ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header">
          <h2>{title}</h2>
          <div className="modal-tools">
            <FullscreenButton />
            {onClose && (
              <IconButton label={t('close')} onClick={onClose}>
                <CloseIcon />
              </IconButton>
            )}
          </div>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export const TRACK_KEYS: Record<(typeof THEME_IDS)[number], TranslationKey> = {
  menu: 'trackMenu',
  explore: 'trackExplore',
  flight: 'trackFlight',
  battle: 'trackBattle',
};

export function MiniPlayer({ compact = false }: { compact?: boolean }) {
  const app = useApp();
  const t = useT();
  const music = useUi((s) => s.music);
  const volume = useUi((s) => s.settings.musicVolume);
  return (
    <div className={`mini-player panel ${compact ? 'mini-player-compact' : ''}`}>
      <div className="mini-player-row">
        <IconButton label={t('previousTrack')} onClick={() => app.nextTrack(-1)}>
          <PreviousIcon />
        </IconButton>
        <IconButton label={t(music.playing ? 'pauseMusic' : 'play')} onClick={() => app.toggleMusic()} className="mini-player-toggle">
          {music.playing ? <PauseIcon /> : <PlayIcon />}
        </IconButton>
        <IconButton label={t('nextTrack')} onClick={() => app.nextTrack(1)}>
          <NextIcon />
        </IconButton>
        <div className="mini-player-title">
          <span className={music.playing && music.unlocked ? 'equalizer playing' : 'equalizer'} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>{t(TRACK_KEYS[music.theme])}</span>
        </div>
      </div>
      <input
        className="slider"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        aria-label={t('volume')}
        onChange={(event) => app.setVolume('musicVolume', Number(event.target.value))}
      />
    </div>
  );
}
