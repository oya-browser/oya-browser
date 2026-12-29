/** A click reaches the agent's own page under whatever is mounted above it; a hidden window is refused. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  requireDebugMouseAvailable,
  sendDebugMouse,
  useNativeMouse,
} from '../../../../src/main/browser-debug/native-input.ts';
import type { BrowserWindow } from 'electron';
import type { NativePage } from '../../../../src/main/native/index.ts';
import type { DebugObstruction } from '../../../../src/main/browser-debug/surface.ts';

/** The one field of an input event these tests read. */
interface Sent {
  /** Electron's event name. */ type: string;
}
const bounds = { x: 0, y: 0, width: 900, height: 600 };
let visible = true;
const window = {
  isDestroyed: () => false,
  isVisible: () => visible,
  isMinimized: () => false,
} as unknown as BrowserWindow;

/** A page whose input is recorded, under the given native layer, as if on macOS. */
function setup(obstruction?: DebugObstruction) {
  const events: string[] = [];
  const webContents = {
    /** The page is at 100%. */
    getZoomFactor: () => 1,
    /** Records what reached the page. */
    sendInputEvent(e: Sent) {
      events.push(e.type);
    },
  };
  const page = { webContents } as unknown as NativePage;
  useNativeMouse(() => ({ window, bounds, obstruction }), '/no/addon');
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
  return { page, events };
}

it('sends a click under the control shield to the owned page itself', () => {
  const real = process.platform;
  try {
    const { page, events } = setup('browser_control_shield');
    assert.doesNotThrow(() => requireDebugMouseAvailable(page));
    assert.deepEqual(
      sendDebugMouse(page, { x: 10, y: 20 }, 'mouseClick', () => {}),
      ['mousedown', 'mouseup'],
    );
    assert.deepEqual(events, ['mouseDown', 'mouseUp']);
  } finally {
    Object.defineProperty(process, 'platform', { value: real, configurable: true });
  }
});

it("sends a click under the person's own tab to the owned page itself", () => {
  const real = process.platform;
  try {
    const { page, events } = setup('native_occlusion');
    assert.doesNotThrow(() => requireDebugMouseAvailable(page));
    sendDebugMouse(page, { x: 10, y: 20 }, 'mouseClick', () => {});
    assert.deepEqual(events, ['mouseDown', 'mouseUp']);
  } finally {
    Object.defineProperty(process, 'platform', { value: real, configurable: true });
  }
});

it('refuses a hidden window before anything reaches the page', () => {
  const real = process.platform;
  try {
    const { page, events } = setup('native_occlusion');
    visible = false;
    assert.throws(() => requireDebugMouseAvailable(page), /Show this lane/);
    assert.deepEqual(events, []);
  } finally {
    visible = true;
    Object.defineProperty(process, 'platform', { value: real, configurable: true });
  }
});
