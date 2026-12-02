// Keyboard and pointer input. Held keys give steering and pedals; one-shot presses (start,
// restart, pause, mute) are queued as bit flags and taken once by the loop, so a press between
// two frames is never lost and never counted twice. The on-screen pedals and steering buttons
// let the game be driven with a mouse or a touch screen too.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput() {
  const keys = { left: false, right: false, up: false, down: false };
  const buttons = { left: false, right: false, gas: false, brake: false };
  let actions = 0;

  function keyDown(event) {
    if (LEFT.has(event.code)) keys.left = true;
    else if (RIGHT.has(event.code)) keys.right = true;
    else if (UP.has(event.code)) keys.up = true;
    else if (DOWN.has(event.code)) keys.down = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  }
  function keyUp(event) {
    if (LEFT.has(event.code)) keys.left = false;
    else if (RIGHT.has(event.code)) keys.right = false;
    else if (UP.has(event.code)) keys.up = false;
    else if (DOWN.has(event.code)) keys.down = false;
  }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', () => {
    keys.left = keys.right = keys.up = keys.down = false;
    buttons.left = buttons.right = buttons.gas = buttons.brake = false;
  });

  // The renderer draws the buttons and reports which one a pointer is over; bindButton
  // wires a screen rectangle to one of the four held buttons.
  const zones = [];
  function bindButton(rect, name) {
    zones.push({ rect, name });
  }
  function pointerAt(x, y, down) {
    for (const zone of zones) {
      const r = zone.rect;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        buttons[zone.name] = down;
        return true;
      }
    }
    return false;
  }

  return {
    zones,
    bindButton,
    /** -1 for left, 1 for right, 0 for neither or both. */
    steer() {
      return ((keys.right || buttons.right) ? 1 : 0) - ((keys.left || buttons.left) ? 1 : 0);
    },
    /** 1 for gas, -1 for brake/reverse, 0 for neither. */
    throttle() {
      if (keys.up || buttons.gas) return 1;
      if (keys.down || buttons.brake) return -1;
      return 0;
    },
    /** One-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** A pointer press: a button takes it, anything else confirms (start / restart). */
    press(x, y) {
      if (!pointerAt(x, y, true)) actions |= ACTION_CONFIRM;
    },
    release(x, y) {
      pointerAt(x, y, false);
      buttons.left = buttons.right = buttons.gas = buttons.brake = false;
    },
    get buttons() {
      return buttons;
    },
  };
}
