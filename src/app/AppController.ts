/**
 * The bridge between React and the engine: screens, settings, saves, audio
 * and the current game session.
 */
import { AudioEngine } from '../audio/AudioEngine';
import type { ThemeId } from '../audio/themes';
import { ArenaSystem, type ElevationLevel } from '../game/arena/ArenaSystem';
import type { CardCategory, CardInstance, CardPlayFailure, CardTargetMode } from '../game/cards/CardSystem';
import type { StatusKind } from '../game/combat/StatusSystem';
import { DIFFICULTIES, type DifficultyId } from '../game/difficulty';
import type { Entity, Owner, Stats } from '../game/entities/EntitySystem';
import { GameSession, HERO_ID, type BattleOutcome } from '../game/GameSession';
import type { ResourcePool } from '../game/resources/ResourceSystem';
import type { Side } from '../game/turns/TurnSystem';
import { createTranslator, type TranslationKey, type Translate } from '../i18n';
import { getLanguage, type LanguageId } from '../i18n/languages';
import { getChapter } from '../progression/chapters';
import { SaveStore, type Checkpoint, type SaveData } from '../progression/saveStore';
import { GameScene, type TargetingState } from '../render/GameScene';
import { assignBinding, DEFAULT_BINDINGS, type ActionId } from '../settings/bindings';
import { defaultQuality, profileFor, type QualityLevel } from '../settings/quality';
import { loadSettings, saveSettings, type Settings } from '../settings/settings';
import { safeStorage } from '../settings/storage';
import { createStore } from './store';

export type Screen = 'menu' | 'chapters' | 'game';
export type Overlay = 'none' | 'settings' | 'pause' | 'confirmNewGame' | 'confirmChapters' | 'victory' | 'defeat';
export type SettingsTab = 'graphics' | 'controls' | 'audio' | 'language';

export interface CardView {
  instanceId: string;
  id: string;
  category: CardCategory;
  nameKey: TranslationKey;
  descKey: TranslationKey;
  visual: string;
  targetMode: CardTargetMode;
  range?: number;
  radius?: number;
  costEnergy: number;
  affordable: boolean;
  disabledReason: TranslationKey | null;
}

export interface DeckView {
  drawCount: number;
  discardCount: number;
  exileCount: number;
  hand: CardView[];
}

export interface HudState {
  health: number;
  maxHealth: number;
  resources: ResourcePool[];
  round: number;
  side: Side;
  canAttack: boolean;
  outcome: BattleOutcome;
  deck: DeckView;
}

export interface SelectionInfo {
  id: string;
  type: string;
  owner: Owner;
  stats: Stats | null;
  interactive: boolean;
  elevation: ElevationLevel;
  dead: boolean;
  attackBlocked: TranslationKey | null;
  statuses: { kind: StatusKind; turns: number }[];
}

export interface UiState {
  ready: boolean;
  progress: number;
  failed: boolean;
  screen: Screen;
  overlay: Overlay;
  settingsTab: SettingsTab;
  settings: Settings;
  save: SaveData;
  hasSave: boolean;
  hud: HudState | null;
  selection: SelectionInfo | null;
  targeting: TargetingState | null;
  hover: { type: string; x: number; y: number } | null;
  music: { playing: boolean; theme: ThemeId; unlocked: boolean };
  fullscreen: boolean;
  fullscreenAvailable: boolean;
  touch: boolean;
  toast: TranslationKey | null;
}

const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
const isMobile = () => isTouchDevice() && Math.min(window.innerWidth, window.innerHeight) < 900;

type FullscreenDocument = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => void };

export interface AppControllerOptions {
  createScene?: typeof GameScene.create;
}

export class AppController {
  readonly audio = new AudioEngine();
  private readonly storage = safeStorage();
  private readonly saves = new SaveStore(this.storage);
  readonly store;
  private readonly createScene: typeof GameScene.create;
  private arena: ArenaSystem | null = null;
  private scene: GameScene | null = null;
  private session: GameSession | null = null;
  private sessionOff: (() => void)[] = [];
  private chapterId = '1_1';
  private autosave: number | null = null;
  private toastTimer: number | null = null;
  private listeners: (() => void)[] = [];
  private disposed = false;

