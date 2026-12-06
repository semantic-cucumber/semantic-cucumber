import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runHoles } from '../../../../src/entry-points/cli/commands/holes-command';
import type { MapHole } from '../../../../src/model/judgements/application/map-holes';

const holes: MapHole[] = [
  { id: 'unreceivedEvent:orders:OrderPlaced', kind: 'unreceivedEvent', fromService: 'orders', eventId: 'OrderPlaced' },
  { id: 'uncalledRoute:orders:POST /orders/{id}/invoice', kind: 'uncalledRoute', toService: 'orders', route: { method: 'POST', path: '/orders/{id}/invoice', scenarios: ['invoice.feature:4|An order is invoiced'] } },
];

type Branches = { readonly branch: string; readonly services: readonly string[] }[];

function play(argv: string[], { running = true, known = true, branches }: { running?: boolean; known?: boolean; branches?: Branches } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const started: number[] = [];
  const asked: string[] = [];
  let up = running;
  const promise = runHoles(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, {
    port: 4242,
    translate: createTranslator(CATALOGS.en, 'en'),
    locale: 'en',
    find: async () => (up ? { port: 4243 } : undefined),
    start: async (port) => {
      started.push(port);
      up = true;
    },
    fetchHoles: async (port, application) => {
      asked.push(`${port} ${application}`);
      return known ? { application, holes, ...(branches !== undefined ? { branches } : {}) } : undefined;
    },
  });
  return promise.then((code) => ({ code, out: out.join('\n'), err: err.join('\n'), started, asked }));
}

describe('semantic-cucumber holes', () => {
  it('lists what no test of the application plays yet, by kind, as the map does', async () => {
    const { code, out, asked } = await play(['shop']);

    expect(code).toBe(0);
    expect(asked).toEqual(['4243 shop']);
    expect(out).toBe(
      [
        'shop: 2 holes in the map, what no test plays yet.',
        '',
        'Events emitted with no tested receiver · 1',
        '  OrderPlaced ← orders',
        '',
        'Routes played for a service, with no tested caller · 1',
        '  POST /orders/{id}/invoice → orders',
      ].join('\n'),
    );
  });

  // The skill that fills the holes reads this line first: a hole between two branches may need no test.
  it('says first that the services are read on different branches, when they are', async () => {
    const branches = [{ branch: 'feature/returns', services: ['orders'] }, { branch: 'main', services: ['shipping', 'inventory'] }];

    const { out } = await play(['shop'], { branches });

    expect(out.split('\n')[1]).toBe('The services are not read on one branch: orders on feature/returns, shipping and inventory on main. A hole may come from this gap.');
  });

  it('never takes the value of an option for the application', async () => {
    const { asked } = await play(['--port', '4300', 'demo-shop']);

    expect(asked).toEqual(['4243 demo-shop']);
  });

  it('gives them as JSON with --json, for a skill to read', async () => {
    const { out } = await play(['shop', '--json']);

    expect(JSON.parse(out)).toEqual({ application: 'shop', holes });
  });

  it('starts the server when none runs: the holes are read from what it serves', async () => {
    const { started, asked } = await play(['shop'], { running: false });

    expect(started).toEqual([4242]);
    expect(asked).toEqual(['4243 shop']);
  });

  it('says so for an application no project declares, and without an application', async () => {
    expect(await play(['Nowhere'], { known: false })).toMatchObject({ code: 1, err: 'No project of this server declares the application “Nowhere”.' });
    expect(await play([])).toMatchObject({ code: 1, err: 'Usage: semantic-cucumber holes <application> [--json]' });
  });
});
