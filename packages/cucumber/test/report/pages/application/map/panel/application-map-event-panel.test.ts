import { describe, expect, it } from 'vitest';
import { eventPanelOf, linkShownOf, originOf, trunkPanelOf, type EventArrowsKnown, type EventPanelWords, type LinkWords } from '../../../../../../src/report/pages/application/map/panel/event-panel-reading';

const words: EventPanelWords = {
  edgeOne: '{from} sends it to {to}: {count} scenario receives it',
  edgeOther: '{from} sends it to {to}: {count} scenarios receive it',
  loose: '{from} sends it; no tested service receives it',
  causesTitle: 'What leads to it',
  reliability: 'Reliability:',
  method: 'Joined by',
  unknown: 'not judged',
  byNameOnly: 'the name only',
  unjudged: 'No message was recorded to judge it.',
  noCredible: 'none fed by the emitter',
  oneDifference: '1 difference',
  differences: '{count} differences',
  published: 'Published by {service}',
  received: 'Received by {service}',
  nonePublished: 'Nothing published',
  noneReceived: 'Nothing received',
};

const scenario = (index: number, title: string, rest: Partial<EventArrowsKnown['proofs'][string]['groups'][number]['scenarios'][number]> = {}) => ({
  index,
  title,
  status: 'credible',
  note: '',
  differences: [],
  differs: [],
  ...rest,
});

const known: EventArrowsKnown = {
  arrows: [
    { fromService: 'orders', toService: 'shipping', eventId: 'OrderConfirmed', published: '{"id":7,"total":12}', received: '{"id":7}' },
    { fromService: 'orders', eventId: 'OrderArchived', published: '{"id":7}' },
    { fromService: 'shipping', toService: 'storefront', eventId: 'ParcelShipped' },
  ],
  receivers: { 'orders|OrderConfirmed|shipping': 2, 'shipping|ParcelShipped|storefront': 1 },
  proofs: {
    'orders|OrderConfirmed|shipping': {
      level: 'content',
      reliability: 'by content',
      method: 'the content of the messages',
      said: '2 credible scenarios of 3',
      groups: [
        {
          useCase: 'prepare parcel + notify',
          credible: true,
          scenarios: [
            scenario(0, 'Prepares the parcel', { note: 'fed by orders · Given an order', received: '{"id":7}', nearest: '{"id":7,"total":12}' }),
            scenario(1, 'Prepares a gift', {
              status: 'hypothetical',
              differences: [{ path: 'total', said: 'total is published, not received' }],
              received: '{"id":8}',
              differs: ['total'],
            }),
          ],
        },
        {
          useCase: 'refund',
          credible: false,
          scenarios: [
            scenario(2, 'Refunds', {
              status: 'unjudged',
              note: 'no message',
              differences: [
                { path: 'id', said: 'id differs' },
                { path: 'total', said: 'total is null' },
              ],
              differs: ['id', 'total'],
            }),
          ],
        },
      ],
    },
  },
  causes: {
    'orders|OrderConfirmed|shipping': [
      [
        { text: 'storefront → orders · POST /orders — place order', depth: 0 },
        { text: 'orders → shipping · OrderConfirmed', depth: 1 },
      ],
    ],
  },
};

