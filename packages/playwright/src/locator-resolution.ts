import type { Locator, Page } from 'playwright';
import type { Adapters } from '@semantic-cucumber/system/adapters';

/** The library's locator, data, resolved by Playwright's engine on the page or inside the element it names. */
export function resolvedLocator(page: Page, locator: Adapters.SerializedLocator): Locator {
  const root: Page | Locator = locator.within === undefined ? page : resolvedLocator(page, locator.within);
  return (locator.has ?? []).reduce(
    (kept, filter) => kept.filter({ has: page.locator(filter.select, { hasText: exactly(filter.text) }) }),
    ofKind(root, locator),
  );
}

/**
 * What a gesture acts on: strict, as Playwright is by default, a gesture on one of several visible elements failing
 * rather than acting on the first. A copy kept hidden for another screen size is left out, the user could not reach it.
 */
export function onScreen(page: Page, locator: Adapters.SerializedLocator): Locator {
  return resolvedLocator(page, locator).filter({ visible: true });
}

function ofKind(root: Page | Locator, locator: Adapters.SerializedLocator): Locator {
  switch (locator.kind) {
    case 'css':
      return root.locator(locator.value);
    case 'testId':
      return root.getByTestId(locator.value);
    case 'role':
      // Exact by default: a substring match makes 'Confirm' also find « Confirm deletion ».
      return root.getByRole(locator.role as Parameters<Page['getByRole']>[0], { name: locator.name, exact: locator.exact ?? true });
    case 'label':
      // A part is enough, as a label often runs on ("Gift wrapping €4.00 per parcel"): a gesture that finds several
      // elements fails, so "Password" finding "Show password" too is said, never acted on by chance.
      return root.getByLabel(locator.value, { exact: locator.exact ?? false });
    case 'text':
      return root.getByText(locator.value);
  }
}

/** The whole text, as a list's field reads it: "Bob" is not "Bobby". */
function exactly(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}
