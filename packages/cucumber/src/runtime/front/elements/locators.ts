import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { AriaRole } from './aria-roles';

type Locator = Adapters.SerializedLocator;

/** A locator the browser itself resolves, by CSS or a test id: what a container, such as the scope of a page, is found by. */
export interface PlainLocator<Kind extends 'css' | 'testId' = 'css' | 'testId'> {
  readonly kind: Kind;
  readonly value: string;
}

/**
 * **How to find** an element: locators, plain data that the driver resolves to its own
 * engine — the lib never speaks Playwright. `UI.by.` answers « how to find it », `UI.components.` « what it is ».
 */
export const By = {
  /**
   * ARIA role and accessible name — the name computed from the text, `aria-label`, `aria-labelledby`
   * or `title`. Matched exactly unless `{ exact: false }` asks for a substring.
   */
  role(role: AriaRole, name?: string | { name?: string; exact?: boolean }): Locator {
    const options = typeof name === 'string' ? { name } : (name ?? {});
    return {
      kind: 'role',
      role,
      ...(options.name === undefined ? {} : { name: options.name }),
      ...(options.exact === false ? { exact: false } : {}),
    };
  },
  /** A field by a part of its `<label>` or `aria-label`, the whole of it with `{ exact: true }`. */
  label(value: string, options: { exact?: boolean } = {}): Locator {
    return { kind: 'label', value, ...(options.exact === true ? { exact: true } : {}) };
  },
  /** An element by the text it shows. */
  text(value: string): Locator {
    return { kind: 'text', value };
  },
  /** `data-testid` — the most stable locator across refactors. */
  testId(value: string): PlainLocator<'testId'> {
    return { kind: 'testId', value };
  },
  /** A CSS selector. Explicit on purpose: a class is style, and changes with the design. */
  css(value: string): PlainLocator<'css'> {
    return { kind: 'css', value };
  },
};
