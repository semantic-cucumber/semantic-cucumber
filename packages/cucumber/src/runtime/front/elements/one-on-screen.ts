import type { Selector } from './dom';
import { locatorOf } from './element-handles';
import { SINGLE_ELEMENT_KINDS, type Kind } from './kinds';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { describedTarget } from './target-description';

/** Whether an element is declared as one: a button, a link, a field, a box, a group of radios. */
export function isDeclaredAsOne(element: Selector | undefined): element is Selector {
  return element !== undefined && (SINGLE_ELEMENT_KINDS as readonly Kind[]).includes(element.kind);
}

/** Fails the reading of an element declared as one and found several times on screen: none of them is the one meant. */
export function refuseSeveralOnScreen(element: Selector | undefined, shown: readonly unknown[]): void {
  if (isDeclaredAsOne(element) && shown.length > 1) throw severalOnScreen(locatorOf(element), shown.length);
}

/** What a gesture or a reading says of a target declared as one element and found several times on screen. */
export function severalOnScreen(locator: Adapters.SerializedLocator, found: number): Error {
  const target = describedTarget(locator);
  return new Error(`${target.charAt(0).toUpperCase()}${target.slice(1)} matches ${found} elements on screen. ${remedyFor(locator)}`);
}

// The remedy depends on how the target was found: a row already chosen, a part of a label, or any other locator.
function remedyFor(locator: Adapters.SerializedLocator): string {
  if (locator.within !== undefined) return 'Give it a locator that tells them apart inside the element it is looked up in.';
  if (locator.kind === 'label' && locator.exact !== true) return "Give the whole label, with UI.by.label('…', { exact: true }), or a more precise locator.";
  return 'Declare it in the actions of its list, or give it a more precise locator.';
}
