import type { Adapters } from '@semantic-cucumber/system/adapters';

/** A locator as a message names it: `the button "Pay"`, `the element testId "cart"`. */
export function describedTarget(locator: Adapters.SerializedLocator): string {
  if (locator.kind === 'role') return locator.name === undefined ? `the ${locator.role}` : `the ${locator.role} "${locator.name}"`;
  return `the element ${locator.kind} "${locator.value}"`;
}
