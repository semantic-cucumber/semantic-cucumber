import type { Adapters } from '@semantic-cucumber/system/adapters';
import { By } from './locators';
import type { Actionable, Selector } from './dom';

const ELEMENT = Symbol.for('semantic-cucumber.dom-element');

/**
 * A page exposes one handle per element, read by `Then.Fact(…).holdsIn` and acted on by the actor:
 * the observable carries the element it reads, so that one declaration serves both.
 */
export function withElement<O>(observable: O, selector: Selector): O {
  if (typeof observable === 'object' && observable !== null) {
    Object.defineProperty(observable, ELEMENT, { value: selector, configurable: true });
  }
  return observable;
}

/**
 * A handle taken before the driver is plugged in, as a step module does at its loading (`hides(Page.adminTools)`):
 * it gives its element at once, and builds the observable only when read.
 */
export function deferredHandle<O extends object>(selector: Selector, build: () => O): O {
  let built: O | undefined;
  const real = (): O => (built ??= build());
  return new Proxy({} as O, {
    get: (_target, key) => {
      if (key === ELEMENT) return selector;
      const value: unknown = Reflect.get(real(), key);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(real()) : value;
    },
    has: (_target, key) => key === ELEMENT || Reflect.has(real(), key),
    set: (_target, key, value) => Reflect.set(real(), key, value),
    defineProperty: (_target, key, descriptor) => Reflect.defineProperty(real(), key, descriptor),
    ownKeys: () => Reflect.ownKeys(real()),
    getOwnPropertyDescriptor: (_target, key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(real(), key);
      return descriptor === undefined ? undefined : { ...descriptor, configurable: true };
    },
    getPrototypeOf: () => Reflect.getPrototypeOf(real()),
  });
}

/** The element a page handle reads, when it is one. */
export function elementOf(handle: unknown): Selector | undefined {
  if (typeof handle !== 'object' || handle === null) return undefined;
  return (handle as Record<symbol, Selector | undefined>)[ELEMENT];
}

const LOCATOR_KINDS: readonly string[] = ['css', 'testId', 'role', 'label', 'text'];

export function isLocator(subject: unknown): subject is Adapters.SerializedLocator {
  return typeof subject === 'object' && subject !== null && LOCATOR_KINDS.includes((subject as { kind?: unknown }).kind as string);
}

/** A `UI.components` element given as it is, outside any page. */
export function isSelector(subject: unknown): subject is Selector {
  return typeof subject === 'object' && subject !== null && typeof (subject as Selector).data === 'function' && 'select' in subject;
}

/** The element a handle reads or a `UI.components` element is; undefined for a locator. */
export function elementGiven(subject: unknown): Selector | undefined {
  return elementOf(subject) ?? (isSelector(subject) ? subject : undefined);
}

/**
 * The locator the driver is given for what a gesture acts on. An element is located by what it selects: passed on as
 * it is, its kind (`BUTTON`) would reach the driver as a locator kind it knows nothing of.
 */
export function locatorOf(subject: Actionable): Adapters.SerializedLocator {
  const element = elementGiven(subject);
  if (element !== undefined) return typeof element.select === 'string' ? By.css(element.select) : element.select;
  if (isLocator(subject)) return subject;
  throw new Error(
    `A gesture acts on an element declared with UI.components.* or a locator UI.by.*, and ${JSON.stringify(subject)} is neither of them.`,
  );
}