  constructor(options: AppControllerOptions = {}) {
    this.createScene = options.createScene ?? GameScene.create;
    const settings = loadSettings(this.storage, defaultQuality(isMobile()));
    const doc = document as FullscreenDocument;
    this.store = createStore<UiState>({
      ready: false,
      progress: 0,
      failed: false,
      screen: 'menu',
      overlay: 'none',
      settingsTab: 'graphics',
      settings,
      save: this.saves.load(),
      hasSave: this.saves.hasSave(),
      hud: null,
      selection: null,
      targeting: null,
      hover: null,
      music: { playing: settings.musicPlaying, theme: 'menu', unlocked: false },
      fullscreen: false,
      fullscreenAvailable: !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled),
      touch: isTouchDevice(),
      toast: null,
    });
    this.audio.setVolumes({ music: settings.musicVolume, ambient: settings.ambientVolume, sfx: settings.sfxVolume });
    this.audio.setPlaying(settings.musicPlaying);
    this.audio.onChange = () =>
      this.store.set({ music: { playing: this.audio.isPlaying, theme: this.audio.currentTheme, unlocked: this.audio.unlocked } });
    this.applyDocumentLanguage(settings.language);
  }

  get t(): Translate {
    return createTranslator(this.store.get().settings.language);
  }

  async mount(container: HTMLElement) {
    const on = (target: Window | Document, type: string, listener: EventListener, options?: AddEventListenerOptions) => {
      target.addEventListener(type, listener, options);
      this.listeners.push(() => target.removeEventListener(type, listener, options));
    };
    const unlock = () => void this.audio.unlock();
    on(window, 'pointerdown', unlock, { capture: true });
    on(window, 'keydown', unlock, { capture: true });
    // Right click is a game action, so no browser menu anywhere in the app.
    on(window, 'contextmenu', (event) => event.preventDefault());
    on(document, 'fullscreenchange', () => this.syncFullscreen());
    on(document, 'webkitfullscreenchange', () => this.syncFullscreen());
    on(document, 'visibilitychange', () => {
      this.audio.setBackground(document.hidden);
      if (document.hidden) this.saveCheckpoint();
    });
    if (navigator.userActivation?.hasBeenActive) unlock();

    // React StrictMode mounts, disposes and remounts; skip the throwaway mount.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (this.disposed) return;
    const settings = this.store.get().settings;
    try {
      const arena = new ArenaSystem();
      this.arena = arena;
      const scene = await this.createScene(
        container,
        profileFor(settings.graphics, isMobile()),
        settings.bindings,
        {
          gesture: unlock,
          select: (id) => this.store.set({ selection: id ? this.describe(id) : null }),
          hover: (info) => this.setHover(info),
          action: (action) => this.handleAction(action),
          environment: ({ water, fire, danger }) => {
            const inGame = this.store.get().screen === 'game';
            this.audio.setEnvironment(inGame ? water : 0.2, inGame ? fire : 0.4);
            if (inGame) this.audio.setContext(danger ? 'battle' : 'explore');
          },
          jumped: () => this.audio.sfx('jump'),
          landed: () => this.audio.sfx('land'),
          ordered: () => this.audio.sfx('select'),
          attack: (targetId) => this.attackTarget(targetId),
          combatHit: ({ amount }) => {
            this.audio.sfx('attack');
            if (amount > 0) this.audio.sfx('hit');
          },
          playCardTarget: (instanceId, target) => this.playCardTarget(instanceId, target),
          cancelTargeting: () => this.cancelTargeting(),
        },
        (progress) => this.store.set({ progress }),
        arena,
      );
      if (this.disposed) return scene.dispose();
      this.scene = scene;
      scene.setMirrored(getLanguage(this.store.get().settings.language).dir === 'rtl');
      this.createSession(null);
      this.store.set({ ready: true });
      if (location.hash.includes('debug')) {
        (window as unknown as { __game?: unknown }).__game = { app: this, scene };
      }
    } catch (error) {
      if (this.disposed) return;
      console.error(error);
      this.store.set({ failed: true });
    }
    this.autosave = window.setInterval(() => this.saveCheckpoint(), 15000);
  }

  dispose() {
    this.disposed = true;
    this.saveCheckpoint();
    this.listeners.forEach((off) => off());
    if (this.autosave !== null) window.clearInterval(this.autosave);
    this.sessionOff.forEach((off) => off());
    this.scene?.dispose();
    this.scene = null;
    this.session = null;
    this.arena = null;
    this.audio.dispose();
  }

  /* ----- sessions and screens ----- */

  private createSession(checkpoint: Checkpoint | null) {
    this.sessionOff.forEach((off) => off());
    const arena = this.scene?.arena ?? this.arena ?? new ArenaSystem();
    this.arena = arena;
    const session = new GameSession({
      difficulty: this.store.get().settings.difficulty,
      snapshot: checkpoint,
      arena,
    });
    this.session = session;
    this.scene?.setSession(session);
    this.sessionOff = [
      session.events.on('turn', (turn) => {
        if (turn.side === 'enemy') this.cancelTargeting();
        this.refreshHud();
        const t = this.t;
        this.scene?.announce(
          turn.side === 'enemy' ? t('enemyTurn') : t('round', { n: turn.round }),
          turn.side === 'enemy' ? '#d4866e' : '#dfd0a0',
        );
        if (turn.side === 'player') this.audio.sfx('turn');
      }),
      session.events.on('outcome', (outcome) => {
        this.cancelTargeting();
        this.refreshHud();
        if (outcome === 'ongoing' || this.store.get().screen !== 'game') return;
        this.saves.clearCheckpoint(this.chapterId);
        this.audio.sfx(outcome === 'victory' ? 'victory' : 'defeat');
        this.scene?.announce(this.t(outcome === 'victory' ? 'victory' : 'defeat'), outcome === 'victory' ? '#e8d08e' : '#e06e58');
        this.store.set({ overlay: outcome, hover: null, save: this.saves.load(), hasSave: this.saves.hasSave() });
      }),
      session.events.on('cardsChanged', () => this.refreshHud()),
      session.events.on('cardEffect', ({ visual }) => {
        if (visual === 'rootGuardian') this.audio.sfx('summon');
        else if (visual === 'breathOfTheGrove') this.audio.sfx('heal');
        else if (visual === 'seedOfLife') this.audio.sfx('sprout');
        else this.audio.sfx('spell');
      }),
      session.events.on('plantGrew', () => {
        this.audio.sfx('sprout');
        this.refreshHud();
      }),
      session.events.on('essenceGained', () => {
        this.refreshHud();
      }),
      session.events.on('intercepted', () => {
        this.scene?.announce(this.t('interceptedLabel'), '#8fd9c4');
      }),
      session.statuses.events.on('applied', () => this.refreshHud()),
      session.statuses.events.on('removed', () => this.refreshHud()),
      session.entities.events.on('changed', () => this.refreshHud()),
    ];
    this.store.set({ targeting: null });
    this.refreshHud();
    const selected = this.scene?.selectedId;
    this.store.set({ selection: selected ? this.describe(selected) : null });
  }

  private cardFailureKey(reason: CardPlayFailure | null): TranslationKey | null {
    switch (reason) {
      case 'noEnergy':
        return 'notEnoughEnergy';
      case 'alreadySummoned':
        return 'alreadySummoned';
      case 'fullHealth':
        return 'fullHealth';
      case 'duplicateSeed':
        return 'duplicateSeed';
      case 'occupied':
        return 'targetOccupied';
      case 'outOfRange':
        return 'outOfRange';
      case 'lineBlocked':
        return 'lineBlocked';
      case 'invalidTarget':
        return 'invalidTarget';
      case 'notYourTurn':
        return 'enemyTurn';
      default:
        return null;
    }
  }

  private mapCardView(instance: CardInstance, session: GameSession): CardView {
    const def = instance.definition;
    const costEnergy = def.cost.energy ?? 0;
    const affordable = session.resources.canAfford(HERO_ID, def.cost);
    let reason: CardPlayFailure | null = session.checkCardPlay(instance.instanceId);
    if (reason === null && def.id === 'root-guardian' && session.rootGuardian) {
      reason = 'alreadySummoned';
    }
    return {
      instanceId: instance.instanceId,
      id: def.id,
      category: def.category,
      nameKey: def.nameKey as TranslationKey,
      descKey: def.descKey as TranslationKey,
      visual: def.visual,
      targetMode: def.targetMode,
      range: def.range,
      radius: def.radius,
      costEnergy,
      affordable,
      disabledReason: this.cardFailureKey(reason),
    };
  }

  private refreshHud() {
    const session = this.session;
    if (!session) return;
    const stats = session.hero.stats!;
    const turn = session.turns.current;
    const selectedId = this.scene?.selectedId ?? this.store.get().selection?.id ?? null;
    const targeting = this.store.get().targeting;
    if (targeting && !session.cards.findInHand(targeting.instanceId)) {
      this.scene?.clearTargeting();
      this.store.set({ targeting: null });
    }
    this.store.set({
      hud: {
        health: stats.health,
        maxHealth: stats.maxHealth,
        resources: session.resources.list(HERO_ID).map((pool) => ({ ...pool })),
        round: turn.round,
        side: turn.side,
        canAttack: session.canHeroAttack,
        outcome: session.outcome,
        deck: {
          drawCount: session.cards.drawPile.length,
          discardCount: session.cards.discardPile.length,
          exileCount: session.cards.exilePile.length,
          hand: session.cards.hand.map((card) => this.mapCardView(card, session)),
        },
      },
      ...(selectedId ? { selection: this.describe(selectedId) } : {}),
    });
  }

  private attackReasonKey(reason: string | null): TranslationKey | null {
    if (reason === 'outOfRange') return 'outOfRange';
    if (reason === 'lineBlocked') return 'lineBlocked';
    if (reason === 'alreadyAttacked') return 'alreadyAttacked';
    if (reason === 'dead') return 'defeated';
    return null;
  }

  private describe(id: string): SelectionInfo | null {
    const session = this.session;
    const entity: Entity | undefined = session?.entities.get(id);
    if (!session || !entity) return null;
    const dead = !!entity.stats && entity.stats.health <= 0;
    const isEnemy = entity.owner === 'enemy' && entity.kind === 'creature';
    const check = isEnemy ? session.checkHeroAttack(id) : null;
    return {
      id,
      type: entity.type,
      owner: entity.owner,
      stats: entity.stats ? { ...entity.stats } : null,
      interactive: entity.tags.includes('interactive'),
      elevation: session.arena.elevationAt(entity.position.x, entity.position.z),
      dead,
      attackBlocked: this.attackReasonKey(check),
      statuses: session.statuses.list(id).map((s) => ({ kind: s.kind, turns: s.turnsRemaining })),
    };
  }

  private setHover(info: { id: string; x: number; y: number } | null) {
    const entity = info ? this.session?.entities.get(info.id) : null;
    const previous = this.store.get().hover;
    if (!info || !entity) {
      if (previous) this.store.set({ hover: null });
      return;
    }
    if (previous && previous.type === entity.type && Math.hypot(previous.x - info.x, previous.y - info.y) < 2) return;
    if (!previous || previous.type !== entity.type) this.audio.sfx('hover');
    this.store.set({ hover: { type: entity.type, x: info.x, y: info.y } });
  }

  newGame(confirmed = false) {
    if (!confirmed && this.store.get().hasSave) {
      this.audio.sfx('click');
      this.store.set({ overlay: 'confirmNewGame' });
      return;
    }
    this.saves.newGame();
    this.startChapter('1_1', null);
  }

  continueGame() {
    const save = this.saves.load();
    const checkpoint = save.checkpoint;
    this.startChapter(checkpoint?.chapterId ?? '1_1', checkpoint);
  }

  startChapter(id: string, checkpoint: Checkpoint | null = null) {
    const chapter = getChapter(id);
    if (!chapter?.playable || !this.scene) return this.audio.sfx('error');
    void this.audio.unlock().then(() => this.audio.sfx('start'));
    this.saves.enterChapter(id);
    this.chapterId = id;
    this.createSession(checkpoint);
    this.scene.setMode('game');
    this.scene.setPaused(false);
    this.scene.select(HERO_ID);
    this.audio.setContext('explore');
    this.store.set({ screen: 'game', overlay: 'none', hover: null });
    this.saveCheckpoint();
  }

  private saveCheckpoint() {
    const { screen } = this.store.get();
    if (screen !== 'game' || !this.session || this.session.outcome !== 'ongoing') {
      return;
    }
    const data = this.saves.saveCheckpoint({ chapterId: this.chapterId, ...this.session.snapshot() });
    this.store.set({ save: data, hasSave: true });
  }

  openMenu() {
    this.audio.sfx('click');
    this.cancelTargeting();
    this.saveCheckpoint();
    this.store.set({ screen: 'menu', overlay: 'none', hover: null, selection: null, targeting: null, save: this.saves.load(), hasSave: this.saves.hasSave() });
    this.createSession(null);
    this.scene?.setPaused(false);
    this.scene?.setMode('menu');
    this.audio.setContext('menu');
  }

  openChapters() {
    this.audio.sfx('click');
    this.store.set({ screen: 'chapters', overlay: 'none', save: this.saves.load() });
  }

  /** From the pause menu: the running chapter attempt is discarded. */
  abandonForChapters() {
    this.saves.clearCheckpoint(this.chapterId);
    this.createSession(null);
    this.scene?.setMode('menu');
    this.scene?.setPaused(false);
    this.audio.setContext('menu');
    this.store.set({ screen: 'menu' });
    this.openChapters();
  }

  back() {
    this.audio.sfx('click');
    const { overlay, screen } = this.store.get();
    if (overlay === 'victory' || overlay === 'defeat') return;
    if (overlay === 'settings') this.store.set({ overlay: screen === 'game' ? 'pause' : 'none' });
    else if (overlay === 'confirmChapters') this.store.set({ overlay: 'pause' });
    else if (overlay === 'pause') this.resume();
    else if (overlay !== 'none') this.store.set({ overlay: 'none' });
    else if (screen === 'chapters') this.store.set({ screen: 'menu' });
  }

  setOverlay(overlay: Overlay, tab?: SettingsTab) {
    this.audio.sfx('click');
    this.store.set({ overlay, ...(tab ? { settingsTab: tab } : {}) });
  }

  pause() {
    const { screen, overlay, targeting } = this.store.get();
    if (screen === 'game' && overlay === 'none' && targeting) {
      this.audio.sfx('click');
      this.cancelTargeting();
      return;
    }
    if (screen !== 'game' || overlay !== 'none') return this.back();
    this.audio.sfx('click');
    this.scene?.setPaused(true);
    this.saveCheckpoint();
    this.store.set({ overlay: 'pause', hover: null });
  }

  resume() {
    this.scene?.setPaused(false);
    this.store.set({ overlay: 'none' });
  }

  /* ----- game actions ----- */

  private handleAction(action: ActionId) {
    if (action === 'pause') this.pause();
    else if (action === 'fullscreen') this.toggleFullscreen();
    else if (action === 'endTurn') this.endTurn();
  }

  attackTarget(targetId: string) {
    const session = this.session;
    if (!session) return false;
    const result = session.attackTarget(targetId);
    if (result.ok) {
      this.refreshHud();
      this.saveCheckpoint();
      return true;
    }
    this.audio.sfx('error');
    const key = this.attackReasonKey(result.reason);
    if (key) this.toast(key);
    this.refreshHud();
    return false;
  }

  selectCard(instanceId: string) {
    const session = this.session;
    if (!session) return;
    const current = this.store.get().targeting;
    if (current && current.instanceId === instanceId) {
      this.audio.sfx('click');
      this.cancelTargeting();
      return;
    }
    const instance = session.cards.findInHand(instanceId);
    if (!instance) return;
    const def = instance.definition;
    let blocked = session.checkCardPlay(instanceId);
    if (blocked === null && def.id === 'root-guardian' && session.rootGuardian) {
      blocked = 'alreadySummoned';
    }
    if (blocked) {
      this.audio.sfx('error');
      const key = this.cardFailureKey(blocked);
      if (key) this.toast(key);
      return;
    }
    if (def.targetMode === 'self') {
      this.playCardTarget(instanceId, {});
      return;
    }
    const targeting: TargetingState = {
      instanceId,
      cardId: def.id,
      targetMode: def.targetMode,
      range: def.range,
      radius: def.radius,
    };
    this.audio.sfx('select');
    this.store.set({ targeting });
    this.scene?.setTargeting(targeting);
  }

  cancelTargeting() {
    if (!this.store.get().targeting) return;
    this.scene?.clearTargeting();
    this.store.set({ targeting: null });
  }

  playCardTarget(instanceId: string, target: { targetId?: string; targetPoint?: { x: number; z: number } }) {
    const session = this.session;
    if (!session) return false;
    const result = session.playCard(instanceId, target);
    if (result.ok) {
      this.cancelTargeting();
      this.refreshHud();
      this.saveCheckpoint();
      return true;
    }
    this.audio.sfx('error');
    const key = this.cardFailureKey(result.reason);
    if (key) this.toast(key);
    this.refreshHud();
    return false;
  }

  endTurn() {
    this.cancelTargeting();
    if (this.session?.endTurn()) {
      this.audio.sfx('click');
      this.saveCheckpoint();
    } else {
      this.audio.sfx('error');
    }
  }

  jump() {
    this.scene?.jump();
  }

  recenter() {
    this.audio.sfx('click');
    this.scene?.recenter();
  }

  clearSelection() {
    this.scene?.select(HERO_ID);
  }

  /* ----- settings ----- */

  private updateSettings(patch: Partial<Settings>) {
    const settings = { ...this.store.get().settings, ...patch };
    saveSettings(this.storage, settings);
    this.store.set({ settings });
    return settings;
  }

  private applyDocumentLanguage(language: LanguageId) {
    const info = getLanguage(language);
    document.documentElement.lang = info.htmlLang;
    document.documentElement.dir = info.dir;
  }

  setLanguage(language: LanguageId) {
    this.audio.sfx('click');
    this.updateSettings({ language });
    this.applyDocumentLanguage(language);
    this.scene?.setMirrored(getLanguage(language).dir === 'rtl');
  }

  setGraphics(graphics: QualityLevel) {
    if (graphics === this.store.get().settings.graphics) return;
    this.audio.sfx('click');
    this.updateSettings({ graphics });
    this.scene?.setProfile(profileFor(graphics, isMobile()));
  }

  setDifficulty(difficulty: DifficultyId) {
    this.audio.sfx('difficulty', DIFFICULTIES.findIndex((d) => d.id === difficulty));
    this.updateSettings({ difficulty });
    if (this.store.get().screen === 'menu') this.createSession(null);
  }

  setVolume(kind: 'musicVolume' | 'ambientVolume' | 'sfxVolume', value: number) {
    const settings = this.updateSettings({ [kind]: value } as Partial<Settings>);
    this.audio.setVolumes({ music: settings.musicVolume, ambient: settings.ambientVolume, sfx: settings.sfxVolume });
    this.audio.sfx('slider');
  }

  toggleMusic() {
    this.audio.sfx('click');
    const playing = !this.audio.isPlaying;
    this.audio.setPlaying(playing);
    this.updateSettings({ musicPlaying: playing });
  }

  nextTrack(direction: 1 | -1) {
    this.audio.sfx('click');
    this.audio.nextTrack(direction);
  }

  bind(action: ActionId, slot: number, code: string | null) {
    const bindings = assignBinding(this.store.get().settings.bindings, action, slot, code);
    this.updateSettings({ bindings });
    this.scene?.setBindings(bindings);
    this.audio.sfx('click');
  }

  resetBindings() {
    const bindings = structuredClone(DEFAULT_BINDINGS);
    this.updateSettings({ bindings });
    this.scene?.setBindings(bindings);
    this.audio.sfx('click');
  }

  /* ----- fullscreen ----- */

  toggleFullscreen() {
    const doc = document as FullscreenDocument;
    if (!this.store.get().fullscreenAvailable) return this.toast('noFullscreen');
    const element = document.documentElement as FullscreenElement;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) void doc.exitFullscreen();
      else doc.webkitExitFullscreen?.();
    } else if (element.requestFullscreen) {
      element.requestFullscreen().catch(() => this.toast('noFullscreen'));
    } else {
      element.webkitRequestFullscreen?.();
    }
  }

  private syncFullscreen() {
    const doc = document as FullscreenDocument;
    this.store.set({ fullscreen: !!(doc.fullscreenElement || doc.webkitFullscreenElement) });
  }

  private toast(key: TranslationKey) {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.store.set({ toast: key });
    this.toastTimer = window.setTimeout(() => this.store.set({ toast: null }), 2600);
  }

  /** Hero state read by automated tests (only reachable with #debug). */
  debugHero() {
    const hero = this.session!.hero;
    return { x: hero.position.x, z: hero.position.z, facing: hero.facing, jumping: !!hero.motion?.jump };
  }
}
