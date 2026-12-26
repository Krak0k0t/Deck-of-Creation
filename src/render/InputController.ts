/**
 * Turns mouse, keyboard and touch events into camera gestures and rebindable
 * actions. Drag and click actions may share a button: movement decides.
 */
import { DRAG_ACTIONS, keyActions, mouseActions, type ActionId, type Bindings } from '../settings/bindings';

export interface InputHandlers {
  gesture(): void;
  orbit(dx: number, dy: number): void;
  pan(dx: number, dy: number): void;
  zoom(factor: number): void;
  /** A press action; mouse and touch presses carry canvas coordinates. */
  press(action: ActionId, point: { x: number; y: number } | null, touch: boolean): void;
  hover(point: { x: number; y: number } | null): void;
}

const CONTINUOUS: ActionId[] = [
  'moveForward',
  'moveBack',
  'moveLeft',
  'moveRight',
  'rotateLeft',
  'rotateRight',
  'zoomIn',
  'zoomOut',
  'panForward',
  'panBack',
  'panLeft',
  'panRight',
];

interface PointerTrack {
  x: number;
  y: number;
  startX: number;
  startY: number;
  startTime: number;
  button: number;
  shift: boolean;
  dragged: boolean;
  drag: ActionId | null;
  touch: boolean;
}

export class InputController {
  private readonly held = new Set<string>();
  private readonly pointers = new Map<number, PointerTrack>();
  private gestureUsed = false;
  private cleanup: (() => void)[] = [];

  constructor(
    private readonly element: HTMLElement,
    private bindings: Bindings,
    private readonly handlers: InputHandlers,
  ) {
    const on = <K extends keyof WindowEventMap>(
      target: Window | HTMLElement,
      type: K,
      listener: (event: WindowEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      target.addEventListener(type, listener as EventListener, options);
      this.cleanup.push(() => target.removeEventListener(type, listener as EventListener, options));
    };
    on(element, 'pointerdown', (e) => this.pointerDown(e));
    on(element, 'pointermove', (e) => this.pointerMove(e));
    on(element, 'pointerup', (e) => this.pointerUp(e));
    on(element, 'pointercancel', (e) => this.pointers.delete(e.pointerId));
    on(element, 'pointerleave', () => this.handlers.hover(null));
    on(element, 'wheel', (e) => this.wheel(e), { passive: false });
    on(element, 'contextmenu', (e) => e.preventDefault());
    on(window, 'keydown', (e) => this.keyDown(e));
    on(window, 'keyup', (e) => this.held.delete(e.code));
    on(window, 'blur', () => this.reset());
    element.style.touchAction = 'none';
  }

  setBindings(bindings: Bindings) {
    this.bindings = bindings;
    this.held.clear();
  }

  reset() {
    this.held.clear();
    this.pointers.clear();
    this.gestureUsed = false;
  }

  isHeld(action: ActionId) {
    return this.bindings[action].some((code) => this.held.has(code));
  }

  private local(event: PointerEvent | WheelEvent) {
    const rect = this.element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private pointerDown(event: PointerEvent) {
    this.handlers.gesture();
    if (event.button === 1) event.preventDefault();
    this.element.setPointerCapture?.(event.pointerId);
    const touch = event.pointerType === 'touch';
    const { x, y } = this.local(event);
    const drag = touch
      ? 'orbit'
      : (mouseActions(this.bindings, event.button, event.shiftKey).find((a) => DRAG_ACTIONS.includes(a)) ?? null);
    this.pointers.set(event.pointerId, {
      x,
      y,
      startX: x,
      startY: y,
      startTime: performance.now(),
      button: event.button,
      shift: event.shiftKey,
      dragged: false,
      drag,
      touch,
    });
    if (this.pointers.size >= 2) this.gestureUsed = true;
  }

  private touchPair() {
    const [a, b] = [...this.pointers.values()];
    return { cx: (a!.x + b!.x) / 2, cy: (a!.y + b!.y) / 2, spread: Math.hypot(a!.x - b!.x, a!.y - b!.y) };
  }

  private pointerMove(event: PointerEvent) {
    const point = this.local(event);
    const track = this.pointers.get(event.pointerId);
    if (!track) {
      if (event.pointerType === 'mouse') this.handlers.hover(point);
      return;
    }
    if (track.touch && this.pointers.size === 2) {
      const before = this.touchPair();
      track.x = point.x;
      track.y = point.y;
      const after = this.touchPair();
      if (before.spread > 0 && after.spread > 0) this.handlers.zoom(before.spread / after.spread);
      this.handlers.pan(after.cx - before.cx, after.cy - before.cy);
      return;
    }
    const dx = point.x - track.x;
    const dy = point.y - track.y;
    track.x = point.x;
    track.y = point.y;
    const threshold = track.touch ? 11 : 4;
    if (!track.dragged && Math.hypot(point.x - track.startX, point.y - track.startY) < threshold) return;
    track.dragged = true;
    // After a two-finger gesture the remaining finger must not orbit.
    if (track.touch && this.gestureUsed) return;
    if (track.drag === 'orbit') this.handlers.orbit(dx, dy);
    else if (track.drag === 'pan') this.handlers.pan(dx, dy);
  }

  private pointerUp(event: PointerEvent) {
    const track = this.pointers.get(event.pointerId);
    this.pointers.delete(event.pointerId);
    if (!track) return;
    const point = { x: track.x, y: track.y };
    if (track.touch) {
      const tap = !track.dragged && !this.gestureUsed && performance.now() - track.startTime < 500;
      if (tap) this.handlers.press('select', point, true);
    } else if (!track.dragged || !track.drag) {
      // Buttons without a drag action click even if the mouse moved a little.
      for (const action of mouseActions(this.bindings, track.button, track.shift)) {
        if (!DRAG_ACTIONS.includes(action)) this.handlers.press(action, point, false);
      }
    }
    if (!this.pointers.size) this.gestureUsed = false;
  }

  private wheel(event: WheelEvent) {
    event.preventDefault();
    this.handlers.gesture();
    const delta = event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
    this.handlers.zoom(Math.exp(Math.max(-300, Math.min(300, delta)) * 0.0011));
  }

  private keyDown(event: KeyboardEvent) {
    this.handlers.gesture();
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, select, textarea')) return;
    // Let focused buttons receive their own activation keys.
    if (target?.closest('button') && (event.code === 'Space' || event.code === 'Enter')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const actions = keyActions(this.bindings, event.code);
    if (!actions.length) return;
    event.preventDefault();
    this.held.add(event.code);
    if (event.repeat) return;
    for (const action of actions) {
      if (!CONTINUOUS.includes(action)) this.handlers.press(action, null, false);
    }
  }

  dispose() {
    this.cleanup.forEach((remove) => remove());
    this.cleanup = [];
  }
}
