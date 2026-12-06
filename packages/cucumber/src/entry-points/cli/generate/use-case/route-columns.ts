import { routeTree, sharedPrefix, type RouteChoice, type RouteMethod, type RouteNode } from './route-tree';

export type { RouteChoice } from './route-tree';

export type RouteColumnsKey = 'up' | 'down' | 'left' | 'right' | 'enter' | 'backspace' | (string & {});

export type ChosenRoute = { readonly route: string } | { readonly typed: true };

export interface RouteColumnsState {
  /** The selected item of each opened column, the last one the column the arrows move in. */
  readonly path: readonly number[];
  /** What is typed: only the routes containing it are shown. */
  readonly filter: string;
  readonly chosen?: ChosenRoute;
}

export interface RouteColumnsView {
  readonly width: number;
  readonly height: number;
  readonly hint: string;
  /** The label of the way out of the tree: a route to type. */
  readonly typed: string;
}

type Item = { readonly kind: 'segment'; readonly node: RouteNode } | { readonly kind: 'method'; readonly method: RouteMethod } | { readonly kind: 'typed' };

export const INITIAL_ROUTE_COLUMNS_STATE: RouteColumnsState = { path: [0], filter: '' };

const VISIBLE_COLUMNS = 3;
const SEPARATOR = '│';
const FOCUSED_MARK = '❯ ';
const OPENED_MARK = '› ';
const NO_MARK = '  ';
const ELLIPSIS = '…';

export function nextRouteColumnsState(state: RouteColumnsState, key: RouteColumnsKey, routes: readonly RouteChoice[]): RouteColumnsState {
  if (state.chosen !== undefined) return state;
  const columns = columnsOf(routes, state);
  const depth = state.path.length - 1;
  const selected = state.path[depth] ?? 0;
  const item = columns[depth]?.[selected];
  switch (key) {
    case 'up':
      return selected > 0 ? withSelected(state, selected - 1) : state;
    case 'down':
      return selected < (columns[depth]?.length ?? 0) - 1 ? withSelected(state, selected + 1) : state;
    case 'left':
      return depth > 0 ? { ...state, path: state.path.slice(0, -1) } : state;
    case 'right':
      return item?.kind === 'segment' ? { ...state, path: [...state.path, 0] } : state;
    case 'enter':
      if (item?.kind === 'segment') return { ...state, path: [...state.path, 0] };
      if (item?.kind === 'method') return { ...state, chosen: { route: item.method.choice.route } };
      return item?.kind === 'typed' ? { ...state, chosen: { typed: true } } : state;
    case 'backspace':
      return filteredBy(state, state.filter.slice(0, -1));
    default:
      return [...key].length === 1 ? filteredBy(state, `${state.filter}${key}`) : state;
  }
}

/** A new filter shows another tree: the columns start again from the first. */
export function filteredBy(state: RouteColumnsState, filter: string): RouteColumnsState {
  return filter === state.filter || state.chosen !== undefined ? state : { path: [0], filter };
}

/** The path opened so far, then up to three columns side by side — the last one what the selected segment opens — then the keys. */
export function renderRouteColumns(routes: readonly RouteChoice[], state: RouteColumnsState, view: RouteColumnsView): string[] {
  const opened = columnsOf(routes, state);
  const depth = state.path.length - 1;
  const focused = opened[depth]?.[state.path[depth] ?? 0];
  const columns = focused?.kind === 'segment' ? [...opened, itemsOf(focused.node, false)] : opened;
  const first = Math.max(0, columns.length - VISIBLE_COLUMNS);
  const width = Math.floor((view.width - (VISIBLE_COLUMNS - 1) * SEPARATOR.length) / VISIBLE_COLUMNS);
  const cells = columns.slice(first).map((items, offset) => columnCells(items, first + offset, state, view, width));
  const rows = Array.from({ length: view.height }, (_, row) => cells.map((column, index) => (index === cells.length - 1 ? column[row] ?? '' : padded(column[row] ?? '', width))).join(SEPARATOR).trimEnd());
  const filter = state.filter === '' ? '' : `   / ${state.filter}`;
  return [fitted(breadcrumb(routes, state, opened), view.width), ...rows, fitted(`${view.hint}${filter}`, view.width)];
}

function columnsOf(routes: readonly RouteChoice[], state: RouteColumnsState): Item[][] {
  const typed = state.filter.toLowerCase();
  const tree = routeTree(routes.filter((choice) => choice.route.toLowerCase().includes(typed)), sharedPrefix(routes));
  const columns = [itemsOf(tree, true)];
  for (const selected of state.path.slice(0, -1)) {
    const item = columns.at(-1)?.[selected];
    if (item?.kind !== 'segment') break;
    columns.push(itemsOf(item.node, false));
  }
  return columns;
}

/** Folders before files, as a file browser shows them: the segments, then the methods of this very path. */
function itemsOf(node: RouteNode, first: boolean): Item[] {
  return [
    ...node.children.map((child) => ({ kind: 'segment' as const, node: child })),
    ...node.methods.map((method) => ({ kind: 'method' as const, method })),
    ...(first ? [{ kind: 'typed' as const }] : []),
  ];
}

function withSelected(state: RouteColumnsState, selected: number): RouteColumnsState {
  return { ...state, path: [...state.path.slice(0, -1), selected] };
}

function columnCells(items: readonly Item[], column: number, state: RouteColumnsState, view: RouteColumnsView, width: number): string[] {
  const depth = state.path.length - 1;
  const selected = state.path[column];
  // A long column slides so its selected item stays in sight.
  const scroll = selected === undefined ? 0 : Math.max(0, selected - view.height + 1);
  return items.slice(scroll, scroll + view.height).map((item, row) => {
    const isSelected = selected === scroll + row;
    const mark = !isSelected ? NO_MARK : column === depth ? FOCUSED_MARK : OPENED_MARK;
    return fitted(`${mark}${labelOf(item, view)}`, width);
  });
}

function labelOf(item: Item, view: RouteColumnsView): string {
  switch (item.kind) {
    case 'segment':
      return `${item.node.label}${item.node.undeclared > 0 ? ` (${item.node.undeclared})` : ''} ▸`;
    case 'method':
      return `${item.method.method} ${item.method.choice.declaredBy === undefined ? '○' : `● ${item.method.choice.declaredBy}`}`;
    case 'typed':
      return view.typed;
  }
}

function breadcrumb(routes: readonly RouteChoice[], state: RouteColumnsState, opened: readonly Item[][]): string {
  const segments = state.path.slice(0, -1).flatMap((selected, column) => {
    const item = opened[column]?.[selected];
    return item?.kind === 'segment' ? [item.node.label] : [];
  });
  return `/${[...sharedPrefix(routes), ...segments].map((segment) => `${segment}/`).join('')}`;
}

function fitted(text: string, width: number): string {
  const characters = [...text];
  return characters.length <= width ? text : `${characters.slice(0, Math.max(0, width - 1)).join('')}${ELLIPSIS}`;
}

function padded(text: string, width: number): string {
  return `${text}${' '.repeat(Math.max(0, width - [...text].length))}`;
}
