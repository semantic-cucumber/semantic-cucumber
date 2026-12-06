import type { ElementView } from './elements/front-elements-view';
import type { CatalogText } from '../../../../support/view-text';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';

/** The commands the front's screens lend to be opened from elsewhere in the page. */
export const OPEN_FRONT_PAGE_COMMAND = 'openFrontPage';
export const OPEN_FRONT_SCENARIO_COMMAND = 'openFrontScenario';
export const OPEN_ELEMENT_COMMAND = 'openElement';
export const FRONT_SCENARIO_SHOWN_COMMAND = 'frontScenarioShown';

/** A tab of the report shown as the reader shows it: the tabs and the panels it builds listen to its click. */
export function openTab(panel: string): void {
  document.querySelector<HTMLElement>(`.tab[data-panel="${panel}"]`)?.click();
}

/** How a front's screen leads to another: a page on the Pages, a scenario on the Scenarios, an element in its sheet. */
export interface FrontOpeners {
  readonly openPage: (route: string | undefined) => void;
  readonly openScenario: (key: string | undefined, way?: string) => void;
  readonly openElement: (views: readonly ElementView[], index: number, options: { readonly scope: CatalogText; readonly toPage: boolean }) => void;
}

export function useFrontOpeners(): FrontOpeners {
  const { commands } = usePageContext();
  return {
    openPage: (route) => {
      openTab('p-front-pages');
      commands[OPEN_FRONT_PAGE_COMMAND]?.(route, 'elements');
    },
    openScenario: (key, way = '') => {
      commands[OPEN_FRONT_SCENARIO_COMMAND]?.(key, way);
      openTab('p-front-scn');
    },
    openElement: (views, index, options) => commands[OPEN_ELEMENT_COMMAND]?.(views, index, options),
  };
}

/** What a front's screen does when its tab is shown, after the tabs showed its panel: the reader's click, or an address. */
export function useTabShown(panel: string, shown: () => void): void {
  const latest = useRef(shown);
  latest.current = shown;
  useLayoutEffect(() => {
    const tab = document.querySelector<HTMLElement>(`.tab[data-panel="${panel}"]`);
    const onClick = () => latest.current();
    tab?.addEventListener('click', onClick);
    return () => tab?.removeEventListener('click', onClick);
  }, [panel]);
}
