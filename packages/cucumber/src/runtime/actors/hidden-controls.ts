import { BOX_STATE_SOURCE, SHOWN_WHATEVER_DISPLAYED_SOURCE, type BoxState } from '../front/elements/checkbox';
import { reading } from '../front/elements/element-reading';
import { choiceAmong } from '../front/elements/choice/choice-option';
import { radioChoicesOf, type RadioChoices } from '../front/elements/radio-group';
import { describedTarget } from '../front/elements/target-description';
import type { Locator, Selector } from '../front/pages';
import { readUntil } from './screen-readings';

/** Reads once what a selector finds first on the page, undefined while it shows nothing. */
export type ReadOnce = <T>(selector: Selector) => Promise<T | undefined>;

/**
 * The state of a declared box, whatever reading its page declared for it and whatever the page displays of it: a box
 * no click reaches yet is waited for, and one drawn over is ticked by what it declares.
 */
export function boxState(read: ReadOnce, box: Selector): Promise<BoxState | undefined> {
  return read<BoxState>({ ...box, data: reading(BOX_STATE_SOURCE), shownWhen: reading(SHOWN_WHATEVER_DISPLAYED_SOURCE) });
}

/**
 * The state of a box once it shows and, unless the box declares what the user clicks, once a click reaches it: a box
 * opening with its section, or behind a spinner, has no box for a moment. A box still not on screen is left to the
 * driver, which waits for it as for any gesture and says why it gave up.
 */
export function awaitBox(read: ReadOnce, box: Selector): Promise<BoxState | undefined> {
  const declared = box.gestures?.toggleWith !== undefined;
  return readUntil(() => boxState(read, box), (state) => state !== undefined && (declared || !('hidden' in state.reach)));
}

/** Whether the radio `option` designates in a group is checked. */
export async function radioChecked(read: ReadOnce, group: Selector, option: string): Promise<boolean> {
  const choices = await read<RadioChoices>(radioChoicesOf(group));
  return choiceAmong(choices?.options ?? [], option)?.checked === true;
}

/**
 * Waits for a click elsewhere than on a control to leave it in the state asked. The driver checks nothing of the state
 * a plain click leaves, as it does after a check, so the actor reads it, and says so when it does not come.
 */
export async function awaitAfterTheClick(clicked: Locator, reached: () => Promise<boolean>, gesture: string, failure: string): Promise<void> {
  if (!(await readUntil(reached, (done) => done))) throw new Error(`${gesture}: the click on ${describedTarget(clicked)} ${failure}.`);
}
