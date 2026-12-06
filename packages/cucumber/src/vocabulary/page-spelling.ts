/**
 * How a page is written, in one place: the analysis reads page files as text, and the generators write them. A page
 * is `UI.page` or `UI.layout`; a component and a locator are written long (`UI.components.button`, `UI.by.css`) or
 * short, after `const { components, by } = UI`.
 */

// The member of another object is not ours: `Then.UI.`, `my.components.`, `standby.`.
const UNBOUND = String.raw`(?<![\w$.])`;

export const PAGE_SPELLING = String.raw`${UNBOUND}UI\.`;
export const COMPONENT_SPELLING = String.raw`${UNBOUND}(?:UI\.)?components\.`;
export const LOCATOR_SPELLING = String.raw`${UNBOUND}(?:UI\.)?by\.`;

/** What a generator writes before the name of a factory, and the form a model keeps. */
export const PAGE_WRITTEN = 'UI.';
export const COMPONENT_WRITTEN = 'UI.components.';
export const LOCATOR_WRITTEN = 'UI.by.';

const STARTS_AS_LOCATOR = new RegExp(`^${LOCATOR_SPELLING}`, 'u');
const STARTS_AS_COMPONENT = new RegExp(`^${COMPONENT_SPELLING}`, 'u');
const STARTS_AS_FACTORY = new RegExp(`^(?:${COMPONENT_SPELLING}|${LOCATOR_SPELLING})`, 'u');
const QUOTE = '[\'"`]';
const QUOTED_OR_SHORT = new RegExp(String.raw`(${QUOTE})(?:\\.|(?!\1)[^\\])*\1|${UNBOUND}(components|by)\.`, 'gsu');

export function writtenAsLocator(written: string): boolean {
  return STARTS_AS_LOCATOR.test(written);
}

export function writtenAsComponent(written: string): boolean {
  return STARTS_AS_COMPONENT.test(written);
}

/** The call written long: a model keeps one spelling, whichever the page file chose. */
export function longSpellingOf(written: string): string {
  return written.replace(QUOTED_OR_SHORT, (matched, quote: string | undefined, short: string | undefined) => (quote !== undefined || short === undefined ? matched : `${PAGE_WRITTEN}${short}.`));
}

/** The factory of a component or a locator, without its namespace: `button` of `UI.components.button`. */
export function factoryNameOf(written: string): string {
  return written.replace(STARTS_AS_FACTORY, '');
}