describe("an event arrow's panel", () => {
  it('tells what leads to a proven arrow, its proof and its receiver’s scenarios by use case, those the reader opened open', () => {
    expect(eventPanelOf({ from: 'orders', to: 'shipping', event: 'OrderConfirmed', key: 'orders|OrderConfirmed|shipping' }, known, [2], words)).toEqual({
  title: 'OrderConfirmed',
  count: 'orders sends it to shipping: 2 scenarios receive it',
  causes: {
    title: 'What leads to it',
    paths: [
      [
        { text: 'storefront → orders · POST /orders — place order', depth: 0 },
        { text: 'orders → shipping · OrderConfirmed', depth: 1 },
      ],
    ],
  },
  proof: {
    label: 'Reliability:',
    level: 'content',
    reliability: 'by content',
    method: 'Joined by the content of the messages',
    said: '2 credible scenarios of 3',
  },
  receivers: {
    key: 'orders|OrderConfirmed|shipping',
    groups: [
      {
        useCase: 'prepare parcel + notify',
        scenarios: [
          {
            index: 0,
            status: 'credible',
            title: 'Prepares the parcel',
            open: false,
            note: 'fed by orders · Given an order',
            differences: null,
            published: {
              label: 'Published by orders',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7,' }, { text: '  "total": 12' }, { text: '}' }],
              none: null,
            },
            received: {
              label: 'Received by shipping',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7' }, { text: '}' }],
              none: null,
            },
          },
          {
            index: 1,
            status: 'hypothetical',
            title: 'Prepares a gift · 1 difference',
            open: false,
            note: null,
            differences: { title: '1 difference', items: [{ path: 'total', said: 'total is published, not received' }] },
            published: {
              label: 'Published by orders',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7,' }, { text: '  "total": 12', path: 'total' }, { text: '}' }],
              none: null,
            },
            received: {
              label: 'Received by shipping',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 8' }, { text: '}' }],
              none: null,
            },
          },
        ],
      },
      {
        useCase: 'refund · none fed by the emitter',
        scenarios: [
          {
            index: 2,
            status: 'unjudged',
            title: 'Refunds · 2 differences',
            open: true,
            note: 'no message',
            differences: {
              title: '2 differences',
              items: [
                { path: 'id', said: 'id differs' },
                { path: 'total', said: 'total is null' },
              ],
            },
            published: {
              label: 'Published by orders',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7,', path: 'id' }, { text: '  "total": 12', path: 'total' }, { text: '}' }],
              none: null,
            },
            received: { label: 'Received by shipping', caption: null, lines: null, none: 'Nothing received' },
          },
        ],
      },
    ],
  },
  carried: null,
});
  });

  it('opens a lone scenario the first time, and none of several', () => {
    const lone: EventArrowsKnown = { ...known, proofs: { 'orders|OrderConfirmed|shipping': { ...known.proofs['orders|OrderConfirmed|shipping']!, groups: [known.proofs['orders|OrderConfirmed|shipping']!.groups[1]!] } } };
    const arrow = { from: 'orders', to: 'shipping', event: 'OrderConfirmed', key: 'orders|OrderConfirmed|shipping' };
    expect([eventPanelOf(arrow, lone, null, words).receivers, eventPanelOf(arrow, known, null, words).receivers]).toEqual([
  {
    key: 'orders|OrderConfirmed|shipping',
    groups: [
      {
        useCase: 'refund · none fed by the emitter',
        scenarios: [
          {
            index: 2,
            status: 'unjudged',
            title: 'Refunds · 2 differences',
            open: true,
            note: 'no message',
            differences: {
              title: '2 differences',
              items: [
                { path: 'id', said: 'id differs' },
                { path: 'total', said: 'total is null' },
              ],
            },
            published: {
              label: 'Published by orders',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7,', path: 'id' }, { text: '  "total": 12', path: 'total' }, { text: '}' }],
              none: null,
            },
            received: { label: 'Received by shipping', caption: null, lines: null, none: 'Nothing received' },
          },
        ],
      },
    ],
  },
  {
    key: 'orders|OrderConfirmed|shipping',
    groups: [
      {
        useCase: 'prepare parcel + notify',
        scenarios: [
          {
            index: 0,
            status: 'credible',
            title: 'Prepares the parcel',
            open: false,
            note: 'fed by orders · Given an order',
            differences: null,
            published: {
              label: 'Published by orders',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7,' }, { text: '  "total": 12' }, { text: '}' }],
              none: null,
            },
            received: {
              label: 'Received by shipping',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7' }, { text: '}' }],
              none: null,
            },
          },
          {
            index: 1,
            status: 'hypothetical',
            title: 'Prepares a gift · 1 difference',
            open: false,
            note: null,
            differences: { title: '1 difference', items: [{ path: 'total', said: 'total is published, not received' }] },
            published: {
              label: 'Published by orders',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7,' }, { text: '  "total": 12', path: 'total' }, { text: '}' }],
              none: null,
            },
            received: {
              label: 'Received by shipping',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 8' }, { text: '}' }],
              none: null,
            },
          },
        ],
      },
      {
        useCase: 'refund · none fed by the emitter',
        scenarios: [
          {
            index: 2,
            status: 'unjudged',
            title: 'Refunds · 2 differences',
            open: false,
            note: 'no message',
            differences: {
              title: '2 differences',
              items: [
                { path: 'id', said: 'id differs' },
                { path: 'total', said: 'total is null' },
              ],
            },
            published: {
              label: 'Published by orders',
              caption: null,
              lines: [{ text: '{' }, { text: '  "id": 7,', path: 'id' }, { text: '  "total": 12', path: 'total' }, { text: '}' }],
              none: null,
            },
            received: { label: 'Received by shipping', caption: null, lines: null, none: 'Nothing received' },
          },
        ],
      },
    ],
  },
]);
  });

  it('judges an arrow without a proof as not judged, and shows the messages it carried, each from its own end', () => {
    expect(eventPanelOf({ from: 'shipping', to: 'storefront', event: 'ParcelShipped', key: 'shipping|ParcelShipped|storefront' }, known, null, words)).toEqual({
  title: 'ParcelShipped',
  count: 'shipping sends it to storefront: 1 scenario receives it',
  causes: null,
  proof: {
    label: 'Reliability:',
    level: 'unjudged',
    reliability: 'not judged',
    method: 'Joined by the name only',
    said: 'No message was recorded to judge it.',
  },
  receivers: null,
  carried: {
    published: { label: 'Published by shipping', caption: null, lines: null, none: 'Nothing published' },
    received: { label: 'Received by storefront', caption: null, lines: null, none: 'Nothing received' },
  },
});
  });

  it('says an arrow without a receiver reaches nobody, with no proof and only what was published', () => {
    expect(eventPanelOf({ from: 'orders', event: 'OrderArchived', key: 'orders|OrderArchived|undefined' }, known, null, words)).toEqual({
  title: 'OrderArchived',
  count: 'orders sends it; no tested service receives it',
  causes: null,
  proof: null,
  receivers: null,
  carried: {
    published: {
      label: 'Published by orders',
      caption: null,
      lines: [{ text: '{' }, { text: '  "id": 7' }, { text: '}' }],
      none: null,
    },
    received: null,
  },
});
  });
});

