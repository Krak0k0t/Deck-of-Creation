import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { HERO_ID } from '../../game/GameSession';
import type { TranslationKey } from '../../i18n';
import { CardArt } from '../components/CardArt';
import { Button, FullscreenButton, IconButton, TRACK_KEYS } from '../components/Controls';
import { CenterIcon, CloseIcon, DruidEmblem, JumpIcon, LeafIcon, MusicIcon, PauseIcon } from '../components/Icons';
import { useApp, useT, useUi } from '../context';

const asKey = (key: string) => key as TranslationKey;

function HeroPlate() {
  const t = useT();
  const hud = useUi((s) => s.hud);
  if (!hud) return null;
  const ratio = Math.max(0, Math.min(1, hud.health / hud.maxHealth));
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
  const hud = useUi((s) => s.hud);
  if (!selection || selection.id === HERO_ID) return null;
  const elevation = { low: 'lowGround', ground: 'flatGround', high: 'highGround' } as const;
  const owner = { player: 'ally', enemy: 'enemy', neutral: 'neutral' } as const;
  const { stats } = selection;
  const isEnemy = selection.owner === 'enemy' && !!stats;
  const canTryAttack = isEnemy && !selection.dead && hud?.outcome === 'ongoing' && hud?.side === 'player';
  return (
    <aside className={`selection panel owner-${selection.owner}${selection.dead ? ' is-dead' : ''}`} key={selection.id}>
      <IconButton className="selection-close" label={t('close')} onClick={() => app.clearSelection()}>
        <CloseIcon />
      </IconButton>
      <h3>{t(asKey(selection.type))}</h3>
      <span className="owner-badge">{selection.dead ? t('defeated') : t(owner[selection.owner])}</span>
      {selection.statuses.length > 0 && (
        <div className="status-row">
          {selection.statuses.map((s) => (
            <span key={s.kind} className={`status-badge status-${s.kind}`}>
              {t(s.kind === 'rooted' ? 'statusRooted' : 'statusWeakened')} · {s.turns}
            </span>
          ))}
        </div>
      )}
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
      {isEnemy && !selection.dead && (
        <div className="selection-combat">
          <Button
            variant="primary"
            className="attack-button"
            data-action="attack"
            disabled={!canTryAttack || !hud?.canAttack}
            onClick={() => app.attackTarget(selection.id)}
          >
            {t('attack')}
          </Button>
          {selection.attackBlocked && hud?.outcome === 'ongoing' && hud?.side === 'player' && (
            <p className="attack-note">{t(selection.attackBlocked)}</p>
          )}
        </div>
      )}
      <div className="terrain">
        {t('terrain')}: <b>{t(elevation[selection.elevation])}</b>
      </div>
      {selection.interactive && <p className="interactive-note">{t('interactive')}</p>}
    </aside>
  );
}

const CATEGORY_KEYS = {
  summon: 'catSummon',
  spell: 'catSpell',
  growth: 'catGrowth',
} as const;

function tilt(event: ReactPointerEvent<HTMLButtonElement>) {
  const card = event.currentTarget;
  const rect = card.getBoundingClientRect();
  card.style.setProperty('--tilt-x', `${((event.clientY - rect.top) / rect.height - 0.5) * -18}deg`);
  card.style.setProperty('--tilt-y', `${((event.clientX - rect.left) / rect.width - 0.5) * 18}deg`);
}

function TargetingBanner() {
  const app = useApp();
  const t = useT();
  const targeting = useUi((s) => s.targeting);
  if (!targeting) return null;
  const hintKey =
    targeting.targetMode === 'enemy'
      ? 'targetHintEnemy'
      : targeting.targetMode === 'groundArea'
        ? 'targetHintArea'
        : 'targetHintGround';
  return (
    <div className="targeting-banner panel" role="status">
      <span>{t(hintKey)}</span>
      <Button variant="normal" className="cancel-target-btn" onClick={() => app.cancelTargeting()}>
        {t('cancelTargeting')}
      </Button>
    </div>
  );
}

function CardBar() {
  const app = useApp();
  const t = useT();
  const hud = useUi((s) => s.hud);
  const targeting = useUi((s) => s.targeting);
  if (!hud) return null;
  const { deck } = hud;
  const turnBlocked = hud.side !== 'player' || hud.outcome !== 'ongoing';

  return (
    <div className="deck-dock" aria-label={t('cards')}>
      <div className="pile-badge panel" title={t('drawPile')}>
        <span className="pile-label">{t('drawPile')}</span>
        <strong dir="ltr">{deck.drawCount}</strong>
      </div>
      <div className="card-bar">
        {deck.hand.map((card) => {
          const isSelected = targeting?.instanceId === card.instanceId;
          const blocked = turnBlocked || !card.affordable || !!card.disabledReason;
          const tip = card.disabledReason ? `${t(card.nameKey)} — ${t(card.disabledReason)}` : `${t(card.nameKey)}: ${t(card.descKey)}`;
          return (
            <button
              key={card.instanceId}
              type="button"
              className={[
                'card-slot',
                `cat-${card.category}`,
                isSelected ? 'is-selected' : '',
                !card.affordable ? 'unaffordable' : '',
                blocked ? 'is-blocked' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              data-card-id={card.id}
              data-instance-id={card.instanceId}
              aria-pressed={isSelected}
              aria-label={tip}
              onClick={() => app.selectCard(card.instanceId)}
              onPointerMove={tilt}
              onPointerLeave={(e) => e.currentTarget.removeAttribute('style')}
            >
              <span className="card-face">
                <span className="card-head">
                  <span className="card-cat">{t(CATEGORY_KEYS[card.category])}</span>
                  <span className="card-cost" dir="ltr">
                    {card.costEnergy}
                  </span>
                </span>
                <span className="card-art-frame">
                  <CardArt visual={card.visual} />
                </span>
                <span className="card-title">{t(card.nameKey)}</span>
                <span className="card-desc">{t(card.descKey)}</span>
              </span>
              <span className="card-tooltip" role="tooltip">
                <strong>{t(card.nameKey)}</strong>
                <span>{t(card.descKey)}</span>
                {card.disabledReason && <em>{t(card.disabledReason)}</em>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="pile-badge panel" title={t('discardPile')}>
        <span className="pile-label">{t('discardPile')}</span>
        <strong dir="ltr">{deck.discardCount}</strong>
      </div>
    </div>
  );
}

function TurnActions() {
  const app = useApp();
  const t = useT();
  const side = useUi((s) => s.hud?.side ?? 'player');
  const outcome = useUi((s) => s.hud?.outcome ?? 'ongoing');
  const disabled = side !== 'player' || outcome !== 'ongoing';
  return (
    <div className="turn-actions">
      <div className="action-buttons">
        <IconButton label={t('jump')} className="action-button" data-action="jump" disabled={disabled} onClick={() => app.jump()}>
          <JumpIcon />
        </IconButton>
        <IconButton label={t('recenter')} className="action-button touch-only" onClick={() => app.recenter()}>
          <CenterIcon />
        </IconButton>
      </div>
      <Button variant="primary" className="end-turn" data-action="end-turn" disabled={disabled} onClick={() => app.endTurn()}>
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
      <TargetingBanner />
      <CardBar />
      <TurnActions />
      <Hint />
      <HoverLabel />
    </div>
  );
}
