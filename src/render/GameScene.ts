/**
 * Owns the renderer, the world and the frame loop. Built once per mount;
 * React only talks to it through methods, so UI updates never rebuild it.
 */
import * as THREE from 'three';
import { ArenaSystem } from '../game/arena/ArenaSystem';
import { heightAt, streamInfo } from '../game/arena/heightfield';
import { POND, VISTA_DIRECTION, type ObjectKind } from '../game/arena/layout';
import { clamp, smoothstep, type Vec2 } from '../game/core/math';
import type { Entity } from '../game/entities/EntitySystem';
import { HERO_ID, type GameSession } from '../game/GameSession';
import { jumpOffset } from '../game/movement/MovementSystem';
import type { ActionId, Bindings } from '../settings/bindings';
import type { QualityProfile } from '../settings/quality';
import { createRuins, createStandingStones, createTorches, createBraziers, createBlightCamp } from './architecture/structures';
import { CameraController } from './CameraController';
import { createBlightWarden } from './characters/blightWarden';
import type { CharacterView } from './characters/character';
import { createDruid } from './characters/druid';
import type { BuildContext, SceneElement } from './context';
import { createContactShadows, type ShadowCaster } from './effects/contactShadows';
import { FloatingText } from './effects/floatingText';
import { FogTexture } from './effects/fogTexture';
import { createGodRays } from './effects/godRays';
import { BurstPool, createAmbientParticles } from './effects/particles';
import { AimArc, DestinationMark, Wreath } from './effects/selection';
import { InputController } from './InputController';
import { createDewPlant, createMarkers, createMoonSpring, createMushrooms, createSpawns } from './items/interactables';
import { addPatch, createHighlight, createSharedUniforms, highlightPatch, MaterialFactory } from './materials';
import { createElderOak } from './nature/elderOak';
import { createFlora } from './nature/flora';
import { createGrass } from './nature/grass';
import { createMountains } from './nature/mountains';
import { createRocks, createRockGeometry, rockMaterial } from './nature/rocks';
import { createSky, createSkyMaterial, SKY_COLORS } from './nature/sky';
import { createTerrain } from './nature/terrain';
import { createBirches, createDeadTrees, createPines } from './nature/trees';
import { createWater } from './nature/water';
import { createPostProcessing, type PostProcessing } from './postProcessing';
import { createWagon } from './tech/wagon';
import { createTextureLibrary, disposeTextureLibrary } from './textures/library';
import { createVisual, type EntityVisual } from './visuals';

export interface SceneEvents {
  gesture(): void;
  select(id: string | null): void;
  hover(info: { id: string; x: number; y: number } | null): void;
  /** Actions the app handles: pause, endTurn, fullscreen and the like. */
  action(action: ActionId): void;
  environment(info: { water: number; fire: number; danger: boolean }): void;
  jumped(): void;
  landed(): void;
  ordered(): void;
}

const MOON_LIGHT_DIRECTION = new THREE.Vector3(
  Math.sin(VISTA_DIRECTION - 1.7) * Math.cos(0.78),
  Math.sin(0.78),
  Math.cos(VISTA_DIRECTION - 1.7) * Math.cos(0.78),
);

const SELECTION_COLORS = { player: '#6fffc4', enemy: '#ff4a62', neutral: '#ffd27a' } as const;

/** Footprint in metres of the large props' contact shadows. */
const CONTACT_SHADOW_SIZES: Partial<Record<ObjectKind, number>> = { elderOak: 7, pine: 2.8, birch: 2.4, boulder: 4.6, wagon: 4.4, ruin: 3 };

