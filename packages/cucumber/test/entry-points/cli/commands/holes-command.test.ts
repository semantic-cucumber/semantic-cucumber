import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runHoles } from '../../../../src/entry-points/cli/commands/holes-command';
import type { MapHole } from '../../../../src/model/judgements/application/map-holes';

const holes: MapHole[] = [
  { id: 'unreceivedEvent:orders:OrderPlaced', kind: 'unreceivedEvent', fromService: 'orders', eventId: 'OrderPlaced' },
  { id: 'uncalledRoute:orders:POST /orders/{id}/invoice', kind: 'uncalledRoute', toService: 'orders', route: { method: 'POST', path: '/orders/{id}/invoice', scenarios: ['invoice.feature:4|An order is invoiced'] } },
];

type Branches = { readonly branch: string; readonly services: readonly string[] }[];

function play(argv: string[], { running = true, known = true, branches, unread, found = holes }: { running?: boolean; known?: boolean; branches?: Branches; unread?: readonly string[]; found?: readonly MapHole[] } = {}) {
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
      return known ? { application, holes: found, ...(branches !== undefined ? { branches } : {}), ...(unread !== undefined ? { unread } : {}) } : undefined;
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
        'Messages emitted with no tested receiver · 1',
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

  it('says first which services it could not read, what they play missing from the list', async () => {
    const { out } = await play(['shop'], { unread: ['shipping'] });

    expect(out.split('\n')[1]).toBe('The last run of shipping cannot be read by this version, so what its tests play is missing here.');
  });

  it('never takes the value of an option for the application', async () => {
    const { asked } = await play(['--port', '4300', 'demo-shop']);

    expect(asked).toEqual(['4243 demo-shop']);
  });

  it('gives them as JSON with --json, for a skill to read', async () => {
    const { out } = await play(['shop', '--json']);

    expect(JSON.parse(out)).toEqual({
      format: 1,
      application: 'shop',
      holes: [
        { id: 'unreceivedEvent:orders:OrderPlaced', kind: 'unreceivedEvent', fromService: 'orders', eventId: 'OrderPlaced' },
        { id: 'uncalledRoute:orders:POST /orders/{id}/invoice', kind: 'uncalledRoute', toService: 'orders', route: { method: 'POST', path: '/orders/{id}/invoice', scenarioKeys: ['invoice.feature:4|An order is invoiced'] } },
      ],
    });
  });

  // Both were named `scenario`: a reader could not tell which one to look up.
  it('names the keys of the scenarios that call a route apart from the titles of its samples', async () => {
    const sample = { scenario: 'An order is invoiced', url: '/invoices' };
    const unplayed: MapHole = {
      id: 'unplayedRoute:orders>billing:POST /invoices',
      kind: 'unplayedRoute',
      fromService: 'orders',
      toService: 'billing',
      route: { system: 'billing', method: 'POST', path: '/invoices', calls: { count: 2, scenarios: ['invoice.feature:4|An order is invoiced'], samples: [sample] } },
    };

    const { out } = await play(['shop', '--json'], { found: [unplayed] });

    expect(JSON.parse(out).holes[0].route.calls).toEqual({ count: 2, scenarioKeys: ['invoice.feature:4|An order is invoiced'], samples: [sample] });
  });

  it('starts the server when none runs: the holes are read from what it serves', async () => {
    const { started, asked } = await play(['shop'], { running: false });

    expect(started).toEqual([4242]);
    expect(asked).toEqual(['4243 shop']);
  });

  it('says so for an application no project declares, and without an application', async () => {
    expect(await play(['Nowhere'], { known: false })).toMatchObject({ code: 2, err: 'No project of this server declares the application “Nowhere”.' });
    expect(await play([])).toMatchObject({ code: 2, err: 'Usage: semantic-cucumber holes <application> [--json]' });
  });
});
