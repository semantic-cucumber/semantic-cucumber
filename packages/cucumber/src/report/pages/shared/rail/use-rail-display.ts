import type { RefObject } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { changedThroughTransition } from '../../../shell/navigation/view-transition';
import { RAIL_DISPLAY_KEY, railDisplayAtLoad, rememberedDisplay, toggledDisplay, type RailDisplay, type RailPage } from './rail-display';

function stored(): string | null {
  try {
    return sessionStorage.getItem(RAIL_DISPLAY_KEY);
  } catch {
    return null;
  }
}

function keep(value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(RAIL_DISPLAY_KEY);
    else sessionStorage.setItem(RAIL_DISPLAY_KEY, value);
  } catch {
    // A browser that keeps nothing still lets the reader hide the rail on this page.
  }
}

/**
 * Shows or hides the rail that holds `inside`: as the reader left it on a page of the same kind in this tab, else as
 * `page` would have it. The state is written on the rail (`data-rail`), which the style reads.
 */
export function useRailDisplay(inside: RefObject<HTMLElement | null>, page: RailPage): { readonly display: RailDisplay; readonly toggle: () => void } {
  const [start] = useState(() => railDisplayAtLoad(stored(), page));
  const [display, setDisplay] = useState<RailDisplay>(start.display);

  useLayoutEffect(() => {
    if (start.forget) keep(null);
  }, []);

  const showOnRail = (shown: RailDisplay): void => {
    const rail = inside.current?.closest<HTMLElement>('aside.rail');
    if (rail) rail.dataset.rail = shown;
  };

  useLayoutEffect(() => showOnRail(display), [display]);

  return {
    display,
    toggle: () => {
      const next = toggledDisplay(display);
      keep(rememberedDisplay(page, next));
      changedThroughTransition(() => {
        showOnRail(next);
        setDisplay(next);
      });
    },
  };
}
