import { describe, expect, it } from 'vitest';
import { MARK_OPEN_POPOVERS_SOURCE, OPEN_POPOVER_ATTRIBUTE } from '../src/open-popovers';

type Serialized = { attributes: Record<string, unknown> };
type Box = { x: number; y: number; width: number; height: number };

const markOpenPopovers = new Function(`return (${MARK_OPEN_POPOVERS_SOURCE})`)() as (page: unknown, mirror: unknown) => void;

/** An open popover as the agent reads it: where it is drawn, and what it contains. */
function popover(box: Box, inside: object[] = []) {
  const element = {
    getBoundingClientRect: () => ({ ...box, left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height }),
    contains: (other: object) => other === element || inside.includes(other),
  };
  return element;
}

/** An animation playing on a popover, and the properties its keyframes move. */
function running(moved: Record<string, string>, endTime = 2000) {
  return { playState: 'running', effect: { getComputedTiming: () => ({ endTime }), getKeyframes: () => [{ offset: 0, easing: 'ease', composite: 'auto', ...moved }] } };
}

/** A page as the agent queries it: its open popovers, what is on top at a point, and the nodes rrweb serialized. */
function capturedPage(open: readonly object[], serialized: Map<object, Serialized>, onTopAt: (x: number, y: number) => object[] = () => []) {
  return {
    page: { querySelectorAll: () => open, elementsFromPoint: onTopAt, defaultView: { innerWidth: 1280, innerHeight: 720 } },
    mirror: { getMeta: (element: object) => serialized.get(element) ?? null },
  };
}

describe('the popovers a capture keeps open', () => {
  it('are marked on the nodes rrweb serialized, with the place they were drawn at, which knows nothing of an open popover', () => {
    const menu = popover({ x: 1036.5, y: 489, width: 162, height: 40 });
    const node: Serialized = { attributes: { popover: '' } };
    const { page, mirror } = capturedPage([menu], new Map([[menu, node]]));

    markOpenPopovers(page, mirror);

    expect(node.attributes).toEqual({ popover: '', [OPEN_POPOVER_ATTRIBUTE]: '1036.5 489 162 40 0' });
  });

  // A run already published carries the attribute as written here: under another name, its replay would lose its menus.
  it('are marked with the attribute the replay of a run already published reads', () => {
    const menu = popover({ x: 10, y: 20, width: 160, height: 40 });
    const node: Serialized = { attributes: {} };
    const { page, mirror } = capturedPage([menu], new Map([[menu, node]]));

    markOpenPopovers(page, mirror);

    expect(node.attributes).toEqual({ 'data-semantic-replay-popover-open': '10 20 160 40 0' });
    expect(OPEN_POPOVER_ATTRIBUTE).toBe('data-semantic-replay-popover-open');
  });

  it('are ranked from the lowest to the one drawn on top where two overlap, whatever their order in the page', () => {
    const submenu = popover({ x: 100, y: 100, width: 200, height: 100 });
    const menu = popover({ x: 150, y: 50, width: 200, height: 300 });
    const nodes = new Map([submenu, menu].map((element) => [element, { attributes: {} } as Serialized]));
    const { page, mirror } = capturedPage([submenu, menu], nodes, () => [submenu, menu]);

    markOpenPopovers(page, mirror);

    expect([nodes.get(menu)!.attributes[OPEN_POPOVER_ATTRIBUTE], nodes.get(submenu)!.attributes[OPEN_POPOVER_ATTRIBUTE]]).toEqual([
      '150 50 200 300 0',
      '100 100 200 100 1',
    ]);
  });

  it('keep the order of the page when none overlaps another', () => {
    const first = popover({ x: 0, y: 0, width: 10, height: 10 });
    const second = popover({ x: 500, y: 500, width: 10, height: 10 });
    const nodes = new Map([first, second].map((element) => [element, { attributes: {} } as Serialized]));
    const { page, mirror } = capturedPage([first, second], nodes);

    markOpenPopovers(page, mirror);

    expect([nodes.get(first)!.attributes[OPEN_POPOVER_ATTRIBUTE], nodes.get(second)!.attributes[OPEN_POPOVER_ATTRIBUTE]]).toEqual([
      '0 0 10 10 0',
      '500 500 10 10 1',
    ]);
  });

  it('are marked with their rank alone while they still slide or grow into place, drawn halfway', () => {
    const menu = Object.assign(popover({ x: 615, y: 340, width: 50, height: 40 }), { getAnimations: () => [running({ width: '50px' })] });
    const node: Serialized = { attributes: {} };
    const { page, mirror } = capturedPage([menu], new Map([[menu, node]]));

    markOpenPopovers(page, mirror);

    expect(node.attributes[OPEN_POPOVER_ATTRIBUTE]).toBe('0');
  });

  it('are marked with their rank alone when an animation of theirs names no property it moves: it may move anything', () => {
    const menu = Object.assign(popover({ x: 10, y: 20, width: 30, height: 40 }), { getAnimations: () => [running({})] });
    const node: Serialized = { attributes: {} };
    const { page, mirror } = capturedPage([menu], new Map([[menu, node]]));

    markOpenPopovers(page, mirror);

    expect(node.attributes[OPEN_POPOVER_ATTRIBUTE]).toBe('0');
  });

  it('keep their place while they only fade, change colour, round or shade in, which moves nothing', () => {
    const menu = Object.assign(popover({ x: 10, y: 20, width: 30, height: 40 }), {
      getAnimations: () => [running({ opacity: '0' }), running({ borderTopColor: 'white', borderTopLeftRadius: '0px', boxShadow: 'none', outlineOffset: '2px' })],
    });
    const node: Serialized = { attributes: {} };
    const { page, mirror } = capturedPage([menu], new Map([[menu, node]]));

    markOpenPopovers(page, mirror);

    expect(node.attributes[OPEN_POPOVER_ATTRIBUTE]).toBe('10 20 30 40 0');
  });

  it('keep their place while something in them moves, a badge pulsing: what they hold does not place them', () => {
    const badge = running({ transform: 'scale(1.2)' });
    const menu = Object.assign(popover({ x: 10, y: 20, width: 30, height: 40 }), {
      getAnimations: (options?: { subtree?: boolean }) => (options?.subtree ? [badge] : []),
    });
    const node: Serialized = { attributes: {} };
    const { page, mirror } = capturedPage([menu], new Map([[menu, node]]));

    markOpenPopovers(page, mirror);

    expect(node.attributes[OPEN_POPOVER_ATTRIBUTE]).toBe('10 20 30 40 0');
  });

  it('keep their place while a spinner in them turns endlessly', () => {
    const menu = Object.assign(popover({ x: 10, y: 20, width: 30, height: 40 }), { getAnimations: () => [running({ rotate: '1turn' }, Infinity)] });
    const node: Serialized = { attributes: {} };
    const { page, mirror } = capturedPage([menu], new Map([[menu, node]]));

    markOpenPopovers(page, mirror);

    expect(node.attributes[OPEN_POPOVER_ATTRIBUTE]).toBe('10 20 30 40 0');
  });

  it('are left as captured by a browser that cannot tell an open popover', () => {
    const { page, mirror } = capturedPage([], new Map());
    page.querySelectorAll = () => {
      throw new SyntaxError("':popover-open' is not a valid selector");
    };

    expect(() => markOpenPopovers(page, mirror)).not.toThrow();
  });

  it('are skipped when rrweb did not serialize them', () => {
    const { page, mirror } = capturedPage([popover({ x: 0, y: 0, width: 10, height: 10 })], new Map());

    expect(() => markOpenPopovers(page, mirror)).not.toThrow();
  });
});
