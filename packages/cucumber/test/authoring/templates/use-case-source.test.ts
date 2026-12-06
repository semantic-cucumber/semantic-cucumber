import { describe, expect, it } from 'vitest';
import { blankLineBeforeExec, describeName, uiUseCaseSource, useCaseSource } from '../../../src/authoring/templates/use-case-source';

const SPEC = { name: 'closeWarehouse', description: 'Close a warehouse', route: 'DELETE /v1/warehouses/:id/:reason', access: 'authenticated' } as const;

describe('writing a use case triggered over HTTP', () => {
  it('receives each segment of the route as a key of its input and passes it to the call, whoever the actor is', () => {
    expect(useCaseSource(SPEC, { indent: '  ', quote: "'" })).toBe(
      [
        'export const closeWarehouse = UseCases.create({',
        "  description: 'Close a warehouse',",
        '  http: {',
        "    route: { method: 'DELETE', path: '/v1/warehouses/:id/:reason' },",
        "    access: 'authenticated',",
        '    exec: (http, { id, reason }: { id: string; reason: string }) => http.call({ params: { id, reason } }),',
        '  },',
        '});',
      ].join('\n'),
    );
  });

  it('writes in the quotes and the indentation of its file, with its blank line before exec', () => {
    const written = useCaseSource({ ...SPEC, route: 'GET /v1/warehouses' }, { indent: '    ', quote: '"' }, true);

    expect(written).toContain('    description: "Close a warehouse",\n');
    expect(written).toContain('        access: "authenticated",\n\n        exec: (http) => http.call(),\n');
  });

  it('reads a name as words', () => {
    expect(describeName('closeWarehouse')).toBe('Close warehouse');
  });

  it('sees a file that writes a blank line before exec', () => {
    expect(blankLineBeforeExec("    access: 'public',\n\n    exec: (http) => http.call(),")).toBe(true);
    expect(blankLineBeforeExec("    access: 'public',\n    exec: (http) => http.call(),")).toBe(false);
  });
});

const UI_SPEC = { name: 'cancelOrder', description: 'Cancel an order', page: { name: 'OrderPage', route: '/orders/:orderId' }, access: 'authenticated' } as const;

describe('writing a use case played on the screen', () => {
  it('opens its page first, each segment of its route a key of its input, the gestures left to write', () => {
    expect(uiUseCaseSource(UI_SPEC, { indent: '  ', quote: "'" })).toBe(
      [
        'export const cancelOrder = UseCases.create({',
        "  description: 'Cancel an order',",
        '  ui: {',
        "    access: 'authenticated',",
        '    exec: async (actor, { orderId }: { orderId: string }) => {',
        '      await actor.open(OrderPage, { orderId });',
        '    },',
        '  },',
        '});',
      ].join('\n'),
    );
  });

  it('opens a page without parameters with the page alone', () => {
    expect(uiUseCaseSource({ ...UI_SPEC, page: { name: 'CartPage', route: '/cart' } }, { indent: '  ', quote: "'" })).toContain(
      '    exec: async (actor) => {\n      await actor.open(CartPage);\n',
    );
  });

  it('is written in the quotes and indentation of its file', () => {
    const written = uiUseCaseSource(UI_SPEC, { indent: '    ', quote: '"' });

    expect(written).toContain('    description: "Cancel an order",\n');
    expect(written).toContain('        exec: async (actor, { orderId }: { orderId: string }) => {\n            await actor.open(OrderPage, { orderId });\n        },\n');
  });
});
