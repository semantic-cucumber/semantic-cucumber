
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { plainCss } from '../../../vocabulary/plain-css';
import type { RecordedPageScope } from '../../../vocabulary/page-scope';

// On globalThis: the pages may be declared by a module loaded twice, the steps' copy and the hooks'.
const CONTAINERS = Symbol.for('@semantic-cucumber/declared-containers');
const TARGETS = Symbol.for('@semantic-cucumber/declared-targets');
const SCOPES = Symbol.for('@semantic-cucumber/declared-scopes');

function scopes(): RecordedPageScope[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[SCOPES] ??= [] as RecordedPageScope[]) as RecordedPageScope[];
}

function noted(store: symbol): Set<string> {
  const host = globalThis as Record<symbol, unknown>;
  return (host[store] ??= new Set<string>()) as Set<string>;
}

/** Keeps a container found by CSS or by a test id: only the browser can tell which elements stand in it. Gives it back. */
export function noteContainer<L extends Adapters.SerializedLocator>(locator: L): L {
  const selector = plainCss(locator);
  if (selector !== undefined) noted(CONTAINERS).add(selector);
  return locator;
}

/**
 * Keeps an action a page declares by CSS, a locator, a button, a link or the trigger of a menu or a disclosure: only the browser can tell
 * which element it selects. A test id or a role is compared to what the inventory notes of each element. A region read
 * is no action: a list of chips noted so would fold every chip into the list's card. Gives it back.
 */
export function noteTarget<L extends Adapters.SerializedLocator>(locator: L): L {
  if (locator.kind === 'css') noted(TARGETS).add(locator.value);
  return locator;
}

export function declaredContainers(): readonly string[] {
  return [...noted(CONTAINERS)];
}

export function declaredTargets(): readonly string[] {
  return [...noted(TARGETS)];
}

export function noteScopes(listed: readonly RecordedPageScope[]): void {
  scopes().splice(0, Infinity, ...listed);
}

export function declaredScopes(): readonly RecordedPageScope[] {
  return [...scopes()];
}

export function declaredScopeRoots(): readonly string[] {
  return [...new Set(scopes().flatMap((scope) => ('roots' in scope ? scope.roots : [])))];
}

export function noteDeclaredSelectors(capture: Adapters.ReplayCapture | undefined): void {
  capture?.noteContainers?.(declaredContainers());
  capture?.noteTargets?.(declaredTargets());
  capture?.noteScopes?.(declaredScopeRoots());
}

/** For the tests, which must not leak into one another. */
export function forgetDeclaredSelectors(): void {
  noted(CONTAINERS).clear();
  noted(TARGETS).clear();
  scopes().length = 0;
}
