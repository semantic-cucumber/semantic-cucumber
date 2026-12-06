import { describe, expect, it } from 'vitest';
import type { Right } from '../../../../../../src/model/judgements/project/model';
import { rightsScreenOf, rightsViewOf, type RightsModel } from '../../../../../../src/report/pages/run-report/back/rights/rights-view';

const right = (actor: string, grant: Right['grant'], reason: Right['reason'] = null): Right => ({ actor, grant, reason }) as Right;
const action = (name: string, domain: string, rights: Right[]) => ({ name, domain, rights });

const model = {
  actions: [
    action('Place an order', 'order', [right('customer', 'allowed'), right('visitor', 'refused', 'auth'), right('billing', 'refused', 'role')]),
    action('Cancel an order', 'order', [right('customer', 'refused', 'scope'), right('admin', 'allowed')]),
    action('Ship a parcel', 'shipping', [right('warehouse', 'neutralised'), right('customer', 'unmeasured')]),
    action('Archive the orders', 'order', [right('nightly', 'possibleLeak')]),
    action('Read the stock', 'catalog', [right('legacy', 'inconclusive'), right('admin', 'refused')]),
    action('Count the stock', 'catalog', [right('robot', 'allowed')]),
  ],
  actorKinds: { customer: 'human', visitor: 'anonymous', admin: 'human', billing: 'service', warehouse: 'webhook', nightly: 'cron' },
} as unknown as RightsModel;

describe('the blind note of the rights', () => {
  it('is shown when the nature of no actor is known', () => {
    expect([rightsViewOf(model).blind, rightsViewOf({ ...model, actorKinds: {} }).blind]).toEqual([false, true]);
  });
});

describe('the grids of the rights table', () => {
  const grids = rightsViewOf(model).grids;

  it('draws one grid per nature of actor in a fixed order, the unclassified last, none without an actor', () => {
    expect(grids.map((grid) => [grid.kind, grid.actors])).toEqual([
      ['human', ['admin', 'customer']],
      ['anonymous', ['visitor']],
      ['service', ['billing']],
      ['cron', ['nightly']],
      ['webhook', ['warehouse']],
      ['unclassified', ['legacy', 'robot']],
    ]);
  });

  it('lists in a grid the actions some of its actors has a right on, by domain then name', () => {
    expect(grids.map((grid) => [grid.kind, grid.domains.map((domain) => [domain.domain, domain.rows.map((row) => row.action)])])).toEqual([
      [
        'human',
        [
          ['catalog', ['Read the stock']],
          ['order', ['Cancel an order', 'Place an order']],
          ['shipping', ['Ship a parcel']],
        ],
      ],
      ['anonymous', [['order', ['Place an order']]]],
      ['service', [['order', ['Place an order']]]],
      ['cron', [['order', ['Archive the orders']]]],
      ['webhook', [['shipping', ['Ship a parcel']]]],
      ['unclassified', [['catalog', ['Count the stock', 'Read the stock']]]],
    ]);
  });

  it('marks each cell with the right of its actor, its refusal cause and its tone', () => {
    expect(grids.find((grid) => grid.kind === 'human')?.domains.flatMap((domain) => domain.rows)).toEqual([
      {
        action: 'Read the stock',
        cells: [
          { actor: 'admin', mark: 'forbidden', tone: 'refused' },
          { actor: 'customer', mark: 'unknown', tone: 'none' },
        ],
      },
      {
        action: 'Cancel an order',
        cells: [
          { actor: 'admin', mark: 'allowed', tone: 'allowed' },
          { actor: 'customer', cause: 'rights.cause.scope', mark: 'forbidden', tone: 'refused' },
        ],
      },
      {
        action: 'Place an order',
        cells: [
          { actor: 'admin', mark: 'unknown', tone: 'none' },
          { actor: 'customer', mark: 'allowed', tone: 'allowed' },
        ],
      },
      {
        action: 'Ship a parcel',
        cells: [
          { actor: 'admin', mark: 'unknown', tone: 'none' },
          { actor: 'customer', mark: 'unmeasured', tone: 'none' },
        ],
      },
    ]);
  });

  it('marks unknown the actor of a grid that has no right on the action', () => {
    expect(grids.find((grid) => grid.kind === 'unclassified')?.domains).toEqual([
      {
        domain: 'catalog',
        rows: [
          {
            action: 'Count the stock',
            cells: [
              { actor: 'legacy', mark: 'unknown', tone: 'none' },
              { actor: 'robot', mark: 'allowed', tone: 'allowed' },
            ],
          },
          {
            action: 'Read the stock',
            cells: [
              { actor: 'legacy', mark: 'inconclusive', tone: 'none' },
              { actor: 'robot', mark: 'unknown', tone: 'none' },
            ],
          },
        ],
      },
    ]);
  });
});

