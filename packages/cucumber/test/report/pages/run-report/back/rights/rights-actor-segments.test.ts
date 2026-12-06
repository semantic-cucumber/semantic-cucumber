import { describe, expect, it } from 'vitest';
import type { Right } from '../../../../../../src/model/judgements/project/model';
import { rightsScreenOf, type RightsModel } from '../../../../../../src/report/pages/run-report/back/rights/rights-view';


const right = (actor: string, grant: Right['grant'], reason: Right['reason'] = null): Right => ({ actor, grant, reason }) as Right;
const action = (name: string, domain: string, rights: Right[]) => ({ name, domain, rights });

const model = {
  actions: [
    action('Place an order', 'order', [right('customer', 'allowed'), right('visitor', 'refused', 'auth'), right('billing', 'refused', 'role')]),
    action('Cancel an order', 'order', [right('customer', 'refused', 'scope'), right('admin', 'allowed')]),
    action('Ship a parcel', 'shipping_desk', [right('warehouse', 'neutralised'), right('customer', 'unmeasured')]),
    action('Archive the orders', 'order', [right('nightly', 'possibleLeak')]),
    action('Read the stock', 'catalog', [right('legacy', 'inconclusive'), right('admin', 'refused')]),
    action('Tidy the shelves', '—', [right('sweeper', 'allowed'), right('customer', 'refused', 'role')]),
  ],
  actorKinds: { customer: 'human', visitor: 'anonymous', admin: 'human', billing: 'service', warehouse: 'webhook', nightly: 'cron', sweeper: 'bot' },
} as unknown as RightsModel;

const screen = () => rightsScreenOf(model);

describe('the segments of the rights by actor', () => {
  it('names each segment and gives the people a person, the others a machine', () => {
    expect(screen().segments.map(({ segment, label, icon }) => ({ segment, label, icon }))).toEqual([
  { segment: 'human', label: { key: 'explore.segment.people' }, icon: 'person' },
  { segment: 'system', label: { key: 'rights.segment.system' }, icon: 'machine' },
  { segment: 'none', label: { key: 'explore.segment.unclassified' }, icon: 'machine' },
]);
  });
});

describe('the cards of a segment', () => {
  it('names the actor with a capital, says its nature from the catalog or as written, and its number of use cases', () => {
    expect(screen().segments.map(({ segment, cards }) => ({ segment, cards }))).toEqual([
  {
    segment: 'human',
    cards: [
      { actor: 'customer', name: 'Customer', nature: { key: 'actorKind.human' }, count: { key: 'common.actions', params: { count: 4 } } },
      { actor: 'admin', name: 'Admin', nature: { key: 'actorKind.human' }, count: { key: 'common.actions', params: { count: 2 } } },
      { actor: 'visitor', name: 'Visitor', nature: { key: 'actorKind.anonymous' }, count: { key: 'common.actions', params: { count: 1 } } },
    ],
  },
  {
    segment: 'system',
    cards: [
      { actor: 'billing', name: 'Billing', nature: { key: 'actorKind.service' }, count: { key: 'common.actions', params: { count: 1 } } },
      { actor: 'nightly', name: 'Nightly', nature: { key: 'actorKind.cron' }, count: { key: 'common.actions', params: { count: 1 } } },
      { actor: 'sweeper', name: 'Sweeper', nature: 'bot', count: { key: 'common.actions', params: { count: 1 } } },
      { actor: 'warehouse', name: 'Warehouse', nature: { key: 'actorKind.webhook' }, count: { key: 'common.actions', params: { count: 1 } } },
    ],
  },
  {
    segment: 'none',
    cards: [
      { actor: 'legacy', name: 'Legacy', count: { key: 'common.actions', params: { count: 1 } } },
    ],
  },
]);
  });
});

describe('the detail of an actor', () => {
  it('titles each actor, names its domains, the one without a domain as such, and marks its actions with their glyph', () => {
    expect(screen().details).toEqual([
  {
    actor: 'admin',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Admin' } },
    domains: [
      { label: 'Catalog', count: 1, actions: [{ action: 'Read the stock', mark: 'forbidden', glyph: '🔒' }] },
      { label: 'Order', count: 1, actions: [{ action: 'Cancel an order', mark: 'allowed', glyph: '✓' }] },
    ],
  },
  {
    actor: 'billing',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Billing' } },
    domains: [
      { label: 'Order', count: 1, actions: [{ action: 'Place an order', mark: 'forbidden', glyph: '🔒' }] },
    ],
  },
  {
    actor: 'customer',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Customer' } },
    domains: [
      {
        label: 'Order',
        count: 2,
        actions: [
          { action: 'Place an order', mark: 'allowed', glyph: '✓' },
          { action: 'Cancel an order', mark: 'forbidden', glyph: '🔒' },
        ],
      },
      { label: 'Shipping desk', count: 1, actions: [{ action: 'Ship a parcel', mark: 'unmeasured', glyph: '?' }] },
      { label: { key: 'events.noDomain' }, count: 1, actions: [{ action: 'Tidy the shelves', mark: 'forbidden', glyph: '🔒' }] },
    ],
  },
  {
    actor: 'legacy',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Legacy' } },
    domains: [
      { label: 'Catalog', count: 1, actions: [{ action: 'Read the stock', mark: 'inconclusive', glyph: '◐' }] },
    ],
  },
  {
    actor: 'nightly',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Nightly' } },
    domains: [
      { label: 'Order', count: 1, actions: [{ action: 'Archive the orders', mark: 'possibleLeak', glyph: '🔓' }] },
    ],
  },
  {
    actor: 'sweeper',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Sweeper' } },
    domains: [
      { label: { key: 'events.noDomain' }, count: 1, actions: [{ action: 'Tidy the shelves', mark: 'allowed', glyph: '✓' }] },
    ],
  },
  {
    actor: 'visitor',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Visitor' } },
    domains: [
      { label: 'Order', count: 1, actions: [{ action: 'Place an order', mark: 'unauthenticated', glyph: '🔑' }] },
    ],
  },
  {
    actor: 'warehouse',
    title: { key: 'rights.actionsByDomain', params: { actor: 'Warehouse' } },
    domains: [
      { label: 'Shipping desk', count: 1, actions: [{ action: 'Ship a parcel', mark: 'neutralised', glyph: '⊘' }] },
    ],
  },
]);
  });
});

