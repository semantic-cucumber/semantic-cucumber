import { describe, expect, it } from 'vitest';
import {
  INITIAL_ROUTE_COLUMNS_STATE,
  nextRouteColumnsState,
  renderRouteColumns,
  type RouteChoice,
  type RouteColumnsKey,
  type RouteColumnsState,
} from '../../../../../src/entry-points/cli/generate/use-case/route-columns';

const ROUTES: readonly RouteChoice[] = [
  { route: 'GET /v1/catalog' },
  { route: 'GET /v1/orders/:order', declaredBy: 'readOrder' },
  { route: 'PATCH /v1/orders/:order' },
  { route: 'GET /v1/orders/:order/invoice' },
  { route: 'POST /v1/orders' },
  { route: 'GET /v1/stores/:storeId/orders' },
  { route: 'GET /v1/stores/:storeId/stock' },
];
const VIEW = { width: 120, height: 8, hint: 'keys', typed: 'a route to type…' };

function pressed(...keys: RouteColumnsKey[]): RouteColumnsState {
  return keys.reduce((state, key) => nextRouteColumnsState(state, key, ROUTES), INITIAL_ROUTE_COLUMNS_STATE);
}

function screen(state: RouteColumnsState): string {
  return renderRouteColumns(ROUTES, state, VIEW).join('\n');
}

describe('the first column', () => {
  it('lists the first segment that tells the routes apart, the prefix they all share left out, then a route to type', () => {
    const lines = renderRouteColumns(ROUTES, INITIAL_ROUTE_COLUMNS_STATE, VIEW);

    expect(lines[0]).toBe('/v1/');
    expect(lines[1]).toMatch(/^❯ catalog \(1\)/);
    expect(lines[2]).toMatch(/^ {2}orders \(3\) ▸/);
    expect(lines[3]).toMatch(/^ {2}stores\/:storeId \(2\) ▸/);
    expect(lines[4]).toMatch(/^ {2}a route to type…/);
  });

  it('counts the routes no use case declares under each segment', () => {
    expect(screen(INITIAL_ROUTE_COLUMNS_STATE)).toContain('orders (3)');
  });
});

describe('moving through the columns', () => {
  it('shows beside the selected segment what it opens, before it is opened', () => {
    const lines = renderRouteColumns(ROUTES, pressed('down'), VIEW);

    expect(lines[2]).toMatch(/^❯ orders \(3\) ▸/);
    expect(lines[1]).toMatch(/│ {2}:order \(2\) ▸$/);
    expect(lines[2]).toMatch(/│ {2}POST ○$/);
  });

  it('opens the selected segment, its methods marked by whether a use case declares them', () => {
    const opened = screen(pressed('down', 'right', 'right'));

    expect(opened).toContain('GET ● readOrder');
    expect(opened).toContain('PATCH ○');
    expect(opened).toContain('invoice (1) ▸');
    expect(opened.split('\n')[0]).toBe('/v1/orders/:order/');
  });

  it('goes back a column, never past the first', () => {
    expect(pressed('down', 'right', 'left')).toEqual(pressed('down'));
    expect(pressed('left')).toEqual(INITIAL_ROUTE_COLUMNS_STATE);
  });

  it('opens a segment with Enter as with the right arrow', () => {
    expect(pressed('down', 'enter')).toEqual(pressed('down', 'right'));
  });

  it('chooses the route of the method Enter is pressed on', () => {
    const state = pressed('down', 'right', 'right', 'down', 'down', 'enter');

    expect(state.chosen).toEqual({ route: 'PATCH /v1/orders/:order' });
  });

  it('chooses a route to type, from the first column', () => {
    expect(pressed('down', 'down', 'down', 'enter').chosen).toEqual({ typed: true });
  });

  it('keeps every column within the width, three at most', () => {
    const lines = renderRouteColumns(ROUTES, pressed('down', 'right', 'right', 'right'), { ...VIEW, width: 60 });

    expect(lines.every((line) => [...line].length <= 60)).toBe(true);
    expect(lines[1]?.split('│')).toHaveLength(3);
  });
});

describe('typing to narrow the tree', () => {
  it('keeps only the branches leading to a route that contains what is typed', () => {
    const state = pressed('i', 'n', 'v');

    const shown = screen(state);
    expect(state.filter).toBe('inv');
    expect(shown).toContain('orders/:order/invoice (1) ▸');
    expect(shown).not.toContain('stores');
    expect(shown).toContain('inv');
  });

  it('widens again as the filter is erased', () => {
    expect(pressed('i', 'n', 'v', 'backspace', 'backspace', 'backspace')).toEqual(INITIAL_ROUTE_COLUMNS_STATE);
  });

  it('goes back to the first column when the filter changes', () => {
    expect(pressed('down', 'right', 'a').path).toEqual([0]);
  });

  it('says when nothing matches, and still offers a route to type', () => {
    const shown = screen(pressed('z', 'z'));

    expect(shown).toContain('a route to type…');
    expect(shown).not.toContain('catalog');
  });
});
