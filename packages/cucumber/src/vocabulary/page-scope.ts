import type { Adapters } from '@semantic-cucumber/system/adapters';
import { plainCss } from './plain-css';

/**
 * The scope of a page that takes the whole screen: said on purpose, never a `body` selector that reads as an oversight.
 * Recognised by its data, a module of pages being loaded twice at times.
 */
export const WHOLE_SCREEN = Object.freeze({ wholeScreen: true } as const);
export type WholeScreen = typeof WHOLE_SCREEN;

export type PageScopeRefusal =
  | { readonly reason: 'absent' }
  | { readonly reason: 'empty' }
  | { readonly reason: 'notLocator' }
  | { readonly reason: 'notCss'; readonly kind: string }
  | { readonly reason: 'narrowed' }
  | SelectorRefusal;

/** Why the browser could not take a selector for a scope: blank, it finds nothing, or written for a test engine. */
export type SelectorRefusal = { readonly reason: 'blank' } | { readonly reason: 'notBrowserCss'; readonly syntax: string };

/**
 * Why a page cannot declare this scope, or nothing when it can. The browser tells which declared container holds an
 * element only by a CSS selector or a test id it understands itself.
 */
export function pageScopeRefusal(scope: unknown): PageScopeRefusal | undefined {
  if (scope === undefined || scope === null) return { reason: 'absent' };
  if (isWholeScreen(scope)) return undefined;
  const roots: readonly unknown[] = Array.isArray(scope) ? scope : [scope];
  if (roots.length === 0) return { reason: 'empty' };
  return roots.map(rootRefusal).find((refusal) => refusal !== undefined);
}

export const LAYOUT_ROUTE = '*';

export type RecordedPageScope = { readonly route: string; readonly roots: readonly string[] } | { readonly route: string; readonly wholeScreen: true };

export function recordedScopeOf(route: string, scope: unknown): RecordedPageScope {
  if (isWholeScreen(scope)) return { route, wholeScreen: true };
  const roots: readonly Adapters.SerializedLocator[] = Array.isArray(scope) ? scope : [scope as Adapters.SerializedLocator];
  return { route, roots: roots.flatMap((root) => plainCss(root) ?? []) };
}

export function isWholeScreen(scope: unknown): scope is WholeScreen {
  return typeof scope === 'object' && scope !== null && (scope as { wholeScreen?: unknown }).wholeScreen === true;
}

function rootRefusal(root: unknown): PageScopeRefusal | undefined {
  if (!isLocator(root)) return { reason: 'notLocator' };
  if (root.kind !== 'css' && root.kind !== 'testId') return { reason: 'notCss', kind: root.kind };
  if (root.within !== undefined || root.has !== undefined) return { reason: 'narrowed' };
  if (root.value.trim() === '') return { reason: 'blank' };
  return root.kind === 'css' ? scopeSelectorRefusal(root.value) : undefined;
}

function isLocator(root: unknown): root is Adapters.SerializedLocator & { readonly value: string } {
  return typeof root === 'object' && root !== null && typeof (root as { kind?: unknown }).kind === 'string' && !isWholeScreen(root);
}

/** Why a selector typed for a scope, in the command line or the editor, cannot be one; nothing when it can. */
export function scopeSelectorRefusal(selector: string): SelectorRefusal | undefined {
  if (selector.trim() === '') return { reason: 'blank' };
  const syntax = nonCssSyntaxIn(selector);
  return syntax === undefined ? undefined : { reason: 'notBrowserCss', syntax };
}

// No selector of CSS begins with a name followed by `=`, nor with `//` or `..`: a test engine's, named in front.
const ENGINE_IN_FRONT = /^\s*(\*?[A-Za-z_][\w:-]*=|\(*\/\/|\.\.)/u;
const ENGINE_SYNTAX = [
  '>>',
  ':has-text(',
  ':text-is(',
  ':text-matches(',
  ':text(',
  ':visible',
  ':light(',
  ':nth-match(',
  ':left-of(',
  ':right-of(',
  ':above(',
  ':below(',
  ':near(',
  'internal:',
];

/** The syntax of a test engine a selector uses, which the browser would not understand, or nothing. */
export function nonCssSyntaxIn(selector: string): string | undefined {
  const named = ENGINE_IN_FRONT.exec(selector);
  if (named !== null) return named[1]!.replace(/^\(+/u, '');
  return ENGINE_SYNTAX.find((syntax) => withoutData(selector).includes(syntax));
}

// What a selector holds as data says nothing of its syntax: an escaped character, a quoted value, an attribute's value.
function withoutData(selector: string): string {
  return selector
    .replace(/\\./gu, '_')
    .replace(/(["'])(?:(?!\1)[^\\]|\\.)*\1/gu, '""')
    .replace(/\[[^\]]*\]/gu, '[]');
}

/** The declaration a scope belongs to, as a message names it: `page "The cart" (/cart)`, `layout "The chrome"`. */
export interface ScopedDeclaration {
  readonly kind: 'page' | 'layout';
  readonly named: string;
}

/** The scope a page or the layout declares, refused as soon as it is loaded: a project in JavaScript or a cast escapes the types. */
export function declaredScopeOf<Scope>(scope: Scope, declaration: ScopedDeclaration): Scope {
  const refusal = pageScopeRefusal(scope);
  if (refusal === undefined) return scope;
  throw new Error(scopeRefusalMessage(refusal, declaration));
}

function scopeRefusalMessage(refusal: PageScopeRefusal, { kind, named }: ScopedDeclaration): string {
  const scopeOf = `The scope of the ${kind} ${named}`;
  switch (refusal.reason) {
    case 'absent':
      return kind === 'layout'
        ? `The layout ${named} declares no scope. Write scope: [UI.by.css('…')] with the elements the layout is shown in, or scope: UI.wholeScreen.`
        : `The page ${named} declares no scope. Write scope: UI.by.css('…') with the element the page is shown in, or scope: UI.wholeScreen when it takes the whole screen.`;
    case 'empty':
      return `${scopeOf} is an empty list. Write the elements the ${kind} is shown in.`;
    case 'notLocator':
      return `${scopeOf} is no locator. Write UI.by.css('…') or UI.by.testId('…') with the element the ${kind} is shown in.`;
    case 'blank':
      return `${scopeOf} is a blank selector. Write the element the ${kind} is shown in.`;
    case 'notCss':
      return `${scopeOf} is found by ${refusal.kind}. A scope is found by CSS or by a test id, with UI.by.css('…') or UI.by.testId('…').`;
    case 'narrowed':
      return `${scopeOf} is narrowed by within or has. Write the element the ${kind} is shown in as one CSS selector.`;
    case 'notBrowserCss':
      return `${scopeOf} uses ${refusal.syntax}, which the browser does not understand. Write a CSS selector.`;
  }
}
