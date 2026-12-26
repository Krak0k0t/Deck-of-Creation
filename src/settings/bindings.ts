/**
 * Rebindable keyboard and mouse actions. Codes are `KeyboardEvent.code`
 * values or `Mouse0..2`, optionally prefixed with `Shift+`.
 */
export const ACTIONS = [
  'moveForward',
  'moveBack',
  'moveLeft',
  'moveRight',
  'jump',
  'select',
  'orbit',
  'pan',
  'recenter',
  'rotateLeft',
  'rotateRight',
  'zoomIn',
  'zoomOut',
  'panForward',
  'panBack',
  'panLeft',
  'panRight',
  'endTurn',
  'cycle',
  'pause',
  'fullscreen',
] as const;

export type ActionId = (typeof ACTIONS)[number];
export type Bindings = Record<ActionId, string[]>;

export const DEFAULT_BINDINGS: Bindings = {
  moveForward: ['KeyW'],
  moveBack: ['KeyS'],
  moveLeft: ['KeyA'],
  moveRight: ['KeyD'],
  jump: ['Mouse2', 'Space'],
  select: ['Mouse0'],
  orbit: ['Mouse0'],
  pan: ['Mouse1', 'Shift+Mouse0'],
  recenter: ['KeyC', 'KeyV'],
  rotateLeft: ['KeyQ'],
  rotateRight: ['KeyE'],
  zoomIn: ['Equal'],
  zoomOut: ['Minus'],
  panForward: ['ArrowUp'],
  panBack: ['ArrowDown'],
  panLeft: ['ArrowLeft'],
  panRight: ['ArrowRight'],
  endTurn: ['Enter'],
  cycle: ['Tab'],
  pause: ['Escape', 'KeyP'],
  fullscreen: ['KeyF'],
};

/** Drag actions are mouse-only; they may share a button with click actions. */
export const DRAG_ACTIONS: readonly ActionId[] = ['orbit', 'pan'];
export const MOUSE_ONLY: readonly ActionId[] = ['orbit', 'pan', 'select'];
export const KEYBOARD_ONLY: readonly ActionId[] = [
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
export const BINDING_SLOTS = 2;

export const isMouseCode = (code: string) => code.includes('Mouse');

export function canBind(action: ActionId, code: string) {
  if (code === 'Escape') return action === 'pause';
  if (MOUSE_ONLY.includes(action)) return isMouseCode(code);
  if (KEYBOARD_ONLY.includes(action)) return !isMouseCode(code);
  return true;
}

function conflicts(a: ActionId, b: ActionId, code: string) {
  if (!isMouseCode(code)) return true;
  return DRAG_ACTIONS.includes(a) === DRAG_ACTIONS.includes(b);
}

/** Puts `code` into a slot of `action`, taking it away from conflicting actions. */
export function assignBinding(bindings: Bindings, action: ActionId, slot: number, code: string | null): Bindings {
  if (code !== null && !canBind(action, code)) return bindings;
  const next = Object.fromEntries(
    ACTIONS.map((id) => [
      id,
      bindings[id].filter((existing) => !(code !== null && existing === code && conflicts(action, id, code))),
    ]),
  ) as Bindings;
  const own = [...next[action]];
  if (code === null) own.splice(slot, 1);
  else own.splice(Math.min(slot, own.length), own[slot] !== undefined ? 1 : 0, code);
  next[action] = own.slice(0, BINDING_SLOTS);
  return next;
}

export function sanitizeBindings(value: unknown): Bindings {
  const input = (value ?? {}) as Partial<Record<ActionId, unknown>>;
  return Object.fromEntries(
    ACTIONS.map((id) => {
      const codes = input[id];
      return [
        id,
        Array.isArray(codes)
          ? codes.filter((c): c is string => typeof c === 'string' && canBind(id, c)).slice(0, BINDING_SLOTS)
          : [...DEFAULT_BINDINGS[id]],
      ];
    }),
  ) as Bindings;
}

export const mouseCode = (button: number, shift: boolean) => `${shift ? 'Shift+' : ''}Mouse${button}`;

/** Actions bound to a mouse press, preferring the Shift variant when held. */
export function mouseActions(bindings: Bindings, button: number, shift: boolean): ActionId[] {
  const match = (code: string) => ACTIONS.filter((id) => bindings[id].includes(code));
  const shifted = shift ? match(mouseCode(button, true)) : [];
  return shifted.length ? shifted : match(mouseCode(button, false));
}

export const keyActions = (bindings: Bindings, code: string) => ACTIONS.filter((id) => bindings[id].includes(code));

const KEY_LABELS: Record<string, string> = {
  Space: 'Space',
  Escape: 'Esc',
  Enter: 'Enter',
  Tab: 'Tab',
  Equal: '+',
  Minus: '−',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'Shift',
  ShiftRight: 'R-Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'R-Ctrl',
  AltLeft: 'Alt',
  AltRight: 'R-Alt',
};

/** Short label; mouse buttons come from the dictionary (`names`). */
export function formatCode(code: string, names: readonly [string, string, string]) {
  const shift = code.startsWith('Shift+');
  const base = shift ? code.slice(6) : code;
  let label = base.startsWith('Mouse')
    ? (names[Number(base.slice(5))] ?? base)
    : (KEY_LABELS[base] ?? base.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num '));
  if (shift) label = `Shift + ${label}`;
  return label;
}
