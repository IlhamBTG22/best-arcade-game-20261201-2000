// Keyboard and mouse input. Held keys give a steering vector and a fire flag, read every
// simulation step so the ship answers in the same frame; one-shot presses (start, pause) are
// queued as bit flags and taken once by the loop, so a press between two frames is never lost
// and never counted twice. Moving the mouse steers the ship toward the pointer; holding the
// mouse button fires, exactly like holding Space.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const FIRE = new Set(['Space', 'KeyZ', 'KeyJ']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target, toField) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let fireKey = false;
  let firePointer = false;
  let actions = 0;
  // The pointer's place on the field, and when it last moved: a fresh pointer steers the ship,
  // a stale one leaves the keyboard in charge.
  const pointer = { x: 0, y: 0, seen: false, freshAt: -Infinity };

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (FIRE.has(event.code)) {
      fireKey = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (FIRE.has(event.code)) fireKey = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    fireKey = false;
    firePointer = false;
  });

  target.addEventListener('pointermove', (event) => {
    const point = toField(event.clientX, event.clientY);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.seen = true;
    pointer.freshAt = performance.now();
  });
  target.addEventListener('pointerdown', (event) => {
    const point = toField(event.clientX, event.clientY);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.seen = true;
    pointer.freshAt = performance.now();
    firePointer = true;
    actions |= ACTION_CONFIRM;
    target.setPointerCapture?.(event.pointerId);
  });
  target.addEventListener('pointerup', () => {
    firePointer = false;
  });
  target.addEventListener('pointercancel', () => {
    firePointer = false;
  });

  return {
    /** The steering vector from held keys: x and y each -1, 0 or 1. */
    axis() {
      return { x: (right ? 1 : 0) - (left ? 1 : 0), y: (down ? 1 : 0) - (up ? 1 : 0) };
    },
    /** Whether the player is holding fire right now (Space, Z, J or the mouse button). */
    firing() {
      return fireKey || firePointer;
    },
    /** The pointer target when it moved within the last 4 seconds, else null. */
    pointerTarget() {
      return pointer.seen && performance.now() - pointer.freshAt < 4000 ? pointer : null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
