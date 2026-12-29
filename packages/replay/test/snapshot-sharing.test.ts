import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { restoreKeyframe, restoreSnapshot, SharedNodeTable, type SharedSnapshot } from '../src/snapshot-sharing';

/** A page as rrweb serializes it, ids chosen far from their pre-order positions. */
const page = (title: string, ids: { card: number; column: number }) => ({
  type: 0,
  id: 500,
  childNodes: [
    {
      type: 2,
      id: 501,
      tagName: 'body',
      attributes: {},
      childNodes: [
        { type: 2, id: 900, tagName: 'header', attributes: {}, childNodes: [{ type: 3, id: 901, textContent: 'Tasks' }] },
        { type: 2, id: ids.card, tagName: 'li', attributes: { class: 'task' }, childNodes: [{ type: 3, id: ids.card + 1, textContent: title }] },
        { type: 2, id: ids.column, tagName: 'ul', attributes: { 'data-testid': 'drop-done' }, childNodes: [] },
      ],
    },
  ],
});

const keyframe = (snapshot: unknown, extra: Partial<Adapters.DomKeyframe> = {}): Adapters.DomKeyframe => ({
  moment: 'gesture',
  url: 'http://localhost:4300/tasks',
  viewport: { width: 1280, height: 720 },
  scroll: { x: 0, y: 0 },
  snapshot,
  ...extra,
});

/** The restored node with this id. */
function nodeById(node: unknown, id: number): Record<string, unknown> | undefined {
  const current = node as { id?: number; childNodes?: unknown[] };
  if (current.id === id) return current as Record<string, unknown>;
  for (const child of current.childNodes ?? []) {
    const found = nodeById(child, id);
    if (found !== undefined) return found;
  }
  return undefined;
}

const withoutIds = (node: unknown): unknown => JSON.parse(JSON.stringify(node, (key, value) => (key === 'id' ? undefined : value)));

describe('SharedNodeTable', () => {
  it('returns a keyframe that rebuilds identically, ids aside', () => {
    const table = new SharedNodeTable();
    const original = page('Write tests', { card: 42, column: 77 });
    const shared = table.share(keyframe(original));

    expect(shared.snapshot).toEqual({ shared: expect.any(String) });
    expect(withoutIds(restoreSnapshot((shared.snapshot as SharedSnapshot).shared, table.nodes()))).toEqual(withoutIds(original));
  });

  it('keeps once what two keyframes share', () => {
    const table = new SharedNodeTable();
    table.share(keyframe(page('Write tests', { card: 42, column: 77 })));
    const alone = Object.keys(table.nodes()).length;

    table.share(keyframe(page('Ship v1', { card: 1042, column: 1077 })));

    // Only what changed is new: the card's text, the card, the body and the document above them.
    expect(Object.keys(table.nodes()).length - alone).toBe(4);
  });

  it('makes the target, the drop zone and the highlights designate the same element once rebuilt', () => {
    const table = new SharedNodeTable();
    const shared = table.share(
      keyframe(page('Write tests', { card: 42, column: 77 }), {
        gesture: { verb: 'dragTo', target: { nodeId: 42, box: { x: 1, y: 2, width: 3, height: 4 } }, destination: { nodeId: 77 } },
        highlights: [{ nodeId: 42, matched: true }],
      }),
    );
    const restored = restoreKeyframe(shared, table.nodes());

    expect(nodeById(restored.snapshot, restored.gesture!.target.nodeId!)).toMatchObject({ tagName: 'li' });
    expect(restored.gesture!.target.box).toEqual({ x: 1, y: 2, width: 3, height: 4 });
    expect(nodeById(restored.snapshot, restored.gesture!.destination!.nodeId!)).toMatchObject({ attributes: { 'data-testid': 'drop-done' } });
    expect(restored.highlights).toEqual([{ nodeId: restored.gesture!.target.nodeId, matched: true }]);
  });

  it('makes the inventoried action elements designate the same element once rebuilt', () => {
    const table = new SharedNodeTable();
    const shared = table.share(
      keyframe(page('Write tests', { card: 42, column: 77 }), {
        interactives: [{ nodeId: 42, role: 'button', name: 'Edit', structure: 'row', rows: [1], box: { x: 1, y: 2, width: 3, height: 4 } }],
      }),
    );
    const restored = restoreKeyframe(shared, table.nodes());

    expect(nodeById(restored.snapshot, restored.interactives![0]!.nodeId!)).toMatchObject({ tagName: 'li' });
    expect(restored.interactives![0]).toMatchObject({ role: 'button', name: 'Edit', structure: 'row', rows: [1], box: { x: 1, y: 2, width: 3, height: 4 } });
  });

  it('keeps only the box of a target missing from the keyframe, rather than a wrong element', () => {
    const shared = new SharedNodeTable().share(keyframe(page('x', { card: 42, column: 77 }), { gesture: { verb: 'click', target: { nodeId: 9999, box: { x: 0, y: 0, width: 1, height: 1 } } } }));
    expect(shared.gesture!.target).toEqual({ box: { x: 0, y: 0, width: 1, height: 1 } });
  });

  it('leaves a blank page as it is', () => {
    const blank = keyframe(null);
    expect(new SharedNodeTable().share(blank)).toBe(blank);
    expect(restoreKeyframe(blank, {})).toBe(blank);
  });

  it('rebuilds once its source is injected alone into a page', () => {
    const table = new SharedNodeTable();
    const shared = table.share(keyframe(page('Write tests', { card: 42, column: 77 })));
    const injected = new Function(`return (${restoreSnapshot.toString()})`)() as typeof restoreSnapshot;
    expect(injected((shared.snapshot as SharedSnapshot).shared, table.nodes())).toEqual(restoreSnapshot((shared.snapshot as SharedSnapshot).shared, table.nodes()));
  });
});
