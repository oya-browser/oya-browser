/** Classify real native stacking without moving a shield, personal view or owned page. */
import type { BrowserWindow, BrowserView, Rectangle } from 'electron';
import type { AppServices } from '../app/services.ts';
import type { NativePage } from '../native/index.ts';
/** A native browser layer is distinct from an overlay inside the web document. */
export type DebugObstruction = 'browser_control_shield' | 'native_occlusion';
/** A background page belongs to its own shell. A standalone popup has no shell shield. */
export function debugMouseTarget({ electron, windows }: Pick<AppServices, 'electron' | 'windows'>, page: NativePage) {
  const window = electron.BrowserWindow.fromWebContents(page.webContents);
  if (!window || window.isDestroyed()) throw Error('The owned Oya window is no longer available.');
  const shield = windows?.fromContents(window.webContents)?.shield.view ?? null;
  return {
    window,
    ...inspectDebugMouseSurface(window, page, shield),
    activate: () => electron.app.focus({ steal: true }),
  };
}
/** Exact native identities establish ownership; overlapping mounted views establish obstruction. */
export function inspectDebugMouseSurface(window: BrowserWindow, page: NativePage, shield: BrowserView | null) {
  const views = window.getBrowserViews(),
    index = views.findIndex((view) => view.webContents === page.webContents);
  if (index < 0 && window.webContents !== page.webContents) throw Error('The owned native page is no longer mounted.');
  const size = window.getContentSize(),
    bounds = index < 0 ? { x: 0, y: 0, width: size[0], height: size[1] } : views[index].getBounds();
  const above = views.slice(index + 1).filter((view) => overlapsDebugSurface(bounds, view.getBounds()));
  return { bounds, obstruction: classifyOverlap(above, shield) };
}
/** Names what is above the page: the shield alone, or anything else. Either way the click goes to the page itself. */
function classifyOverlap(above: BrowserView[], shield: BrowserView | null): DebugObstruction | undefined {
  if (!above.length) return undefined;
  return above.length === 1 && above[0] === shield ? 'browser_control_shield' : 'native_occlusion';
}
/** Nonoverlapping native surfaces cannot prevent this owned view's pointer routing. */
function overlapsDebugSurface(a: Rectangle, b: Rectangle): boolean {
  return (
    a.width > 0 &&
    a.height > 0 &&
    b.width > 0 &&
    b.height > 0 &&
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