describe('the rights by actor', () => {
  const view = rightsViewOf(model);

  it('offers the people, the systems and the unclassified, each when it has an actor', () => {
    expect(view.segments.map((segment) => segment.segment)).toEqual(['human', 'system', 'none']);
  });

  it('orders the cards of a segment by their number of actions, then by name, each with its nature', () => {
    expect(view.segments.map((segment) => [segment.segment, segment.cards])).toEqual([
      [
        'human',
        [
          { actions: 3, actor: 'customer', kind: 'human' },
          { actions: 2, actor: 'admin', kind: 'human' },
          { actions: 1, actor: 'visitor', kind: 'anonymous' },
        ],
      ],
      [
        'system',
        [
          { actions: 1, actor: 'billing', kind: 'service' },
          { actions: 1, actor: 'nightly', kind: 'cron' },
          { actions: 1, actor: 'warehouse', kind: 'webhook' },
        ],
      ],
      [
        'none',
        [
          { actions: 1, actor: 'legacy' },
          { actions: 1, actor: 'robot' },
        ],
      ],
    ]);
  });

  it('details an actor by domain, its actions in the order of the model with the mark of its right', () => {
    expect([view.details.customer, view.details.admin]).toEqual([
      [
        {
          actions: [
            { action: 'Place an order', mark: 'allowed' },
            { action: 'Cancel an order', cause: 'rights.cause.scope', mark: 'forbidden' },
          ],
          domain: 'order',
        },
        { actions: [{ action: 'Ship a parcel', mark: 'unmeasured' }], domain: 'shipping' },
      ],
      [
        { actions: [{ action: 'Read the stock', mark: 'forbidden' }], domain: 'catalog' },
        { actions: [{ action: 'Cancel an order', mark: 'allowed' }], domain: 'order' },
      ],
    ]);
  });

  it('offers no segment of people when no actor is a person', () => {
    const machines = { ...model, actorKinds: { billing: 'service' } } as unknown as RightsModel;
    expect(rightsViewOf(machines).segments.map((segment) => [segment.segment, segment.cards.map((card) => card.actor)])).toEqual([
      ['system', ['billing']],
      ['none', ['customer', 'admin', 'legacy', 'nightly', 'robot', 'visitor', 'warehouse']],
    ]);
  });
});

describe('a leak in the rights table', () => {
  it('reads as a leak in its own tone, never as an allowed cell', () => {
    const cron = rightsViewOf(model).grids.find((grid) => grid.kind === 'cron');

    expect(cron?.domains.flatMap((domain) => domain.rows)).toEqual([{ action: 'Archive the orders', cells: [{ actor: 'nightly', mark: 'possibleLeak', tone: 'possibleLeak' }] }]);
  });
});

describe('a right no run proved, in the matrix and in the detail of an actor', () => {
  const unproven = { actor: 'customer', grant: 'unproven', reason: null, expected: { grant: 'refused', reason: 'role' }, unproven: 'failed' } as Right;
  const screen = rightsScreenOf({ actions: [action('Cancel an order', 'order', [unproven])], actorKinds: { customer: 'human' } } as unknown as RightsModel);
  const said = { key: 'rights.unproven.failed', params: { grant: { key: 'grant.forbidden' } } };

  it('bears the mark it expects and says it is not proven, instead of the grant the run did not prove', () => {
    expect(screen.grids[0]?.domains[0]?.rows[0]?.cells[0]).toEqual({ mark: 'forbidden', glyph: '🔒', tone: 'none', title: ['customer', said], unproven: said });
  });

  it('says so in the detail of the actor too', () => {
    expect(screen.details[0]?.domains[0]?.actions[0]).toEqual({ action: 'Cancel an order', mark: 'forbidden', glyph: '🔒', unproven: said });
  });
});

describe('a cell that grants a right while a scenario proved a refusal of the same actor', () => {
  const refusedElsewhere = {
    actions: [
      {
        ...action('Track a parcel', 'shipping', [right('customer', 'allowed')]),
        contexts: [
          { actor: 'customer', outcomes: [{ code: '200', grant: 'allowed', reason: null }] },
          { actor: 'customer', outcomes: [{ code: '404', grant: 'refused', reason: 'scope' }, { code: '401', grant: 'refused', reason: 'auth' }] },
        ],
      },
    ],
    actorKinds: { customer: 'human' },
  } as unknown as RightsModel;

  it('keeps its mark and names in its title each refusal the actor meets elsewhere, with its code and its cause', () => {
    const cell = rightsScreenOf(refusedElsewhere).grids[0]?.domains[0]?.rows[0]?.cells[0];

    expect(cell).toMatchObject({ mark: 'allowed', tone: 'allowed' });
    expect(cell?.title).toEqual([
      'customer',
      { key: 'grant.allowed' },
      { key: 'rights.refusedElsewhere', params: { code: '404', cause: { key: 'rights.cause.scope' } } },
      { key: 'rights.refusedElsewhere.bare', params: { code: '401' } },
    ]);
  });

  it('names once a refusal both a context and the right itself carry', () => {
    const [named] = refusedElsewhere.actions;
    const both = { ...refusedElsewhere, actions: [{ ...named, rights: [{ ...right('customer', 'allowed'), refusedElsewhere: [{ code: '401', reason: 'auth' }, { code: '403', reason: null }] }] }] } as unknown as RightsModel;

    expect(rightsScreenOf(both).grids[0]?.domains[0]?.rows[0]?.cells[0]?.title.slice(2)).toEqual([
      { key: 'rights.refusedElsewhere', params: { code: '404', cause: { key: 'rights.cause.scope' } } },
      { key: 'rights.refusedElsewhere.bare', params: { code: '401' } },
      { key: 'rights.refusedElsewhere.bare', params: { code: '403' } },
    ]);
  });

  it('names the refusals the right itself carries, as that of a screen whose contexts hold no code', () => {
    const onScreen = { actions: [action('Take a product off sale', 'catalog', [{ ...right('customer', 'allowed'), refusedElsewhere: [{ code: '403', reason: null }] }])], actorKinds: { customer: 'human' } } as unknown as RightsModel;

    expect(rightsScreenOf(onScreen).grids[0]?.domains[0]?.rows[0]?.cells[0]?.title).toEqual(['customer', { key: 'grant.allowed' }, { key: 'rights.refusedElsewhere.bare', params: { code: '403' } }]);
  });
});
