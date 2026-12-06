import { describe, expect, it } from 'vitest';
import { changeSaidOf, payloadViewOf, rowsTableOf, samplesViewOf, systemLabelOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/payload/payload-view';

const json = (value: unknown) => JSON.stringify(value);

describe('the label of a change', () => {
  // A key of the browser gives what it keeps now: an emptied cart says so, never « 0 entries ».
  it('says what a storage read at present keeps now, or that it keeps nothing any more', () => {
    expect([
      changeSaidOf({ change: { kind: 'keptNow', count: 0 } }),
      changeSaidOf({ change: { kind: 'keptNow', count: 2 } }),
      changeSaidOf({ change: { kind: 'keptNow' } }),
      changeSaidOf({ change: { kind: 'noLongerKept' } }),
    ]).toEqual([{ key: 'effect.keptNowEntries', params: { count: 0 } }, { key: 'effect.keptNowEntries', params: { count: 2 } }, { key: 'effect.keptNow' }, { key: 'effect.noLongerKept' }]);
  });

  it('says the answer the act of a scenario got as the response received', () => {
    expect(changeSaidOf({ change: { kind: 'answer' } })).toEqual({ key: 'effect.answer' });
  });

  it('keeps a summary already written, else says the change by its kind', () => {
    expect([
      changeSaidOf({ summary: '2 rows written' }),
      changeSaidOf({}),
      changeSaidOf({ change: { kind: 'entries', count: 3 } }),
      changeSaidOf({ change: { kind: 'countChange', delta: 2 } }),
      changeSaidOf({ change: { kind: 'countChange', delta: -1 } }),
      changeSaidOf({ change: { kind: 'state', created: 1, updated: 0, removed: 2 } }),
      changeSaidOf({ change: { kind: 'contentChanged' } }),
      changeSaidOf({ change: { kind: 'teleported' } }),
    ]).toEqual([
  '2 rows written',
  { key: 'effect.moved' },
  { key: 'effect.entries', params: { count: 3 } },
  { key: 'effect.added', params: { count: 2 } },
  { key: 'effect.removed', params: { count: 1 } },
  { list: [{ key: 'effect.created', params: { count: 1 } }, { key: 'effect.removedRows', params: { count: 2 } }], as: 'comma' },
  { key: 'effect.contentChanged' },
  { key: 'effect.moved' },
]);
  });
});

describe('the name of a system in two parts', () => {
  it('splits a page element at its last double colon, another system at its last arrow', () => {
    expect(['dom:orders::row', 'dom:orders', 'mail:outbox → receipt', 'db:orders → lines → item', 'db:orders'].map(systemLabelOf)).toEqual([
  { trunk: 'dom:orders', leaf: 'row' },
  { trunk: 'orders', leaf: null },
  { trunk: 'mail:outbox', leaf: 'receipt' },
  { trunk: 'db:orders → lines', leaf: 'item' },
  { trunk: 'db:orders', leaf: null },
]);
  });
});

describe('the samples of an effect', () => {
  it('shows the address the application called, not the route a mount point shortened it to', () => {
    const shortened = json({ method: 'GET', url: 'http://localhost:4200/categories/lamps/products', calledUrl: 'http://localhost:4200/api/catalog/categories/lamps/products', responseStatus: 200, responseBody: '[]' });

    const view = samplesViewOf([shortened]) as unknown as { items: readonly { url: string }[] };

    expect(view.items.map((item) => item.url)).toEqual(['http://localhost:4200/api/catalog/categories/lamps/products']);
  });

  it('groups several recorded calls by the response they got, saying when their requests differ', () => {
    const call = (url: string, status: number, responseBody: string, body?: string) => json({ method: 'GET', url, responseStatus: status, responseBody, ...(body === undefined ? {} : { body }) });
    expect(samplesViewOf([call('/stock/1', 200, '{"left":3}'), call('/stock/2', 200, '{"left":3}'), call('/stock/9', 404, '{}'), call('/stock/9', 404, '{}')])).toEqual({
  kind: 'requests',
  groups: [
    {
      head: { key: 'box.distinctCallsAnswered', params: { count: 2 } },
      requests: [
        { method: 'GET', url: '/stock/1', status: { code: 200, tone: 'ok' }, body: null },
        { method: 'GET', url: '/stock/2', status: { code: 200, tone: 'ok' }, body: null },
      ],
      response: '{\n  "left": 3\n}',
    },
    {
      head: { key: 'box.callsAnswered', params: { count: 2 } },
      requests: [{ method: 'GET', url: '/stock/9', status: { code: 404, tone: 'caution' }, body: null }],
      response: null,
    },
  ],
});
  });

  it('shows a single recorded call as sent, its body and response put in shape', () => {
    expect(samplesViewOf([json({ method: 'POST', url: '/orders', body: '{"ignored":true}', bodyText: '{"sku":"A1","qty":2}', responseStatus: 201, responseBody: '{"id":7}' })])).toEqual({
  kind: 'samples',
  items: [
    {
      kind: 'request',
      method: 'POST',
      url: '/orders',
      status: { code: 201, tone: 'ok' },
      body: '{\n  "sku": "A1",\n  "qty": 2\n}',
      response: '{\n  "id": 7\n}',
    },
  ],
});
  });

  it('says a response a file gave by the file, never as no response', () => {
    const file = { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 };
    expect(samplesViewOf([json({ method: 'GET', url: '/thumbnails/7', responseStatus: 200, responseFile: file })])).toEqual({
  kind: 'samples',
  items: [
    {
      kind: 'request',
      method: 'GET',
      url: '/thumbnails/7',
      status: { code: 200, tone: 'ok' },
      body: null,
      response: { key: 'box.servedFile', params: { name: 'fixtures/beach.jpg', type: 'image/jpeg', size: 48213 } },
    },
  ],
});
  });

  it('groups calls that got the same file together, and apart from those that got another', () => {
    const call = (url: string, name: string) => json({ method: 'GET', url, responseStatus: 200, responseFile: { name, contentType: 'image/jpeg', size: 10 } });
    const view = samplesViewOf([call('/thumbnails/1', 'fixtures/beach.jpg'), call('/thumbnails/2', 'fixtures/beach.jpg'), call('/thumbnails/3', 'fixtures/lighthouse.jpg')]);
    expect(view.kind === 'requests' ? view.groups.map((group) => group.requests.length) : []).toEqual([2, 1]);
  });

  it('lays out modifications field by field, numbered when there are several', () => {
    expect(samplesViewOf([json({ before: { status: 'new', total: 10 }, after: { status: 'paid', total: 10, paidAt: 'today' } }), json({ before: { tags: ['a'] }, after: { tags: ['a', 'b'] } })])).toEqual({
  kind: 'changes',
  records: [
    {
      index: 1,
      fields: [
        { field: 'status', before: { text: 'new' }, after: { text: 'paid' }, changed: true },
        { field: 'total', before: { text: '10' }, after: { text: '10' }, changed: false },
        { field: 'paidAt', before: null, after: { text: 'today' }, changed: true },
      ],
    },
    {
      index: 2,
      fields: [{ field: 'tags', before: { text: '["a"]' }, after: { text: '["a","b"]' }, changed: true }],
    },
  ],
});
  });

  it('lays out flat rows as a table, a wide one transposed', () => {
    expect([
      samplesViewOf([json({ id: 1, name: 'Mug', price: 9, meta: { color: 'red' } })]),
      samplesViewOf([json({ id: 1, name: 'Mug' }), json({ id: 2, name: 'Cup', note: null })]),
      samplesViewOf([json({ text: 'first' }), json({ text: 'second' }), json({ text: 'third' })]),
    ]).toEqual([
  {
    kind: 'table',
    transposed: true,
    columns: ['id', 'name', 'price', 'meta'],
    headers: [],
    rows: [[{ text: '1' }, { text: 'Mug' }, { text: '9' }, { text: '{\n  "color": "red"\n}', block: true }]],
  },
  {
    kind: 'table',
    transposed: true,
    columns: ['id', 'name', 'note'],
    headers: ['#1', '#2'],
    rows: [
      [{ text: '1' }, { text: 'Mug' }, null],
      [{ text: '2' }, { text: 'Cup' }, null],
    ],
  },
  {
    kind: 'table',
    transposed: false,
    columns: ['text'],
    headers: [],
    rows: [[{ text: 'first' }], [{ text: 'second' }], [{ text: 'third' }]],
  },
]);
  });

  it('shows anything else one sample at a time, as written or put in shape', () => {
    expect([samplesViewOf(['not json at all', json([1, 2]), '42']), samplesViewOf([]), samplesViewOf(undefined)]).toEqual([
  {
    kind: 'samples',
    items: [
      { kind: 'raw', text: 'not json at all' },
      { kind: 'raw', text: '[\n  1,\n  2\n]' },
      { kind: 'raw', text: '42' },
    ],
  },
  { kind: 'samples', items: [] },
  { kind: 'samples', items: [] },
]);
  });
});

describe('the rows written, laid out directly as a table', () => {
  it('lays out any number of rows, none included', () => {
    expect([rowsTableOf([{ id: 1, total: 12.5 }, { id: 2, total: null }]), rowsTableOf([])]).toEqual([
  {
    kind: 'table',
    transposed: false,
    columns: ['id', 'total'],
    headers: [],
    rows: [
      [{ text: '1' }, { text: '12.5' }],
      [{ text: '2' }, null],
    ],
  },
  { kind: 'table', transposed: false, columns: [], headers: [], rows: [] },
]);
  });
});

describe('the dialog of a payload', () => {
  it('says each effect: its system, its change, its description, where it comes from, its capture and its samples', () => {
    expect(
      payloadViewOf([
        {
          system: 'dom:orders::row',
          change: { kind: 'entries', count: 1 },
          description: 'The rows of the orders table',
          capture: 'data:image/png;base64,AAAA',
          samples: [json({ id: 1 })],
          example: { scenario: 'Place an order', feature: 'features/orders.feature', label: 'place an order' },
          producers: [
            { scenario: 'Place an order', feature: 'features/orders.feature' },
            { scenario: 'Reorder', feature: 'features/orders.feature', label: 'reorder an order' },
            { scenario: 'Place an order', feature: 'features/legacy.feature' },
          ],
        },
        { system: 'mail:outbox', summary: 'sent', samples: ['plain text'] },
      ]),
    ).toEqual({
  effects: [
    {
      system: { trunk: 'dom:orders', leaf: 'row' },
      change: { key: 'effect.entries', params: { count: 1 } },
      description: 'The rows of the orders table',
      provenance: {
        example: 'place an order',
        feature: 'features/orders.feature',
        others: { summary: { key: 'box.alsoObserved', params: { count: 2 } }, names: ['reorder an order', 'Place an order'] },
      },
      capture: { src: 'data:image/png;base64,AAAA', alt: { key: 'box.captureAlt', params: { system: 'dom:orders::row' } } },
      samples: { kind: 'table', transposed: false, columns: ['id'], headers: [], rows: [[{ text: '1' }]] },
    },
    {
      system: { trunk: 'mail:outbox', leaf: null },
      change: 'sent',
      samples: { kind: 'samples', items: [{ kind: 'raw', text: 'plain text' }] },
    },
  ],
});
  });
});
