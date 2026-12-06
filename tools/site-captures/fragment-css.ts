/**
 * States and generated boxes a selector may name: `querySelector` cannot match them on a still page,
 * yet the rule styles an element the fragment does contain (its hover, its backdrop).
 */
// A selector that matches nothing, for what is left of `::backdrop` alone or of a dangling combinator.
export const NEVER_MATCHES = ':not(*)';

const DYNAMIC_PSEUDO_PATTERN =
  '::?(?:hover|focus-visible|focus-within|focus|active|visited|backdrop|before|after|placeholder|marker)\\b';

/** The selector with its dynamic pseudo-classes and pseudo-elements removed, ready for `querySelector`. */
export function matchableSelector(selector: string): string {
  const stripped = selector.replace(new RegExp(DYNAMIC_PSEUDO_PATTERN, 'g'), '').trim();
  return stripped === '' || /[>+~]$/.test(stripped) ? NEVER_MATCHES : stripped;
}

/** A rule of the whole page, which a shadow root receives through its host. */
export function isDocumentRule(selector: string): boolean {
  return selector === 'body' || selector.includes(':root');
}

/**
 * `:root` holds the report's colour tokens, `body` its font and line height (a ratio, which a computed
 * style would freeze in pixels); inside a shadow root, the host plays both parts.
 */
export function rescopeDocumentRules(cssText: string): string {
  return cssText.replace(/:root\b/g, ':host').replace(/^body\s*\{/, ':host {');
}
