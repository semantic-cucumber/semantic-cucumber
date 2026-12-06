import { describe, expect, it } from 'vitest';
import { layeredLayout } from '../../../../../../src/report/pages/application/map/drawing/graph-layout';

describe('a graph laid out by ELK, in the same turn', () => {
  const graph = {
    id: 'root',
    layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL' },
    children: [
      { id: 'orders', width: 100, height: 40 },
      { id: 'inventory', width: 100, height: 40 },
    ],
    edges: [{ id: 'calls', sources: ['orders'], targets: ['inventory'], labels: [{ text: 'POST /reservations', width: 110, height: 11 }] }],
  };

  it('places the caller left of what it calls, and routes the arrow between them', () => {
    const placed = layeredLayout(graph);
    const [orders, inventory] = placed.children!;
    const section = placed.edges![0]!.sections![0]!;

    expect(orders!.x!).toBeLessThan(inventory!.x!);
    expect(section.startPoint.x).toBe(orders!.x! + 100);
    expect(section.endPoint.x).toBe(inventory!.x!);
  });

  it('sets the label of an arrow beside it, over no node', () => {
    const placed = layeredLayout(graph);
    const label = placed.edges![0]!.labels![0]!;
    const [orders, inventory] = placed.children!;

    expect(label.x!).toBeGreaterThanOrEqual(orders!.x! + 100);
    expect(label.x! + 110).toBeLessThanOrEqual(inventory!.x!);
  });

  it('says so when ELK refuses the graph', () => {
    expect(() => layeredLayout({ id: 'root', edges: [{ id: 'e', sources: ['nowhere'], targets: ['none'] }] })).toThrow('The map could not be laid out');
  });
});
