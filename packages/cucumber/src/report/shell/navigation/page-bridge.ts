import type { ExplorerScenario, LentExplorer } from '../../pages/run-report/back/explorer/page-link/lent-explorer';
import { NO_NAVIGATION, type PageCommands, type PageNavigation } from './page-link';
import { pageContextOf, type PageActions, type ReportPlace, type PageContext, type Translate } from '../start/page-context';

/**
 * What the page lends its screens: its catalogs and translator, its navigation, the commands they lend one another and
 * the actions of the page. Set on the window by the components' script at its start (`startReportPage`), where the
 * server pages' script and the verification tools find it.
 */
export const BRIDGE_NAME = '__reportPage';

export interface PageBridge {
  readonly locale: string;
  readonly catalogs: Readonly<Record<string, unknown>>;
  readonly createTranslator: (catalog: unknown, locale: string) => Translate;
  readonly actions?: PageActions;
  readonly place?: Partial<ReportPlace>;
  readonly navigation?: PageNavigation & { readonly start: () => void };
  commands?: PageCommands;
  /** Set by the first script that takes the page over: a report served with its rail has two, one navigation. */
  navigationStarted?: true;
  /** The model the page read once; given to the screens fed by it. */
  readonly model?: unknown;
  /** The explorer's store, lent by the report's script before it takes the screens over. */
  explorer?: LentExplorer<ExplorerScenario>;
}

export function wordsFromBridge(bridge: PageBridge): PageContext {
  return pageContextOf(
    bridge.locale,
    bridge.createTranslator(bridge.catalogs[bridge.locale], bridge.locale),
    bridge.actions ?? {},
    bridge.place === undefined ? undefined : { tagsAddress: null, served: false, site: false, file: false, ...bridge.place },
    { navigation: bridge.navigation ?? NO_NAVIGATION, commands: (bridge.commands ??= {}), ...(bridge.explorer ? { explorer: bridge.explorer } : {}) },
  );
}
