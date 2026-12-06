import type { KeypressEvent } from '@inquirer/core';
import { filteredBy, INITIAL_ROUTE_COLUMNS_STATE, nextRouteColumnsState, renderRouteColumns, type RouteChoice, type RouteColumnsKey } from './route-columns';

export interface RouteBrowsing {
  readonly message: string;
  readonly routes: readonly RouteChoice[];
  readonly hint: string;
  readonly typed: string;
}

type Core = typeof import('@inquirer/core');

const MAX_HEIGHT = 14;
const MIN_HEIGHT = 5;
const MIN_WIDTH = 60;
const FRAME_LINES = 6;

/** The route chosen in the columns, or none when the person would rather type one. */
export async function browseRoutesInTerminal(browsing: RouteBrowsing): Promise<string | undefined> {
  const core = await import('@inquirer/core');
  const browse = core.createPrompt<string | undefined, RouteBrowsing>((config, done) => {
    const [state, setState] = core.useState(INITIAL_ROUTE_COLUMNS_STATE);
    const height = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, (process.stdout.rows ?? MAX_HEIGHT + FRAME_LINES) - FRAME_LINES));
    const width = Math.max(MIN_WIDTH, (process.stdout.columns ?? 100) - 1);
    core.useKeypress((key: KeypressEvent, readline) => {
      const navigation = navigationKeyOf(key, core);
      // What is typed stays readline's line: the filter is that line, whatever the key that changed it.
      const next = navigation === undefined ? filteredBy(state, readline.line) : nextRouteColumnsState(state, navigation, config.routes);
      setState(next);
      if (next.chosen !== undefined) done('route' in next.chosen ? next.chosen.route : undefined);
    });
    if (state.chosen !== undefined) return `✔ ${config.message} ${'route' in state.chosen ? state.chosen.route : config.typed}`;
    return [`? ${config.message}`, ...renderRouteColumns(config.routes, state, { width, height, hint: config.hint, typed: config.typed })].join('\n');
  });
  return browse(browsing);
}

function navigationKeyOf(key: KeypressEvent, core: Core): RouteColumnsKey | undefined {
  if (core.isEnterKey(key)) return 'enter';
  if (core.isUpKey(key)) return 'up';
  if (core.isDownKey(key)) return 'down';
  if (key.name === 'left') return 'left';
  if (key.name === 'right') return 'right';
  return undefined;
}
