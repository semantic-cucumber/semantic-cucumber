import type { Adapters } from '@semantic-cucumber/system/adapters';

export function testIdSelector(value: string): string {
  return `[data-testid="${value.replace(/"/gu, '\\"')}"]`;
}

/** The CSS a locator says plainly, a CSS selector or a test id: the pages, the browser and the report must read the same. */
export function plainCss(locator: Pick<Adapters.SerializedLocator, 'kind'> & { readonly value?: string }): string | undefined {
  if (locator.value === undefined) return undefined;
  if (locator.kind === 'css') return locator.value;
  return locator.kind === 'testId' ? testIdSelector(locator.value) : undefined;
}
