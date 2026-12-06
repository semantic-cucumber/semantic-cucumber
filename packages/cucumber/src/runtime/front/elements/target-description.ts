import type { SerializedLocator } from '@semantic-cucumber/system';

/** A locator as a message names it: `the button "Pay"`, `the element testId "cart"`. */
export function describedTarget(locator: SerializedLocator): string {
  if (locator.kind === 'role') return locator.name === undefined ? `the ${locator.role}` : `the ${locator.role} "${locator.name}"`;
  return `the element ${locator.kind} "${locator.value}"`;
}
