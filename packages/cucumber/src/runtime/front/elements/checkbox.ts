import { DISABLED_SOURCE } from '@semantic-cucumber/replay/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { ACCESSIBLE_NAME_SOURCE, LABELS_OR_TEXT_SOURCE } from './accessible-name';
import { CLICK_REACH_SOURCE, DISPLAYED_SOURCE, labelLocator, UNREACHED, type ClickReach } from './click-reach';

/**
 * What a `UI.components.checkbox` reads. `checked` is `'mixed'` for a box partly ticked, which is neither checked nor unchecked.
 * `label` names the box in a failed check: a box shows no text of its own that would.
 */
export interface CheckboxReading {
  readonly label: string;
  readonly checked: boolean | 'mixed';
  readonly enabled: boolean;
}

/**
 * The reading of a checkbox or a switch, as source run in the page. A native checkbox or radio is read by its own
 * `checked`, which ARIA in HTML puts before `aria-checked`, forbidden on it; any other element by `aria-checked`. A box
 * is mixed when partly ticked (`indeterminate`, `aria-checked="mixed"`), never a switch nor a radio, which ARIA reads as
 * off then. The label follows the order of the accessible name: `aria-labelledby`, whose ids are looked up in the root
 * the box stands in (a shadow root included) then in the document, `aria-label`, the label elements, its own text, its
 * `title`, as the browser names it (`ACCESSIBLE_NAME_SOURCE`).
 */
export const CHECKBOX_READING_SOURCE =
  '(element) => { ' +
  "const type = String(element.type || '').toLowerCase(); " +
  "const native = element.tagName === 'INPUT' && (type === 'checkbox' || type === 'radio'); " +
  "const role = (element.getAttribute('role') || '').toLowerCase(); " +
  "const twoStates = role === 'switch' || role === 'radio' || type === 'radio'; " +
  "const mixed = !twoStates && (native ? element.indeterminate === true : element.getAttribute('aria-checked') === 'mixed'); " +
  "const checked = mixed ? 'mixed' : native ? element.checked === true : element.getAttribute('aria-checked') === 'true'; " +
  `const label = (${ACCESSIBLE_NAME_SOURCE})(element, ${LABELS_OR_TEXT_SOURCE}); ` +
  `return { label, checked, enabled: !(${DISABLED_SOURCE})(element) }; }`;

/**
 * Whether a box is shown, as source run in the page: itself, or a label of it that the browser displays. A front often
 * hides the box and draws its own on the label, which the user sees and ticks, and only the box knows whether it is
 * ticked. What a click reaches is another question: a disabled box no click reaches is on screen all the same.
 */
export const CHECKBOX_SHOWN_SOURCE =
  `(element) => { const displayed = (${DISPLAYED_SOURCE}); ` +
  'return displayed(element) || Array.from(element.labels || []).some(displayed); }';

/** Shown whatever the page displays of it: nothing of an element tells whether what the page draws for it shows. */
export const SHOWN_WHATEVER_DISPLAYED_SOURCE = '() => true';

/** What `actor.check` and `uncheck` read of a declared box: its state, and how a click reaches it. */
export interface BoxState {
  readonly label: string;
  readonly checked: boolean | 'mixed';
  readonly enabled: boolean;
  readonly reach: ClickReach;
}

/** The state of a box as source run in the page, whatever reading the page declared for it. */
export const BOX_STATE_SOURCE =
  `(element) => { const read = (${CHECKBOX_READING_SOURCE})(element); ` +
  `return { label: read.label, checked: read.checked, enabled: read.enabled, reach: (${CLICK_REACH_SOURCE})(element) }; }`;

/** A gesture that ticks or unticks a box: on the box itself, or a click elsewhere that acts on it. */
export type BoxGesture = { readonly verb: 'check' | 'uncheck'; readonly target: Adapters.SerializedLocator } | { readonly verb: 'click'; readonly target: Adapters.SerializedLocator; readonly actsOn: Adapters.SerializedLocator };

/**
 * How `actor.check` (`want` true) or `uncheck` brings a declared box to the state asked, or why it cannot. A disabled
 * box is refused at once, where the gesture would wait for it until the step times out. A box a click reaches is
 * ticked by the driver, which leaves alone a box already so; else a click toggles it, through a label that shows or
 * what the box declares the user clicks (`toggleWith`), only when its state must change. Undefined when nothing is to
 * be done.
 */
export function boxGesture(box: Adapters.SerializedLocator, state: BoxState, want: boolean, declared: { readonly name?: string; readonly toggleWith?: Adapters.SerializedLocator } = {}): BoxGesture | undefined {
  const gesture = want ? 'check' : 'uncheck';
  const named = boxGestureNamed(want, state, declared);
  if (!state.enabled) throw new Error(`${named}: the checkbox is disabled, so it cannot be ${want ? 'checked' : 'unchecked'}.`);
  if ('self' in state.reach) return { verb: gesture, target: box };
  if (state.checked === want) return undefined;
  if ('label' in state.reach) return { verb: 'click', target: labelLocator(state.reach.label), actsOn: box };
  if (declared.toggleWith !== undefined) return { verb: 'click', target: declared.toggleWith, actsOn: box };
  throw new Error(
    `${named}: the checkbox ${UNREACHED}. ` +
      `Declare what the user clicks with UI.components.checkbox('${declared.name ?? '…'}', { toggleWith: UI.by.… }).`,
  );
}

/** How a failure names the gesture on a box: by the name it was declared with, else by its label. */
export function boxGestureNamed(want: boolean, state: Pick<BoxState, 'label'>, declared: { readonly name?: string }): string {
  return `${want ? 'check' : 'uncheck'} "${declared.name ?? state.label}"`;
}
