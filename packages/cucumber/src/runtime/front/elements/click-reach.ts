import type { Adapters } from '@semantic-cucumber/system/adapters';
import { By } from './locators';

/**
 * How a click reaches a box or a radio, as the page lays it out: on the control itself, else through a label that
 * shows, which the HTML ties to it, else not at all. A front often hides the control and draws its own (Bootstrap's
 * `btn-check`, a CSS switch, stars): the browser driver waits for a hidden control until the step times out, where a
 * user clicks its label. A label is designated by what tells it apart: the `label[for]` of its control when it is the
 * only one, its own id, the id of the control it holds, else its text. A gesture acts on one element on screen, and
 * a label only screen readers get is on screen for the browser: a `for` two labels share would fail the gesture on a
 * locator the user never wrote.
 */
export type ClickReach =
  | { readonly self: true }
  | { readonly label: { readonly for: string } | { readonly id: string } | { readonly holds: string } | { readonly text: string } }
  | { readonly hidden: true };

/** Whether the browser displays an element, as source run in the page: a box that is not empty, and no style that hides it. */
export const DISPLAYED_SOURCE =
  '(node) => { ' +
  'const box = node.getBoundingClientRect(); ' +
  'if (box.width === 0 || box.height === 0) return false; ' +
  "return typeof node.checkVisibility !== 'function' || node.checkVisibility({ visibilityProperty: true }); }";

/**
 * The reach of a control, as source run in the page. A control is hidden only by what is its own: an empty box, a style
 * that hides it, `pointer-events: none`, or the `clip` of an element laid out of the flow, which shows nothing of it
 * (Bootstrap's `btn-check`, a `sr-only` label). One covered for a moment (a fixed header, an overlay going away) is left to
 * the driver, which scrolls and waits as it always did. Never changes the page, which the replay and the application
 * observe.
 */
export const CLICK_REACH_SOURCE =
  '(element) => { ' +
  'const view = element.ownerDocument.defaultView; ' +
  `const displayed = (${DISPLAYED_SOURCE}); ` +
  'const reachable = (node) => { ' +
  'if (!displayed(node)) return false; ' +
  'const style = view.getComputedStyle(node); ' +
  "if (style.pointerEvents === 'none') return false; " +
  "return !style.clip || style.clip === 'auto' || style.position !== 'absolute'; }; " +
  'if (reachable(element)) return { self: true }; ' +
  'const label = element.labels ? Array.from(element.labels).find(reachable) : undefined; ' +
  'if (label === undefined) return { hidden: true }; ' +
  "const escaped = (text) => (typeof CSS === 'object' && CSS.escape ? CSS.escape(text) : text); " +
  'const root = element.getRootNode(); ' +
  "const tied = element.id && typeof root.querySelectorAll === 'function' ? Array.from(root.querySelectorAll('label[for=\"' + escaped(element.id) + '\"]')) : []; " +
  'if (tied.length === 1 && tied[0] === label) return { label: { for: element.id } }; ' +
  'if (label.id) return { label: { id: label.id } }; ' +
  'if (element.id && label.contains(element)) return { label: { holds: element.id } }; ' +
  "const text = (label.textContent || '').replace(/\\s+/g, ' ').trim(); " +
  "return text === '' ? { hidden: true } : { label: { text } }; }";

/** A text as a CSS string, quoted and escaped, for an attribute selector. */
export function cssString(text: string): string {
  return `"${text.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"').replace(/\n/gu, '\\a ')}"`;
}

/** Where the actor clicks a label that shows, inside the element that holds the control when one does, a radio's group. */
export function labelLocator(label: Extract<ClickReach, { label: unknown }>['label'], within?: Adapters.SerializedLocator): Adapters.SerializedLocator {
  const scoped = (locator: Adapters.SerializedLocator): Adapters.SerializedLocator => (within === undefined ? locator : { ...locator, within });
  if ('for' in label) return scoped(By.css(`label[for=${cssString(label.for)}]`));
  if ('id' in label) return scoped(By.css(`label[id=${cssString(label.id)}]`));
  if ('holds' in label) return scoped(By.css(`label:has([id=${cssString(label.holds)}])`));
  return scoped(By.text(label.text));
}

/** Why a click reaches no control: what the failures of `choose`, `check` and `uncheck` say before naming the remedy. */
export const UNREACHED = 'cannot be clicked, its input being hidden and no visible label carrying it';
