/** Exact isolated node operations retain identity across all native input awaits. */
import type { NativeScope, NativePoint } from './native-scope.ts';
import type { TargetRead } from './native-target.ts';
import { NATIVE_VALIDATION } from './constants.ts';
import { NOT_READY, StepError } from './step-error.ts';
/** A document-local node capability belongs to one run and one exact native frame. */
export interface NativeSelection {
  /** Native topology and isolated evaluator. */ scope: NativeScope;
  /** Run-specific isolated registry key. */ key: string;
  /** Unforgeable node selection capability. */ token: string;
  /** Read-only assertion snapshot. */ read: TargetRead;
}
/** An operation that could not be done, and why. */
interface Failed {
  /** The end of the sentence the person reads. */ failed: string;
}
/** The run's own slot in this document; a new document has none. */
const SLOT = `const slot=globalThis[p.key];if(!slot||slot.token!==p.token)throw Error('${NOT_READY}');`;
/** Only the exact connected selected node can answer an operation. */
const NODE = `${SLOT}const node=slot.node;if(!node.isConnected)throw Error('${NOT_READY}');`;
/**
 * A page that redraws its form on every key replaces the field being typed into. Typing may go on only in the field
 * that took its place: the old one is gone, this one has the focus, and everything that names it is the same.
 */
const FIELD = `${SLOT}let active=document.activeElement;while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;
const names=n=>[n.getAttribute('name'),n.getAttribute('placeholder'),n.getAttribute('aria-label')].map(v=>v||'');
const same=(a,b)=>a.tagName===b.tagName&&a.type===b.type&&names(a).some(Boolean)&&names(a).join('\\n')===names(b).join('\\n');
if(!slot.node.isConnected&&active&&same(slot.node,active))slot.node=active;const node=slot.node;if(!node.isConnected)throw Error('its target lost focus.');`;
/**
 * Where to press: the middle of the target when that is the target, else the middle of one of its lines or of
 * something in it. An inline link around a block (every search result) has a middle that is empty space. A spot on
 * another control inside it (a card's own Delete button) is the last resort.
 */
const SPOT = `const root=node.getRootNode(),control='a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=menuitem]';
const spots=function*(){yield node.getBoundingClientRect();yield* node.getClientRects();for(const n of [...node.querySelectorAll('*')].slice(0,${NATIVE_VALIDATION.SPOT_NODES}))yield* n.getClientRects();};
let spot=null;for(const r of spots()){if(!r.width||!r.height)continue;const x=r.left+r.width/2,y=r.top+r.height/2,hit=root.elementFromPoint(x,y);if(!hit||(hit!==node&&!node.contains(hit)))continue;
const owner=hit.closest(control);if(!owner||owner===node||!node.contains(owner)){spot={x,y};break;}spot||={x,y};}`;
/** The one enabled option with the recorded label. */
const OPTION = `if(!(node instanceof HTMLSelectElement))throw Error('its target is not a list of options.');if(node.matches(':disabled'))throw Error('its target is disabled.');const options=[...node.options].filter(o=>o.label===p.value);if(options.length!==1||options[0].disabled||options[0].parentElement?.disabled)throw Error('its option is missing, disabled or listed twice.');`;
/** An ordinary file input that takes files now. */
const FILE_INPUT = `if(!(node instanceof HTMLInputElement)||node.type!=='file'||node.webkitdirectory)throw Error('its target does not take a file.');if(node.matches(':disabled'))throw Error('its target is disabled.');`;
/** Explicit native DOM commands, independent of page-world overridden functions. */
const OPERATIONS: Record<string, string> = {
  point: `if(p.scroll)node.scrollIntoView({block:'center',inline:'center',behavior:'instant'});if(node.matches(':disabled'))throw Error('its target is disabled.');${SPOT}if(!spot)throw Error('something on the page covers its target.');return spot;`,
  editable: `if(node.matches(':disabled'))throw Error('its target is disabled.');if(node.readOnly||!(node.isContentEditable||node instanceof HTMLTextAreaElement||node instanceof HTMLInputElement))throw Error('its target does not accept text.');return {type:node.type||'',editable:node.isContentEditable};`,
  focused: `if(active!==node&&!node.contains(active))throw Error('its target lost focus.');return true;`,
  armPointer: `slot.pointerCleanup?.();slot.pointerReached=false;const moved=e=>{if(e.isTrusted){slot.pointerReached=true;slot.pointerCleanup();}};slot.pointerCleanup=()=>node.removeEventListener('mousemove',moved,true);node.addEventListener('mousemove',moved,true);return true;`,
  pointerReached: `return slot.pointerReached===true;`,
  valid: `return true;`,
  fillValue: `if(!(node instanceof HTMLInputElement)||node.matches(':disabled')||node.readOnly)throw Error('its target does not accept text.');node.value=p.value;if(node.value!==p.value)throw Error('its target refused the value.');node.dispatchEvent(new Event('input',{bubbles:true,composed:true}));node.dispatchEvent(new Event('change',{bubbles:true}));return true;`,
  selectable: `${OPTION}return true;`,
  select: `${OPTION}for(const option of node.options)option.selected=option===options[0];node.dispatchEvent(new Event('input',{bubbles:true,composed:true}));node.dispatchEvent(new Event('change',{bubbles:true}));return node.value;`,
  file: `${FILE_INPUT}return {multiple:node.multiple};`,
  upload: `${FILE_INPUT}if(p.files.length>1&&!node.multiple)throw Error('its target takes only one file.');const transfer=new DataTransfer();for(const f of p.files){const raw=atob(f.base64),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));transfer.items.add(new File([bytes],f.name,{type:f.type,lastModified:f.lastModified}));}node.files=transfer.files;node.dispatchEvent(new Event('input',{bubbles:true,composed:true}));node.dispatchEvent(new Event('change',{bubbles:true}));return true;`,
  fileNames: `return [...node.files].map(f=>f.name);`,
};
/** Encode capability and payload and reject unsupported operations before execution. */
export function targetScript(target: NativeSelection, operation: string, params: object = {}): string {
  if (!Object.hasOwn(OPERATIONS, operation)) throw Error('Unsupported native target operation');
  const payload = { ...params, key: target.key, token: target.token };
  const node = operation === 'focused' ? FIELD : NODE;
  // Stock Electron replaces whatever a page script throws with one generic sentence, so the reason comes back as data.
  return `(()=>{const p=${JSON.stringify(payload)};try{${node}${OPERATIONS[operation]}}catch(e){return {failed:String(e.message)}}})()`;
}
/** Read through the exact native frame and document-scoped target, never a repeated selector. */
export async function targetOperation<T>(target: NativeSelection, operation: string, params?: object): Promise<T> {
  const answer = await target.scope.evaluate<T | Failed>(targetScript(target, operation, params));
  if (answer && typeof answer === 'object' && 'failed' in answer) throw new StepError(answer.failed);
  return answer as T;
}
/** Hit-test locally and through the complete frame owner chain before pointer dispatch. */
export async function targetPoint(target: NativeSelection, scroll = false): Promise<NativePoint> {
  return target.scope.point(await targetOperation<NativePoint>(target, 'point', { scroll }), scroll);
}