const linkWords: LinkWords = {
  fromOutside: 'from outside',
  unreceived: 'no tested receiver',
  unknown: 'not judged',
  ambiguousCall: 'ambiguous call',
  outsideApi: 'outside API',
};
const linksKnown = {
  incoming: [{ eventIds: ['StockCounted', 'StockLost'] }, { eventIds: ['NewsletterAsked'] }],
  proofs: { 'orders|OrderConfirmed|shipping': { level: 'content', reliability: 'by content' } },
  calls: [{ proof: { level: 'route', reliability: 'route' } }, {}, {}, {}],
};

describe("a service's link", () => {
  it('says what each kind of link carries, the service at its other end, and how far it can be trusted', () => {
    expect([
      linkShownOf({ kind: 'edge', from: 'orders', to: 'shipping', event: 'OrderConfirmed', key: 'orders|OrderConfirmed|shipping' }, true, linksKnown, linkWords),
      linkShownOf({ kind: 'edge', from: 'orders', to: 'shipping', event: 'OrderConfirmed', key: 'orders|OrderConfirmed|shipping' }, false, linksKnown, linkWords),
      linkShownOf({ kind: 'edge', from: 'shipping', to: 'storefront', event: 'ParcelShipped', key: 'shipping|ParcelShipped|storefront' }, true, linksKnown, linkWords),
      linkShownOf({ kind: 'edge', from: 'orders', event: 'OrderArchived', key: 'orders|OrderArchived|undefined' }, true, linksKnown, linkWords),
      linkShownOf({ kind: 'incoming', index: 0, producer: 'warehouse' }, false, linksKnown, linkWords),
      linkShownOf({ kind: 'incoming', index: 1 }, false, linksKnown, linkWords),
      linkShownOf({ kind: 'call', index: 0, from: 'orders', to: 'catalog' }, true, linksKnown, linkWords),
      linkShownOf({ kind: 'call', index: 0, from: 'orders', to: 'catalog' }, false, linksKnown, linkWords),
      linkShownOf({ kind: 'call', index: 1, from: 'orders', to: 'inventory' }, true, linksKnown, linkWords),
      linkShownOf({ kind: 'call', index: 2, from: 'shipping', system: 'carrier' }, true, linksKnown, linkWords),
      linkShownOf({ kind: 'call', index: 3, from: 'storefront', candidates: ['catalog', 'customers'] }, true, linksKnown, linkWords),
      linkShownOf({ kind: 'call', index: 3, from: 'storefront' }, true, linksKnown, linkWords),
    ]).toEqual([
  { nature: 'event', event: 'OrderConfirmed', reach: '→ shipping', level: { level: 'content', reliability: 'by content' }, note: null },
  { nature: 'event', event: 'OrderConfirmed', reach: '← orders', level: { level: 'content', reliability: 'by content' }, note: null },
  { nature: 'event', event: 'ParcelShipped', reach: '→ storefront', level: { level: 'unjudged', reliability: 'not judged' }, note: null },
  { nature: 'event', event: 'OrderArchived', reach: '→ ? · no tested receiver', level: null, note: null },
  { nature: 'event', event: 'StockCounted, StockLost', reach: '← warehouse', level: null, note: 'from outside' },
  { nature: 'event', event: 'NewsletterAsked', reach: '← ?', level: null, note: 'from outside' },
  { nature: 'http', event: null, reach: '→ catalog', level: { level: 'route', reliability: 'route' }, note: null },
  { nature: 'http', event: null, reach: '← orders', level: { level: 'route', reliability: 'route' }, note: null },
  { nature: 'http', event: null, reach: '→ inventory', level: null, note: null },
  { nature: 'http', event: null, reach: '→ carrier', level: null, note: 'outside API' },
  { nature: 'http', event: null, reach: '→ ?', level: null, note: 'ambiguous call' },
  { nature: 'http', event: null, reach: '→ ?', level: null, note: 'outside API' },
]);
  });
});

