// A home-made SPA router: pushState, no reload. Internal `<a href>` links are intercepted, which is what keeps
// the in-page state (subscriptions, observers) alive across navigations, as a real router does.

/** A screen paints into `main` and may return a clean-up (listeners, subscriptions). */
export type Screen = (main: HTMLElement, params: Record<string, string>) => void | (() => void);

export interface Route {
  readonly match: (path: string) => Record<string, string> | null;
  readonly screen: Screen;
  /** The path to send the visitor to instead, or null to show the screen. */
  readonly guard?: () => string | null;
}

// Reassigned by startRouter; screens call it on an event, never at module load, so they see the real one.
export let navigate: (path: string, replace?: boolean) => void = () => {};

export function exact(path: string): Route['match'] {
  return (candidate) => (candidate === path ? {} : null);
}

/** Matches a path with one named parameter, `/orders/:orderId`. */
export function withParameter(prefix: string, name: string): Route['match'] {
  return (candidate) => {
    if (!candidate.startsWith(prefix)) return null;
    const value = candidate.slice(prefix.length);
    return value === '' || value.includes('/') ? null : { [name]: decodeURIComponent(value) };
  };
}

export function startRouter(main: HTMLElement, routes: readonly Route[], afterRender: () => void): void {
  let cleanup: void | (() => void);

  const render = (): void => {
    if (typeof cleanup === 'function') cleanup();
    cleanup = undefined;
    const path = location.pathname;
    for (const route of routes) {
      const params = route.match(path);
      if (!params) continue;
      const redirect = route.guard?.() ?? null;
      if (redirect) {
        navigate(redirect, true);
        return;
      }
      cleanup = route.screen(main, params);
      afterRender();
      return;
    }
    navigate('/not-found', true);
  };

  navigate = (path, replace = false): void => {
    if (replace) history.replaceState({}, '', path);
    else history.pushState({}, '', path);
    render();
  };

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as HTMLElement).closest('a');
    const href = anchor?.getAttribute('href');
    if (!href || !href.startsWith('/')) return;
    event.preventDefault();
    navigate(href);
  });

  window.addEventListener('popstate', render);
  render();
}