describe('the grids of the rights table', () => {
  it('titles each grid by its nature and heads its columns with its actors named', () => {
    expect(screen().grids.map(({ kind, heading, actors }) => ({ kind, heading, actors }))).toEqual([
  { kind: 'human', heading: { key: 'rights.group.human' }, actors: [{ actor: 'admin', name: 'Admin' }, { actor: 'customer', name: 'Customer' }] },
  { kind: 'anonymous', heading: { key: 'rights.group.anonymous' }, actors: [{ actor: 'visitor', name: 'Visitor' }] },
  { kind: 'service', heading: { key: 'rights.group.service' }, actors: [{ actor: 'billing', name: 'Billing' }] },
  { kind: 'cron', heading: { key: 'rights.group.cron' }, actors: [{ actor: 'nightly', name: 'Nightly' }] },
  { kind: 'webhook', heading: { key: 'rights.group.webhook' }, actors: [{ actor: 'warehouse', name: 'Warehouse' }] },
  { kind: 'unclassified', heading: { key: 'rights.group.unclassified' }, actors: [{ actor: 'legacy', name: 'Legacy' }] },
]);
  });

  it('names each domain of a grid readably, the one without a domain included', () => {
    expect(screen().grids.map(({ kind, domains }) => ({ kind, domains: domains.map((domain) => domain.label) }))).toEqual([
  { kind: 'human', domains: ['Catalog', 'Order', 'Shipping desk', { key: 'events.noDomain' }] },
  { kind: 'anonymous', domains: ['Order'] },
  { kind: 'service', domains: ['Order'] },
  { kind: 'cron', domains: ['Order'] },
  { kind: 'webhook', domains: ['Shipping desk'] },
  { kind: 'unclassified', domains: ['Catalog'] },
]);
  });

  it('gives each cell its mark, glyph and tone, and a tip naming the actor, the grant and the cause of a refusal', () => {
    expect(screen().grids.find((grid) => grid.kind === 'human')?.domains.map((domain) => domain.rows)).toEqual([
  [
    {
      action: 'Read the stock',
      cells: [
        { mark: 'forbidden', glyph: '🔒', tone: 'refused', title: ['admin', { key: 'grant.forbidden' }] },
        { mark: 'unknown', glyph: '–', tone: 'none', title: ['customer', { key: 'grant.unknown' }] },
      ],
    },
  ],
  [
    {
      action: 'Cancel an order',
      cells: [
        { mark: 'allowed', glyph: '✓', tone: 'allowed', title: ['admin', { key: 'grant.allowed' }] },
        { mark: 'forbidden', glyph: '🔒', tone: 'refused', title: ['customer', { key: 'grant.forbidden' }, { key: 'rights.cause.scope' }] },
      ],
    },
    {
      action: 'Place an order',
      cells: [
        { mark: 'unknown', glyph: '–', tone: 'none', title: ['admin', { key: 'grant.unknown' }] },
        { mark: 'allowed', glyph: '✓', tone: 'allowed', title: ['customer', { key: 'grant.allowed' }] },
      ],
    },
  ],
  [
    {
      action: 'Ship a parcel',
      cells: [
        { mark: 'unknown', glyph: '–', tone: 'none', title: ['admin', { key: 'grant.unknown' }] },
        { mark: 'unmeasured', glyph: '?', tone: 'none', title: ['customer', { key: 'grant.unmeasured' }] },
      ],
    },
  ],
  [
    {
      action: 'Tidy the shelves',
      cells: [
        { mark: 'unknown', glyph: '–', tone: 'none', title: ['admin', { key: 'grant.unknown' }] },
        { mark: 'forbidden', glyph: '🔒', tone: 'refused', title: ['customer', { key: 'grant.forbidden' }, { key: 'rights.cause.role' }] },
      ],
    },
  ],
]);
  });
});

describe('the blind note of the rights tab', () => {
  it('is said when the nature of no actor is known', () => {
    expect([rightsScreenOf(model).blind, rightsScreenOf({ ...model, actorKinds: {} }).blind]).toEqual([false, true]);
  });
});