describe("a trunk's panel", () => {
  it('names the event, says how many services its emitter sends it to, and lists its branches', () => {
    const branches = [
      { nature: 'event' as const, event: 'OrderPaid', reach: '→ shipping', level: { level: 'name', reliability: 'by name' }, note: null },
      { nature: 'event' as const, event: 'OrderPaid', reach: '→ ledger', level: null, note: null },
    ];
    expect(trunkPanelOf({ from: 'orders', event: 'OrderPaid' }, branches, { trunk: '{from} sends it to {count} services' })).toEqual({
  title: 'OrderPaid',
  said: 'orders sends it to 2 services',
  links: [
    { nature: 'event', event: 'OrderPaid', reach: '→ shipping', level: { level: 'name', reliability: 'by name' }, note: null },
    { nature: 'event', event: 'OrderPaid', reach: '→ ledger', level: null, note: null },
  ],
});
  });
});

const originWords = {
  kinds: { human: 'a person', webhook: 'a webhook', cron: 'a schedule' },
  receives: 'receives {event}',
  receivesPush: 'receives {event} by push',
  fromOutside: 'from outside the application',
};
const drawing = { width: 800, height: 400 };

describe('the actor who starts what is lit', () => {
  it('stands on its service, an icon and a name for an actor, the event received otherwise', () => {
    const node = { x: 200, y: 100 };
    expect([
      originOf({ actor: { name: 'a clerk', kind: 'human' } }, node, drawing, originWords),
      originOf({ actor: { name: 'the carrier', kind: 'webhook' } }, node, drawing, originWords),
      originOf({ actor: { name: 'nightly', kind: 'cron' } }, node, drawing, originWords),
      originOf({ actor: { name: 'the payments', kind: 'service' } }, node, drawing, originWords),
      originOf({ actor: { name: 'someone' } }, node, drawing, originWords),
      originOf({ received: { event: 'ParcelShipped', outside: false, push: true } }, { x: 600, y: 300 }, drawing, originWords),
      originOf({ received: { event: 'StockCounted', outside: true } }, node, drawing, originWords),
    ]).toEqual([
  { kind: 'human', icon: 'person', name: 'a clerk', label: 'a person', left: 25, top: 25 },
  { kind: 'webhook', icon: 'globe', name: 'the carrier', label: 'a webhook', left: 25, top: 25 },
  { kind: 'cron', icon: 'server', name: 'nightly', label: 'a schedule', left: 25, top: 25 },
  { kind: 'service', icon: 'server', name: 'the payments', label: null, left: 25, top: 25 },
  { kind: '', icon: 'person', name: 'someone', label: null, left: 25, top: 25 },
  { kind: 'event', icon: 'event', name: 'receives ParcelShipped by push', label: null, left: 75, top: 75 },
  { kind: 'event', icon: 'event', name: 'receives StockCounted', label: 'from outside the application', left: 25, top: 25 },
]);
  });

  it('is not drawn without an actor nor an event, nor off the map', () => {
    expect([originOf({}, { x: 1, y: 1 }, drawing, originWords), originOf({ actor: { name: 'a clerk' } }, undefined, drawing, originWords)]).toEqual([null, null]);
  });
});
