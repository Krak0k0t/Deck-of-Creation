import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { HERO_ID } from '../../game/GameSession';
import type { TranslationKey } from '../../i18n';
import { Button, FullscreenButton, IconButton, TRACK_KEYS } from '../components/Controls';
import { ActionIcon, CenterIcon, CloseIcon, DruidEmblem, JumpIcon, LeafIcon, MusicIcon, OrderIcon, PauseIcon, SpellIcon, SummonIcon } from '../components/Icons';
import { useApp, useT, useUi } from '../context';

const asKey = (key: string) => key as TranslationKey;

function HeroPlate() {
  const t = useT();
  const hud = useUi((s) => s.hud);
  if (!hud) return null;
  const ratio = hud.health / hud.maxHealth;
  return (
    <div className="hero-plate panel">
      <DruidEmblem className="portrait" />
      <div className="hero-details">
        <div className="hero-name">
          <strong>{t('druid')}</strong>
          <span>{t('hero')}</span>
        </div>
        <div className="health tip" data-tip={t('health')}>
          <div className="health-fill" style={{ width: `${ratio * 100}%` }} />
          <span dir="ltr">
            {hud.health} / {hud.maxHealth}
          </span>
        </div>
        <div className="resources">
          {hud.resources.map((pool) => (
            <span key={pool.id} className={`resource resource-${pool.icon} tip`} data-tip={`${t(asKey(pool.id))}: ${t(asKey(`${pool.id}Hint`))}`}>
              {pool.icon === 'energy' ? (
                Array.from({ length: pool.max }, (_, i) => <i key={i} className={i < pool.current ? 'orb full' : 'orb'} />)
              ) : (
                <>
                  <LeafIcon />
                  <b dir="ltr">
                    {pool.current}/{pool.max}
                  </b>
                </>
              )}
            </span>
          ))}
          <em className="demo-tag">{t('demo')}</em>
        </div>
      </div>
    </div>
  );
}

function RoundBadge() {
  const t = useT();
  const round = useUi((s) => s.hud?.round ?? 1);
  const side = useUi((s) => s.hud?.side ?? 'player');
  return (
    <div className={`round-badge panel ${side}`} key={`${round}-${side}`}>
      <strong>{t('round', { n: round })}</strong>
      <span>{t(side === 'player' ? 'yourTurn' : 'enemyTurn')}</span>
    </div>
  );
}

function TopActions() {
  const app = useApp();
  const t = useT();
  const music = useUi((s) => s.music);
  return (
    <div className="top-actions">
      <IconButton label={`${t(music.playing ? 'pauseMusic' : 'play')} · ${t(TRACK_KEYS[music.theme])}`} onClick={() => app.toggleMusic()} className={music.playing ? '' : 'muted'}>
        <MusicIcon />
      </IconButton>
      <IconButton label={t('recenter')} onClick={() => app.recenter()}>
        <CenterIcon />
      </IconButton>
      <FullscreenButton />
      <IconButton label={t('pause')} data-action="pause" onClick={() => app.pause()}>
        <PauseIcon />
      </IconButton>
    </div>
  );
}

function SelectionPanel() {
  const app = useApp();
  const t = useT();
  const selection = useUi((s) => s.selection);
  if (!selection || selection.id === HERO_ID) return null;
  const elevation = { low: 'lowGround', ground: 'flatGround', high: 'highGround' } as const;
  const owner = { player: 'ally', enemy: 'enemy', neutral: 'neutral' } as const;
  const { stats } = selection;
  return (
    <aside className={`selection panel owner-${selection.owner}`} key={selection.id}>
      <IconButton className="selection-close" label={t('close')} onClick={() => app.clearSelection()}>
        <CloseIcon />
      </IconButton>
      <h3>{t(asKey(selection.type))}</h3>
      <span className="owner-badge">{t(owner[selection.owner])}</span>
      <p>{t(asKey(`${selection.type}Desc`))}</p>
      {stats && (
        <dl className="stats">
          <dt>{t('health')}</dt>
          <dd dir="ltr">
            {stats.health}/{stats.maxHealth}
          </dd>
          <dt>{t('attack')}</dt>
          <dd>{stats.attack}</dd>
          <dt>{t('armor')}</dt>
          <dd>{stats.armor}</dd>
        </dl>
      )}
      <div className="terrain">
        {t('terrain')}: <b>{t(elevation[selection.elevation])}</b>
      </div>
      {selection.interactive && <p className="interactive-note">{t('interactive')}</p>}
    </aside>
  );
}

const CARD_SLOTS = [
  ['cardAction', ActionIcon],
  ['cardSpell', SpellIcon],
  ['cardOrder', OrderIcon],
  ['cardSummon', SummonIcon],
  ['cardAction', ActionIcon],
] as const;

function tilt(event: ReactPointerEvent<HTMLDivElement>) {
  const card = event.currentTarget;
  const rect = card.getBoundingClientRect();
  card.style.setProperty('--tilt-x', `${((event.clientY - rect.top) / rect.height - 0.5) * -22}deg`);
  card.style.setProperty('--tilt-y', `${((event.clientX - rect.left) / rect.width - 0.5) * 22}deg`);
}

function CardBar() {
  const t = useT();
  return (
    <div className="card-bar" aria-label={t('cards')}>
      {CARD_SLOTS.map(([label, Icon], index) => (
        <div key={index} className="card-slot tip" data-tip={t('cardEmpty')} tabIndex={0} onPointerMove={tilt} onPointerLeave={(e) => e.currentTarget.removeAttribute('style')}>
          <div className="card-face">
            <Icon className="card-icon" />
            <span>{t(label)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function TurnActions() {
  const app = useApp();
  const t = useT();
  const side = useUi((s) => s.hud?.side ?? 'player');
  return (
    <div className="turn-actions">
      <div className="action-buttons">
        <IconButton label={t('jump')} className="action-button" data-action="jump" onClick={() => app.jump()}>
          <JumpIcon />
        </IconButton>
        <IconButton label={t('recenter')} className="action-button touch-only" onClick={() => app.recenter()}>
          <CenterIcon />
        </IconButton>
      </div>
      <Button variant="primary" className="end-turn" data-action="end-turn" disabled={side !== 'player'} onClick={() => app.endTurn()}>
        {t('endTurn')}
      </Button>
    </div>
  );
}

function Hint() {
  const t = useT();
  const touch = useUi((s) => s.touch);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 9000);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? <div className="hint">{t(touch ? 'hintTouch' : 'hintDesktop')}</div> : null;
}

function HoverLabel() {
  const t = useT();
  const hover = useUi((s) => s.hover);
  if (!hover) return null;
  return (
    <div className="hover-label" style={{ left: hover.x, top: hover.y }}>
      {t(asKey(hover.type))}
    </div>
  );
}

export function Hud() {
  return (
    <div className="hud">
      <HeroPlate />
      <RoundBadge />
      <TopActions />
      <SelectionPanel />
      <CardBar />
      <TurnActions />
      <Hint />
      <HoverLabel />
    </div>
  );
}