export class GameScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly controller = new CameraController();
  private readonly raycaster = new THREE.Raycaster();
  private readonly arena = new ArenaSystem();
  private readonly shared = createSharedUniforms();
  private readonly particleScale = { value: 600 };
  private ctx!: BuildContext;
  private input!: InputController;
  private elements: SceneElement[] = [];
  private readonly visuals = new Map<string, EntityVisual>();
  private druid!: CharacterView;
  private warden!: CharacterView;
  private dynamicShadows: ShadowCaster[] = [];
  private readonly fogTexture = new FogTexture();
  private burst!: BurstPool;
  private readonly floating = new FloatingText();
  private readonly wreath = new Wreath(SELECTION_COLORS.player, 1.5, 0.25);
  private readonly hoverWreath = new Wreath('#ffffff', 0.45, -0.15);
  private readonly destination = new DestinationMark();
  private aim!: AimArc;
  private post: PostProcessing | null = null;
  private environment: THREE.Texture | null = null;
  private readonly moon = new THREE.DirectionalLight('#aebcff', 2.3);
  private readonly backLight = new THREE.DirectionalLight('#6a4aa8', 0.7);
  private readonly hemisphere = new THREE.HemisphereLight('#6d74c6', '#22182a', 1.25);
  private readonly heroLight = new THREE.PointLight('#ffc27d', 11, 14, 1.5);
  private session: GameSession | null = null;
  private sessionSubscriptions: (() => void)[] = [];
  private observer: ResizeObserver | null = null;
  private pointerParallax = { x: 0, y: 0 };
  private hoverPoint: { x: number; y: number } | null = null;
  private hovered: string | null = null;
  private selected: string | null = HERO_ID;
  private mode: 'menu' | 'game' = 'menu';
  private paused = false;
  private time = 0;
  private last = 0;
  private environmentTimer = 0;
  private danger = false;
  private disposed = false;
  private trailTimer = 0;
  private godRays!: SceneElement;
  /** Normal maps parked while the Low preset is active. */
  private readonly normalMaps = new Map<THREE.MeshStandardMaterial, THREE.Texture>();
  private frameStats = { calls: 0, triangles: 0, fps: 0 };
  private width = 1;
  private height = 1;

  private constructor(
    private readonly container: HTMLElement,
    private profile: QualityProfile,
    private readonly events: SceneEvents,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMappingExposure = 1.32;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    const canvas = this.renderer.domElement;
    canvas.className = 'game-canvas';
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    container.appendChild(canvas);
  }

  static async create(
    container: HTMLElement,
    profile: QualityProfile,
    bindings: Bindings,
    events: SceneEvents,
    progress: (value: number) => void,
  ): Promise<GameScene> {
    const scene = new GameScene(container, profile, events);
    try {
      await scene.build(bindings, progress);
    } catch (error) {
      scene.dispose();
      throw error;
    }
    return scene;
  }

  private async build(bindings: Bindings, progress: (value: number) => void) {
    const step = async (value: number) => {
      progress(value);
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (this.disposed) throw new Error('disposed');
    };
    await step(0.05);
    const textures = createTextureLibrary(this.profile.textureSize);
    this.ctx = {
      arena: this.arena,
      textures,
      shared: this.shared,
      materials: new MaterialFactory(this.shared),
      profile: this.profile,
    };
    this.shared.fowMap.value = this.fogTexture.texture;
    // The menu shows the whole vista; fog of war starts with the game.
    this.shared.fow.value.z = 0;
    await step(0.3);

    this.scene.fog = new THREE.FogExp2(SKY_COLORS.fog, 0.0082);
    this.scene.background = SKY_COLORS.fog.clone();
    this.addLights();
    this.add(createSky(this.ctx), createMountains(), createTerrain(this.ctx));
    await step(0.45);
    this.add(createWater(this.ctx), createRocks(this.ctx), createGrass(this.ctx), createFlora(this.ctx));
    await step(0.6);
    this.add(createPines(this.ctx), createBirches(this.ctx), createDeadTrees(this.ctx));
    this.add(createElderOak(this.ctx), createRuins(this.ctx), createStandingStones(this.ctx));
    this.add(createTorches(this.ctx), createBraziers(this.ctx), createBlightCamp(this.ctx), createWagon(this.ctx));
    this.add(createMushrooms(this.ctx), createDewPlant(this.ctx), createMoonSpring(this.ctx));
    this.add(createMarkers(this.ctx), createSpawns(this.ctx));
    this.addBoulder();
    await step(0.75);

    this.druid = createDruid(this.ctx);
    this.warden = createBlightWarden(this.ctx);
    this.scene.add(this.druid.root, this.warden.root);
    for (const [id, view] of [
      [HERO_ID, this.druid],
      ['blight-warden', this.warden],
    ] as const) {
      view.applyQuality(this.profile);
      this.visuals.set(id, createVisual(id, new THREE.Vector3(), view.radius, view.height, view.highlight, view.radius * 0.9));
    }
    this.addEffects();
    await step(0.85);

    this.input = new InputController(this.renderer.domElement, bindings, {
      gesture: () => this.events.gesture(),
      orbit: (dx, dy) => this.mode === 'game' && this.controller.orbit(dx, dy),
      pan: (dx, dy) => this.mode === 'game' && this.controller.pan(dx, dy, this.height),
      zoom: (factor) => this.mode === 'game' && this.controller.zoom(factor),
      press: (action, point) => this.press(action, point),
      hover: (point) => (this.hoverPoint = point),
    });
    window.addEventListener('pointermove', this.trackPointer);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.container);
    this.setProfile(this.profile);
    await step(0.92);
    await this.renderer.compileAsync(this.scene, this.controller.camera);
    await step(1);
    this.last = performance.now();
    this.renderer.setAnimationLoop(this.frame);
  }

  private add(...elements: (SceneElement & { visuals?: EntityVisual[] })[]) {
    for (const element of elements) {
      this.elements.push(element);
      this.scene.add(element.root);
      for (const visual of element.visuals ?? []) this.visuals.set(visual.id, visual);
    }
  }

  private addBoulder() {
    const boulder = this.arena.objects.find((o) => o.kind === 'boulder')!;
    const highlight = createHighlight();
    const material = addPatch(rockMaterial(this.ctx), highlightPatch(highlight));
    const mesh = new THREE.Mesh(createRockGeometry(21, 4), material);
    const ground = heightAt(boulder.x, boulder.z);
    mesh.position.set(boulder.x, ground + boulder.scale * 0.28, boulder.z);
    mesh.rotation.y = boulder.rotation;
    mesh.scale.setScalar(boulder.scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const anchor = new THREE.Vector3(boulder.x, ground, boulder.z);
    this.add({ root: mesh, visuals: [createVisual(boulder.id, anchor, boulder.radius, 2.2, highlight)] });
  }

  private addLights() {
    this.moon.shadow.camera.left = this.moon.shadow.camera.bottom = -34;
    this.moon.shadow.camera.right = this.moon.shadow.camera.top = 34;
    this.moon.shadow.camera.near = 5;
    this.moon.shadow.camera.far = 150;
    this.moon.shadow.bias = -0.0004;
    this.moon.shadow.normalBias = 0.035;
    this.backLight.position.copy(MOON_LIGHT_DIRECTION).multiply(new THREE.Vector3(-40, 25, -40));
    this.scene.add(this.moon, this.moon.target, this.backLight, this.hemisphere, this.heroLight);
  }

  private addEffects() {
    const casters: ShadowCaster[] = [];
    for (const object of this.arena.objects) {
      const size = object.kind === 'rock' ? object.radius * 2.6 : CONTACT_SHADOW_SIZES[object.kind];
      if (size) casters.push({ x: object.x, z: object.z, width: size, depth: size * 0.8, rotation: object.rotation, strength: 0.9 });
    }
    this.dynamicShadows = [
      { x: 0, z: 0, width: 1.7, depth: 1.4, rotation: 0, strength: 1 },
      { x: 0, z: 0, width: 2.4, depth: 2, rotation: 0, strength: 1 },
    ];
    const ground = (x: number, z: number, lift = 0) => new THREE.Vector3(x, heightAt(x, z) + lift, z);
    const of = (kind: string) => this.arena.objects.filter((o) => o.kind === kind);
    this.burst = new BurstPool(this.ctx.textures.dot);
    this.aim = new AimArc(this.ctx);
    this.godRays = createGodRays(this.ctx, MOON_LIGHT_DIRECTION);
    this.add(
      createContactShadows(this.ctx, casters, this.dynamicShadows),
      this.godRays,
      createAmbientParticles(
        this.ctx,
        {
          motes: [ground(-19, 17, 0.4), ground(-25, -5, 0.3), ground(0, 0, 0.5), ground(18, 12, 0.5), ground(-6, -24, 0.4)],
          embers: [...of('torch').map((o) => ground(o.x, o.z, 2)), ...of('brazier').map((o) => ground(o.x, o.z, 1.3))],
          spores: of('mushrooms').map((o) => ground(o.x, o.z, 0.5)),
          fireflies: [ground(-25, -5, 0.2), ground(-10, -12, 0.2), ground(12, 14, 0.2), ground(-28, 12, 0.5)],
          leaves: of('elderOak').map((o) => ground(o.x, o.z, 5.5)),
        },
        this.particleScale,
      ),
    );
    this.scene.add(this.burst.points, this.floating.root, this.wreath.root, this.hoverWreath.root, this.destination.root, this.aim.root);
  }

  /* ----- public API used by the app ----- */

  setSession(session: GameSession) {
    this.sessionSubscriptions.forEach((off) => off());
    this.session = session;
    this.fogTexture.sync(session.fog, true);
    this.sessionSubscriptions = [
      session.events.on('jumpStarted', () => {
        this.burst.spawn(this.heroPosition(0.1), 16, '#c9b38c', 1.6, 0.6, 0.5, 2);
        this.events.jumped();
      }),
      session.events.on('jumpLanded', () => {
        this.druid.land();
        this.burst.spawn(this.heroPosition(0.08), 34, '#d8c49a', 3.2, 0.8, 0.65, 3);
        if (this.profile.particles > 0) this.burst.spawn(this.heroPosition(0.2), 14, '#ffd27a', 2.4, 2.4, 0.6, 7);
        this.controller.shake(0.55);
        this.events.landed();
      }),
    ];
    this.destination.hide();
    this.input.reset();
    this.select(HERO_ID);
    const hero = session.hero;
    this.controller.snapTo(hero.position, hero.facing);
    if (this.mode === 'menu') this.controller.snapMenu(this.heroPosition(0), VISTA_DIRECTION);
  }

  setMode(mode: 'menu' | 'game') {
    if (mode === this.mode || !this.session) return;
    this.mode = mode;
    const hero = this.session.hero;
    if (mode === 'game') this.controller.adopt(hero.position, hero.facing);
    this.input.reset();
    this.shared.fow.value.z = mode === 'game' ? 1 : 0;
    this.updateShowcase();
    if (mode === 'menu') {
      this.hovered = null;
      this.events.hover(null);
    }
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) this.input.reset();
  }

  setBindings(bindings: Bindings) {
    this.input.setBindings(bindings);
  }

  setMirrored(mirrored: boolean) {
    this.controller.mirrored = mirrored;
  }

  setProfile(profile: QualityProfile) {
    this.profile = profile;
    this.ctx.profile = profile;
    const renderer = this.renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatio));
    renderer.shadowMap.enabled = profile.shadows;
    this.moon.castShadow = profile.shadows;
    if (profile.shadows && this.moon.shadow.mapSize.x !== profile.shadowMapSize) {
      this.moon.shadow.map?.dispose();
      this.moon.shadow.map = null;
      this.moon.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      this.moon.shadow.radius = profile.shadowMapSize > 2048 ? 4 : 2;
    }
    renderer.toneMapping = profile.bloom || profile.grading ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    this.post?.dispose();
    this.post = createPostProcessing(renderer, this.scene, this.controller.camera, profile);

    if (profile.level !== 'low' && !this.environment) this.environment = this.createEnvironment();
    this.scene.environment = profile.level === 'low' ? null : this.environment;
    this.scene.environmentIntensity = 0.9;
    this.hemisphere.intensity = profile.level === 'low' ? 2 : 1.25;
    this.backLight.visible = profile.level !== 'low';
    this.controller.setShakeScale(profile.screenShake);
    this.burst.enabled = profile.level !== 'low';
    for (const element of this.elements) element.applyQuality?.(profile);
    this.druid.applyQuality(profile);
    this.warden.applyQuality(profile);
    this.updateShowcase();
    this.scene.traverse((object) => {
      const material = (object as THREE.Mesh).material;
      for (const item of Array.isArray(material) ? material : material ? [material] : []) {
        this.applyDetail(item as THREE.MeshStandardMaterial, profile.level !== 'low');
        item.needsUpdate = true;
      }
    });
    this.resize();
  }

  /** The menu is a showcase: High already shows the moon shafts there. */
  private updateShowcase() {
    this.godRays.root.visible = this.profile.godRays || (this.mode === 'menu' && this.profile.level === 'high');
  }

  /** Low keeps flat colour and texture, without per-pixel normal detail. */
  private applyDetail(material: THREE.MeshStandardMaterial, detailed: boolean) {
    if (!material.isMeshStandardMaterial) return;
    const parked = this.normalMaps.get(material);
    if (detailed && parked) {
      material.normalMap = parked;
      this.normalMaps.delete(material);
    } else if (!detailed && material.normalMap) {
      this.normalMaps.set(material, material.normalMap);
      material.normalMap = null;
    }
  }

  get selectedId() {
    return this.selected;
  }

  select(id: string | null) {
    this.selected = id && this.visuals.has(id) ? id : null;
    const entity = this.selected ? this.session?.entities.get(this.selected) : undefined;
    this.wreath.attach(this.selected ? this.visuals.get(this.selected)! : null, entity ? SELECTION_COLORS[entity.owner] : undefined);
    this.events.select(this.selected);
  }

  cycleSelection() {
    const session = this.session;
    if (!session) return;
    const origin = session.hero.position;
    const distanceTo = (e: Entity) => Math.hypot(e.position.x - origin.x, e.position.z - origin.z);
    const ids = session.entities
      .all()
      .filter((e) => e.selectable && this.visuals.has(e.id))
      .sort((a, b) => distanceTo(a) - distanceTo(b))
      .map((e) => e.id);
    this.select(ids[(ids.indexOf(this.selected ?? '') + 1) % ids.length] ?? null);
  }

  recenter() {
    const hero = this.session?.hero;
    if (hero) this.controller.recenter(hero.position, hero.facing);
  }

  jump() {
    if (this.mode === 'game' && !this.paused) this.session?.jumpHero();
  }

  /** Short world-space announcement above the hero. */
  announce(text: string, color?: string) {
    if (this.mode === 'game') this.floating.spawn(text, this.heroPosition(2.9), color);
  }

  stats() {
    return { ...this.frameStats };
  }

  /** Screen position (CSS pixels) of an entity, used for tests and tooltips. */
  screenPosition(id: string) {
    const visual = this.visuals.get(id);
    if (!visual) return null;
    return this.project(visual.anchor.clone().add(new THREE.Vector3(0, visual.height * 0.6, 0)));
  }

  projectGround(point: Vec2) {
    return this.project(new THREE.Vector3(point.x, heightAt(point.x, point.z), point.z));
  }

  private project(world: THREE.Vector3) {
    const p = world.project(this.controller.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  /* ----- input ----- */

  private press(action: ActionId, point: { x: number; y: number } | null) {
    if (action === 'pause' || action === 'fullscreen') return this.events.action(action);
    if (this.mode !== 'game' || this.paused) return;
    if (action === 'jump') this.jump();
    else if (action === 'recenter') this.recenter();
    else if (action === 'cycle') this.cycleSelection();
    else if (action === 'select' && point) this.click(point);
    else this.events.action(action);
  }

  private ray(point: { x: number; y: number }) {
    const ndc = new THREE.Vector2((point.x / this.width) * 2 - 1, -(point.y / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.controller.camera);
    return this.raycaster.ray;
  }

  private pickEntity(point: { x: number; y: number }) {
    this.ray(point);
    const hit = this.raycaster.intersectObjects([...this.visuals.values()].map((v) => v.pick), false)[0];
    return (hit?.object.userData.entityId as string | undefined) ?? null;
  }

  private pickGround(point: { x: number; y: number }): THREE.Vector3 | null {
    const ray = this.ray(point);
    const p = new THREE.Vector3();
    let previous = 0;
    for (let t = 1; t < 250; t += 1) {
      ray.at(t, p);
      if (p.y < heightAt(p.x, p.z)) {
        let low = previous;
        let high = t;
        for (let i = 0; i < 9; i++) {
          const middle = (low + high) / 2;
          ray.at(middle, p);
          if (p.y < heightAt(p.x, p.z)) high = middle;
          else low = middle;
        }
        return ray.at(high, new THREE.Vector3());
      }
      previous = t;
    }
    return null;
  }

  private click(point: { x: number; y: number }) {
    const session = this.session;
    if (!session) return;
    const id = this.pickEntity(point);
    // Spawn patches and markers are floor areas: with the hero selected they are destinations.
    const floor = id !== null && ['spawn', 'marker'].includes(session.entities.get(id)?.kind ?? '');
    if (id && !(floor && this.selected === HERO_ID)) {
      this.select(id === this.selected && id !== HERO_ID ? HERO_ID : id);
      return;
    }
    const ground = this.pickGround(point);
    if (ground && session.moveHero({ x: ground.x, z: ground.z })) {
      this.destination.show(session.hero.motion!.path.at(-1)!);
      this.controller.following = true;
      this.select(floor ? id : HERO_ID);
      this.events.ordered();
    }
  }

  private trackPointer = (event: PointerEvent) => {
    this.pointerParallax = {
      x: clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1),
      y: clamp(-(event.clientY / window.innerHeight) * 2 + 1, -1, 1),
    };
  };

  private applyHeld(dt: number) {
    const input = this.input;
    const axis = (positive: ActionId, negative: ActionId) => Number(input.isHeld(positive)) - Number(input.isHeld(negative));
    const forward = axis('moveForward', 'moveBack');
    const right = axis('moveRight', 'moveLeft');
    if (forward || right) {
      const sin = Math.sin(this.controller.yaw);
      const cos = Math.cos(this.controller.yaw);
      this.session!.steerHero({ x: -sin * forward + cos * right, z: -cos * forward - sin * right });
      this.controller.following = true;
      this.destination.hide();
    } else {
      this.session!.steerHero(null);
    }
    const turn = axis('rotateLeft', 'rotateRight');
    if (turn) this.controller.rotate(turn * dt * 1.8);
    const zoom = axis('zoomOut', 'zoomIn');
    if (zoom) this.controller.zoom(Math.exp(zoom * dt * 1.4));
    const panForward = axis('panForward', 'panBack');
    const panRight = axis('panRight', 'panLeft');
    if (panForward || panRight) this.controller.panGround(panRight * dt * 18, panForward * dt * 18);
  }

  /* ----- frame ----- */

  private heroPosition(lift: number) {
    const hero = this.session!.hero;
    const { x, z } = hero.position;
    return new THREE.Vector3(x, heightAt(x, z) + jumpOffset(hero.motion!) + lift, z);
  }

  private syncCharacters(dt: number) {
    const session = this.session!;
    const views: [string, CharacterView, number][] = [
      [HERO_ID, this.druid, 0],
      ['blight-warden', this.warden, 1],
    ];
    for (const [id, view, shadowIndex] of views) {
      const entity = session.entities.get(id);
      view.root.visible = !!entity;
      if (!entity) continue;
      const { x, z } = entity.position;
      const ground = heightAt(x, z);
      const air = entity.motion ? jumpOffset(entity.motion) : 0;
      view.root.position.set(x, ground + air, z);
      const menu = this.mode === 'menu' && id === HERO_ID;
      const facing = menu ? VISTA_DIRECTION + Math.PI - 0.32 : entity.facing;
      view.root.rotation.y = facing;
      let look: THREE.Vector3 | null = null;
      if (menu && this.time % 9 < 6.5) {
        const camera = this.controller.camera;
        this.raycaster.setFromCamera(new THREE.Vector2(this.pointerParallax.x, this.pointerParallax.y), camera);
        look = this.raycaster.ray.at(Math.max(1, camera.position.distanceTo(view.root.position) - 2.2), new THREE.Vector3());
      } else if (id !== HERO_ID) {
        const hero = session.hero.position;
        if (Math.hypot(hero.x - x, hero.z - z) < 16) look = this.heroPosition(1.6);
      }
      const motion = entity.motion;
      view.update({
        time: this.time,
        dt,
        moving: !this.paused && this.mode === 'game' && (motion?.moving ?? false),
        speed: motion?.speed ?? 4,
        jump: motion?.jump ? motion.jump.elapsed / motion.jump.duration : null,
        look,
      });
      const shadow = this.dynamicShadows[shadowIndex]!;
      shadow.x = x;
      shadow.z = z;
      shadow.rotation = facing;
      shadow.strength = clamp(1 - air * 0.45, 0.3, 1);
      const visual = this.visuals.get(id)!;
      visual.anchor.set(x, ground, z);
      visual.pick.position.set(x, ground + view.height / 2, z);
      visual.pick.updateMatrixWorld();
    }
  }

  /** Golden dust behind a moving or leaping hero (Ultra). */
  private updateTrail(dt: number) {
    const motion = this.session!.hero.motion!;
    if (!this.profile.heroTrail || this.mode !== 'game' || this.paused || !(motion.moving || motion.jump)) return;
    this.trailTimer -= dt;
    if (this.trailTimer > 0) return;
    this.trailTimer = 0.05;
    this.burst.spawn(this.heroPosition(0.2 + Math.random() * 0.9), 2, '#ffd27a', 0.35, 0.35, 1.1, -0.25);
  }

  private updateHighlights() {
    for (const [id, visual] of this.visuals) {
      const selected = this.mode === 'game' && id === this.selected && id !== HERO_ID;
      const hovered = this.mode === 'game' && id === this.hovered;
      const strength = selected ? 0.55 + Math.sin(this.time * 3) * 0.15 : hovered ? 0.35 : 0;
      const value = visual.highlight.value;
      value.w += (strength - value.w) * 0.25;
      if (selected || hovered) {
        const owner = this.session?.entities.get(id)?.owner ?? 'neutral';
        const color = new THREE.Color(SELECTION_COLORS[owner]);
        value.x = color.r;
        value.y = color.g;
        value.z = color.b;
      }
    }
    this.wreath.root.visible = this.mode === 'game' && !!this.selected;
    this.hoverWreath.root.visible = this.mode === 'game' && !!this.hovered && this.hovered !== this.selected;
  }

  private updateHover() {
    if (this.mode !== 'game' || this.paused) {
      this.aim.set(null, null, 0);
      return;
    }
    const point = this.hoverPoint;
    const id = point ? this.pickEntity(point) : null;
    if (id !== this.hovered) {
      this.hovered = id;
      this.hoverWreath.attach(id ? this.visuals.get(id)! : null);
    }
    this.events.hover(id && point ? { id, x: point.x, y: point.y } : null);
    this.renderer.domElement.style.cursor = id ? 'var(--cursor-pointer)' : '';
    const showAim = this.profile.aimArc && point && !id && this.selected === HERO_ID && !this.session!.hero.motion!.moving;
    const ground = showAim ? this.pickGround(point) : null;
    this.aim.set(ground ? this.heroPosition(1.1) : null, ground, this.time);
  }

  private updateLights() {
    const hero = this.heroPosition(0);
    // The shadow box follows the view, which may be panned away from the hero.
    const focus = this.mode === 'menu' ? hero : this.controller.focus;
    // Snapping to shadow texels keeps edges from shimmering while moving.
    const texel = 68 / Math.max(1, this.moon.shadow.mapSize.x);
    const x = Math.round(focus.x / texel) * texel;
    const z = Math.round(focus.z / texel) * texel;
    this.moon.target.position.set(x, 0, z);
    this.moon.position.copy(MOON_LIGHT_DIRECTION).multiplyScalar(70).add(this.moon.target.position);
    const toCamera = this.controller.camera.position.clone().sub(hero).setY(0).normalize();
    // High and in front of the face, so it lifts the hero without burning it out.
    this.heroLight.position.copy(hero).addScaledVector(toCamera, 1.7).add(new THREE.Vector3(0, 3.4, 0));
    this.heroLight.intensity = (this.mode === 'menu' ? 9 : 13) + Math.sin(this.time * 2.3) * 0.6;
    this.shared.focus.value.copy(hero).add(new THREE.Vector3(0, 1.3, 0));
  }

  private updateEnvironment(dt: number) {
    this.environmentTimer -= dt;
    if (this.environmentTimer > 0 || !this.session) return;
    this.environmentTimer = 0.25;
    const p = this.session.hero.position;
    const waterDistance = Math.min(streamInfo(p.x, p.z).distance, Math.hypot(p.x - POND.x, p.z - POND.z) - POND.radius * 0.6);
    let fire = 0;
    for (const object of this.arena.objects) {
      if (object.kind === 'torch' || object.kind === 'brazier') {
        fire = Math.max(fire, 1 - smoothstep(2, 12, Math.hypot(p.x - object.x, p.z - object.z)));
      }
    }
    const enemies = this.session.entities.query({ owner: 'enemy', kind: 'creature' });
    const nearest = Math.min(...enemies.map((e) => Math.hypot(p.x - e.position.x, p.z - e.position.z)), Infinity);
    this.danger = this.danger ? nearest < 17 : nearest < 13;
    this.events.environment({ water: 1 - smoothstep(2, 14, waterDistance), fire, danger: this.danger });
  }

  private frame = (now: number) => {
    const dt = clamp((now - this.last) / 1000, 0, 0.05);
    this.frameStats.fps += (1000 / Math.max(1, now - this.last) - this.frameStats.fps) * 0.05;
    this.last = now;
    this.time += dt;
    this.shared.time.value = this.time;
    const session = this.session;
    if (!session) return;

    if (this.mode === 'game' && !this.paused) {
      this.applyHeld(dt);
      if (session.update(dt)) this.fogTexture.sync(session.fog);
      if (!session.hero.motion!.moving && !session.hero.motion!.path.length) this.destination.hide();
    }
    this.fogTexture.update(dt);
    this.syncCharacters(dt);
    if (this.mode === 'menu') {
      this.controller.menuView(dt, this.heroPosition(0), VISTA_DIRECTION, this.pointerParallax.x, this.pointerParallax.y);
    } else {
      this.controller.update(this.paused ? 0 : dt, session.hero.position);
    }
    this.updateLights();
    this.updateHover();
    this.updateHighlights();
    this.updateEnvironment(dt);
    this.updateTrail(dt);
    for (const element of this.elements) element.update?.(dt, this.time, this.controller.camera);
    this.burst.update(dt);
    this.floating.update(dt);
    this.wreath.update(dt, this.time);
    this.hoverWreath.update(dt, this.time);
    this.destination.update(dt);

    this.renderer.info.reset();
    if (this.post) this.post.render(dt);
    else this.renderer.render(this.scene, this.controller.camera);
    this.frameStats.calls = this.renderer.info.render.calls;
    this.frameStats.triangles = this.renderer.info.render.triangles;
  };

  private resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.post?.setSize(width, height);
    this.controller.resize(width, height);
    this.particleScale.value = height * this.renderer.getPixelRatio() * 0.75;
  }

  private createEnvironment() {
    const scene = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), createSkyMaterial({ value: 0 }));
    const blob = (color: string, intensity: number, position: [number, number, number], radius: number) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 12, 8),
        new THREE.MeshStandardMaterial({ color: '#000000', emissive: color, emissiveIntensity: intensity }),
      );
      mesh.position.set(...position);
      scene.add(mesh);
    };
    scene.add(sky);
    blob('#dfe6ff', 6, [4, 6, -3], 0.9);
    blob('#ff8a3c', 3, [-6, -0.5, 3], 1.2);
    blob('#38d8c8', 1.5, [3, -1, 6], 1.1);
    const generator = new THREE.PMREMGenerator(this.renderer);
    const texture = generator.fromScene(scene, 0.03).texture;
    generator.dispose();
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
    return texture;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.observer?.disconnect();
    window.removeEventListener('pointermove', this.trackPointer);
    this.input?.dispose();
    this.sessionSubscriptions.forEach((off) => off());
    this.post?.dispose();
    this.floating.dispose();
    this.wreath.dispose();
    this.hoverWreath.dispose();
    this.destination.dispose();
    this.aim?.dispose();
    this.burst?.dispose();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const material of materials) {
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
        material.dispose();
      }
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
    });
    for (const visual of this.visuals.values()) visual.pick.geometry.dispose();
    this.normalMaps.forEach((texture) => textures.add(texture));
    textures.forEach((texture) => texture.dispose());
    if (this.ctx) disposeTextureLibrary(this.ctx.textures);
    this.environment?.dispose();
    this.fogTexture.dispose();
    this.moon.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
