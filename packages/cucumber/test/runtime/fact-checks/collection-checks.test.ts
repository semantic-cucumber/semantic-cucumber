import { describe, expect, it } from 'vitest';
import { assertAllCarry, assertContains, assertCount, assertEmpty, assertExactly } from '../../../src/runtime/fact-checks/collection-checks';
import { expectedListOf } from '../../../src/runtime/front/expected-element';

const tableOf = (...rows: Record<string, string>[]) => ({ hashes: () => rows });

function assertExactlyThese(observed: readonly unknown[], expected: unknown): void {
  const list = expectedListOf(expected);
  if (list === undefined) throw new Error('The test expects a list.');
  assertExactly(observed, list);
}

function messageOf(assertion: () => void): string {
  try {
    assertion();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('the assertion passed');
}

describe('an expected element looked for among the observed ones, by deep subset', () => {
  const products = [
    { id: 'p-1', name: 'Blue mug', categories: ['kitchen', 'ceramic'], meta: { shelf: 'a1' } },
    { id: 'p-2', name: 'Teapot', categories: ['tea'], meta: { shelf: 'b2' } },
  ];

  it('compares nested values deeply (array, object)', () => {
    expect(() => assertContains(products, { id: 'p-1', categories: ['kitchen', 'ceramic'] })).not.toThrow();
    expect(() => assertContains(products, { id: 'p-1', meta: { shelf: 'a1' } })).not.toThrow();
  });

  it('reads a nested expected array as every element, in any order, never as one of these values (unlike mocks)', () => {
    expect(() => assertContains(products, { id: 'p-1', categories: ['ceramic', 'kitchen'] })).not.toThrow();
    expect(() => assertContains(products, { id: 'p-1', categories: ['kitchen'] })).toThrow();
  });

  it('throws a closest-match diagnostic naming the differing key', () => {
    expect(() => assertContains(products, { id: 'p-1', name: 'Red mug' })).toThrow(/name.*expected.*Red mug.*≠.*Blue mug/s);
  });

  it('throws on an empty collection', () => {
    expect(() => assertContains([], { id: 'p-1' })).toThrow(/empty collection/);
  });

  it('matches a nested object as a recursive subset, ignoring extra fields at any depth', () => {
    const events = [{ type: 'StockChanged', payload: { sku: 'TSHIRT', levels: [{ name: 'available', value: 3 }], warehouseId: 'w-1' } }];

    expect(() => assertContains(events, { type: 'StockChanged', payload: { sku: 'TSHIRT' } })).not.toThrow();
  });

  it('compares a nested array of objects one to one, each element partial', () => {
    const orders = [{ id: 'o-1', items: [{ sku: 'TSHIRT', quantity: 2, price: 1500 }] }];

    expect(() => assertContains(orders, { items: [{ sku: 'TSHIRT', quantity: 2 }] })).not.toThrow();
    expect(() => assertContains(orders, { items: [] })).toThrow();
    expect(() => assertContains(orders, { items: [{ sku: 'MUG' }] })).toThrow();
  });

  it('requires as many elements in a nested array as the expected one lists', () => {
    const customers = [{ id: 'c-1', roles: ['admin', 'support'] }];

    expect(() => assertContains(customers, { id: 'c-1', roles: ['support', 'admin'] })).not.toThrow();
    expect(() => assertContains(customers, { id: 'c-1', roles: ['admin'] })).toThrow();
  });

  it('pairs a nested array without greed, at every depth', () => {
    const events = [{ lines: [{ type: 'A', id: 1 }, { type: 'A', id: 2 }] }];
    const deeper = [{ batch: { events } }];

    expect(() => assertContains(events, { lines: [{ type: 'A' }, { type: 'A', id: 1 }] })).not.toThrow();
    expect(() => assertContains(deeper, { batch: { events: [{ lines: [{ type: 'A' }, { type: 'A', id: 1 }] }] } })).not.toThrow();
  });

  it('compares a scalar strictly: "2" is not 2', () => {
    expect(() => assertContains([{ quantity: 2 }], { quantity: '2' })).toThrow();
  });
});

describe('a list of expected elements, each looked for among the observed ones', () => {
  it('finds each element of a list, one to one, extra observed ones allowed', () => {
    const published = [{ type: 'CustomerRegistered' }, { type: 'AuditLogged' }, { type: 'WelcomeMailQueued' }];

    expect(() => assertContains(published, [{ type: 'CustomerRegistered' }, { type: 'WelcomeMailQueued' }])).not.toThrow();
    expect(() => assertContains(published, [{ type: 'CustomerRegistered' }, { type: 'CustomerRegistered' }])).toThrow();
  });

  it('reads a DocString decoded into an array as a list, not as one element equal to it', () => {
    const published = [{ type: 'CustomerRegistered', id: 1 }, { type: 'WelcomeMailQueued', id: 2 }];
    const docString: unknown = JSON.parse('[{ "type": "CustomerRegistered" }, { "type": "WelcomeMailQueued" }]');

    expect(() => assertContains(published, docString)).not.toThrow();
  });

  it('looks for an element that is itself an array wrapped in a list of one', () => {
    const rolesPerCall = [['admin', 'support'], ['viewer']];

    expect(() => assertContains(rolesPerCall, [['support', 'admin']])).not.toThrow();
    expect(() => assertContains(rolesPerCall, [['admin']])).toThrow();
  });

  it('names what is missing and on what the closest element differs', () => {
    expect(() => assertContains([{ sku: 'TSHIRT', quantity: 1 }], [{ sku: 'TSHIRT', quantity: 2 }])).toThrow(
      /missing: \[\{"sku":"TSHIRT","quantity":2\}\] — the closest to \{"sku":"TSHIRT","quantity":2\} differs on — quantity: expected 2 ≠ observed 1/,
    );
  });
});

describe('the exact collection, one to one', () => {
  const orderHistory = [
    { warehouseId: 'w-1', trackingNumber: 't-1', id: 7 },
    { warehouseId: 'w-2', trackingNumber: 't-2', id: 8 },
  ];

  it('accepts the same elements in another order, ignoring extra fields', () => {
    expect(() => assertExactlyThese(orderHistory, [{ warehouseId: 'w-2', trackingNumber: 't-2' }, { warehouseId: 'w-1' }])).not.toThrow();
  });

  it('names the missing element and the unexpected one', () => {
    expect(() => assertExactlyThese(orderHistory, [{ warehouseId: 'w-1' }, { warehouseId: 'w-3' }])).toThrow(
      'Expected exactly 2 element(s), observed 2 — missing: [{"warehouseId":"w-3"}] — unexpected: [{"warehouseId":"w-2","trackingNumber":"t-2","id":8}].',
    );
  });

  // A one-field typo hid in two lines of JSON.
  it('names the field on which a missing element differs from the closest observed one', () => {
    expect(() => assertExactlyThese(orderHistory, [{ warehouseId: 'w-1' }, { warehouseId: 'w-2', trackingNumber: 't-X' }])).toThrow(
      'the closest to {"warehouseId":"w-2","trackingNumber":"t-X"} differs on — trackingNumber: expected "t-X" ≠ observed "t-2"',
    );
  });

  it('names the path of the nested field on which a missing element differs', () => {
    const requests = [{ id: 's1', data: { owner: { name: 'Alice', email: 'alice@demo-shop.test' }, order: 'S' } }];

    expect(() => assertExactlyThese(requests, [{ data: { owner: { name: 'Alice', email: 'bob@demo-shop.test' } } }])).toThrow(
      'differs on — data.owner.email: expected "bob@demo-shop.test" ≠ observed "alice@demo-shop.test"',
    );
  });

  it('names a nested field the observed element lacks as absent', () => {
    expect(() => assertExactlyThese([{ id: 's1', data: {} }], [{ id: 's1', data: { owner: 'Alice' } }])).toThrow('differs on — data.owner: expected "Alice" ≠ observed (absent)');
  });

  it('keeps comparing an array as a whole, without naming indices', () => {
    expect(() => assertExactlyThese([{ id: 'd', tags: ['a', 'b'] }], [{ id: 'd', tags: ['a'] }])).toThrow('differs on — tags: expected ["a"] ≠ observed ["a","b"]');
  });

  it('compares each observed element with one missing element only', () => {
    const message = messageOf(() => assertExactlyThese(orderHistory, [{ warehouseId: 'w-1', trackingNumber: 't-X' }, { warehouseId: 'w-1', trackingNumber: 't-Y' }]));

    // w-1 is the closest to both; it explains the first, and w-2 shares no key with the second.
    expect(message.match(/the closest to/g)).toHaveLength(1);
    expect(message).toContain('trackingNumber: expected "t-X" ≠ observed "t-1"');
    expect(message).not.toContain('"t-Y" ≠');
  });

  it('refuses an extra observed element, even when every expected one is there', () => {
    expect(() => assertExactlyThese(orderHistory, [{ warehouseId: 'w-1' }])).toThrow(/observed 2 — unexpected: \[\{"warehouseId":"w-2"/);
  });

  it('requires one observed element per expected one, even for two identical expected ones', () => {
    expect(() => assertExactlyThese([{ warehouseId: 'w-1' }], [{ warehouseId: 'w-1' }, { warehouseId: 'w-1' }])).toThrow(/missing: \[\{"warehouseId":"w-1"\}\]/);
  });

  it('pairs regardless of order: a broad expected element does not take a narrow one’s match', () => {
    expect(() => assertExactlyThese(orderHistory, [{}, { warehouseId: 'w-1' }])).not.toThrow();
  });

  it('accepts two empty collections', () => {
    expect(() => assertExactlyThese([], [])).not.toThrow();
  });
});

describe('a collection expected empty', () => {
  it('passes on an empty collection and throws listing the intruders', () => {
    expect(() => assertEmpty([])).not.toThrow();
    expect(() => assertEmpty([{ id: 'p-1' }, { id: 'p-2' }])).toThrow(/2 element.*p-1.*p-2/s);
  });
});

describe('the DataTable looked for among the observed elements, each row with its own', () => {
  it('reads each cell towards the type observed in front of it', () => {
    const lines = [{ sku: 'TSHIRT', quantity: 2, gift: false }, { sku: 'MUG', quantity: 1, gift: true }];

    expect(() => assertContains(lines, tableOf({ sku: 'MUG', quantity: '1', gift: 'true' }))).not.toThrow();
  });

  it('tolerates the observed elements the table does not describe', () => {
    expect(() => assertContains([{ tool: 'hammer' }, { tool: 'saw' }], tableOf({ tool: 'hammer' }))).not.toThrow();
  });

  it('requires one observed element per row: two hammers expected, one observed, fails and says the second is the first counted twice', () => {
    expect(() => assertContains([{ tool: 'hammer', id: 1 }], tableOf({ tool: 'hammer' }, { tool: 'hammer' }))).toThrow(
      /\{ tool: "hammer" \} is carried by 1 observed element\(s\), each already paired with another expected one/,
    );
  });

  it('finds the pairing where a greedy assignment would fail', () => {
    const observed = [{ kind: 'tool', name: 'hammer' }, { kind: 'tool', name: 'saw' }];

    expect(() => assertContains(observed, tableOf({ kind: 'tool' }, { kind: 'tool', name: 'hammer' }))).not.toThrow();
  });

  it('names the closest observed element and the cell on which it differs', () => {
    expect(() => assertContains([{ id: 'n-1', muted: false }], tableOf({ id: 'n-1', muted: 'true' }))).toThrow(
      /the closest to \{ id: "n-1", muted: "true" \} differs on — muted: expected "true" ≠ observed false/,
    );
  });

  it('says when nothing was observed, rather than pointing at a phantom element', () => {
    expect(() => assertContains([], tableOf({ id: 'n-1' }))).toThrow(/no element was observed/);
  });
});

describe('the DataTable as the exact collection: the rows and nothing else', () => {
  it('passes on the rows of the table in any order', () => {
    const lines = [{ sku: 'MUG', quantity: 1 }, { sku: 'TSHIRT', quantity: 2 }];

    expect(() => assertExactlyThese(lines, tableOf({ sku: 'TSHIRT', quantity: '2' }, { sku: 'MUG', quantity: '1' }))).not.toThrow();
  });

  it('refuses an observed element the table does not describe', () => {
    const lines = [{ sku: 'TSHIRT', quantity: 2 }, { sku: 'CAP', quantity: 1 }];

    expect(() => assertExactlyThese(lines, tableOf({ sku: 'TSHIRT', quantity: '2' }))).toThrow(/unexpected: \[\{"sku":"CAP","quantity":1\}\]/);
  });

  it('says that table.hashes() turned a number into text', () => {
    const lines = [{ sku: 'TSHIRT', quantity: 2 }, { sku: 'MUG', quantity: 1 }];

    expect(() => assertExactlyThese(lines, tableOf({ sku: 'TSHIRT', quantity: '2' }, { sku: 'MUG', quantity: '1' }).hashes())).toThrow(
      /"2" \(text\) vs 2 \(number\): pass the DataTable itself, not table.hashes\(\)/,
    );
  });
});

describe('a date written without time zone against a relative cell of the DataTable', () => {
  const two = (value: number) => String(value).padStart(2, '0');
  const localNow = (): string => {
    const at = new Date();
    return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
  };
  const why = /placed_at: "[\d-]+ [\d:]+" has no time zone, so its instant is unknown and cannot be compared to "now"\. Have the service write its dates with their zone \(2026-03-01T10:00:00Z, \+01:00\), or turn the value into a Date in the callback of the Then, read in the zone the service writes in/;

  it('fails, and says why and what to do, on a table of that one column', () => {
    expect(() => assertContains([{ placed_at: localNow() }], tableOf({ placed_at: 'now' }))).toThrow(why);
    expect(() => assertExactlyThese([{ placed_at: localNow() }], tableOf({ placed_at: 'now' }))).toThrow(why);
  });

  it('says it once, among the other differences of a wider row', () => {
    const message = messageOf(() => assertContains([{ id: 'A-1', placed_at: localNow() }], tableOf({ id: 'A-1', placed_at: 'now' })));

    expect(message.match(/has no time zone/g)).toHaveLength(1);
  });

  it('offers a fixed date for a duration, which a Given can set', () => {
    expect(() => assertContains([{ placed_at: '2026-03-01 10:00:00' }], tableOf({ placed_at: '3 days ago' }))).toThrow(
      /compared to "3 days ago"\. .*, or write a fixed date in the Given and the same date in the Then/,
    );
  });

  it('says nothing of a date without time zone when another cell is what differs', () => {
    const observed = [{ id: 'A-1', placed_at: '2026-03-01T10:00:00Z' }, { id: 'B-1', placed_at: '2026-03-01 10:00:00' }];

    expect(() => assertContains(observed, tableOf({ id: 'A-2', placed_at: 'now' }))).toThrow(/^(?![\s\S]*has no time zone)/);
  });
});

describe('a failure message reaches the report, and never writes a secret', () => {
  const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJjLTEifQ.c2lnbmF0dXJl';

  it('masks the observed value under a sensitive name, and still names the field that differs', () => {
    const failure = () => assertContains([{ email: 'alice@demo-shop.test', password_hash: 'h-123' }], { email: 'alice@demo-shop.test', password_hash: 'h-999' });

    expect(failure).toThrow('password_hash: expected <redacted> ≠ observed <redacted>');
    expect(failure).toThrow(/^(?![\s\S]*h-123)(?![\s\S]*h-999)/);
  });

  it('masks the value of a cookie named after a secret, and a JSON web token wherever it stands', () => {
    const failure = () => assertContains([{ name: 'session', value: 'opaque-1' }, { name: 'last', value: token }], { name: 'theme', value: 'dark' });

    expect(failure).toThrow('value: expected "dark" ≠ observed <redacted>');
    expect(failure).toThrow(/^(?![\s\S]*opaque-1)(?![\s\S]*eyJ)/);
  });

  it('masks a secret in a body the observed call carries serialised', () => {
    const failure = () => assertAllCarry([{ url: '/sessions', bodyText: '{"email":"alice@demo-shop.test","password":"correct horse"}' }], { url: '/accounts' });

    expect(failure).toThrow(/^(?![\s\S]*correct horse)/);
    expect(failure).toThrow('alice@demo-shop.test');
  });

  it('masks the criterion and the elements of a count that is wrong under a sensitive column', () => {
    const customers = [{ id: 'c-1', password_hash: 'h-1' }];
    const failure = () => assertCount(customers, 2, { among: customers, criteria: [{ password_hash: 'h-1' }] });

    expect(failure).toThrow('where { password_hash: <redacted> }');
    expect(failure).toThrow(/^(?![\s\S]*h-1)/);
  });

  it('masks a sensitive column of a row updated, on the side before as on the side after', () => {
    const updated = [{ before: { id: 'c-1', password_hash: 'h-1' }, after: { id: 'c-1', password_hash: 'h-2' } }];
    const failure = () => assertContains(updated, { before: { password_hash: 'h-0' }, after: { password_hash: 'h-2' } });

    expect(failure).toThrow(/before\.password_hash: expected <redacted> ≠ observed <redacted>/);
    expect(failure).toThrow(/^(?![\s\S]*h-[012])/);
  });

  it('masks the observed cell of a table under a sensitive column', () => {
    const failure = () => assertContains([{ id: 'c-1', password_hash: 'h-123' }], tableOf({ id: 'c-1', password_hash: 'other' }));

    expect(failure).toThrow(/password_hash: expected "other" ≠ observed <redacted>/);
    expect(failure).toThrow(/^(?![\s\S]*h-123)/);
  });
});

describe('a Date, a Buffer or any value that is no plain object, written in the code, is compared whole', () => {
  const placed = new Date('2026-03-01T10:00:00.000Z');
  const other = new Date('2020-01-01T10:00:00.000Z');

  it('fails on another instant, and names the two dates', () => {
    expect(() => assertContains([{ id: 'A-1', placed_at: placed }], { id: 'A-1', placed_at: other })).toThrow(
      'placed_at: expected Date(2020-01-01T10:00:00.000Z) ≠ observed Date(2026-03-01T10:00:00.000Z)',
    );
  });

  it('fails on a value that is no date at all', () => {
    expect(() => assertContains([{ id: 'A-1', placed_at: {} }], { id: 'A-1', placed_at: other })).toThrow();
  });

  it('passes on the same instant carried by another Date', () => {
    expect(() => assertContains([{ id: 'A-1', placed_at: placed }], { id: 'A-1', placed_at: new Date(placed.getTime()) })).not.toThrow();
  });

  it('compares a nested date by its instant', () => {
    expect(() => assertContains([{ data: { at: placed } }], { data: { at: other } })).toThrow();
  });

  it('holds the exact collection and what every element carries to the same rule', () => {
    expect(() => assertExactlyThese([{ placed_at: placed }], [{ placed_at: other }])).toThrow();
    expect(() => assertAllCarry([{ placed_at: placed }], { placed_at: other })).toThrow();
  });

  it('names an expected date alone as a date, not as an empty object', () => {
    expect(() => assertContains([placed], other)).toThrow('No observed element equals Date(2020-01-01T10:00:00.000Z); observed: [Date(2026-03-01T10:00:00.000Z)].');
  });

  it('tells a date from its ISO text in the message', () => {
    expect(() => assertContains([{ placed_at: placed.toISOString() }], { placed_at: placed })).toThrow(
      'placed_at: expected Date(2026-03-01T10:00:00.000Z) ≠ observed "2026-03-01T10:00:00.000Z"',
    );
  });

  it('writes a date nested in an element as a date too', () => {
    expect(() => assertAllCarry([{ placed_at: placed }], { placed_at: other })).toThrow('Expected every element to carry {"placed_at":"Date(2020-01-01T10:00:00.000Z)"}');
  });

  it('compares a binary column whole: a longer Buffer is another value', () => {
    expect(() => assertContains([{ data: Buffer.from([1, 2, 3]) }], { data: Buffer.from([1, 2]) })).toThrow();
    expect(() => assertContains([{ pattern: {} }], { pattern: /A-\d+/ })).toThrow();
  });
});

describe('what all the elements share', () => {
  it('names how many do not carry it, and on what the first one differs', () => {
    const mixed = [{ order_id: 'o-1', sku: 'TSHIRT' }, { order_id: 'o-2', sku: 'MUG' }];

    expect(() => assertAllCarry(mixed, { order_id: 'o-1' })).toThrow(
      'Expected every element to carry {"order_id":"o-1"}, but 1 of 2 do(es) not: {"order_id":"o-2","sku":"MUG"} — order_id: expected "o-1" ≠ observed "o-2".',
    );
  });
});

describe('the failure messages of a count on a large collection', () => {
  const rows = Array.from({ length: 2000 }, (_, index) => ({ id: `r-${index}`, warehouse: 'w-1' }));
  const messages = [messageOf(() => assertCount(rows, 0)), messageOf(() => assertCount([], 1, { among: rows, criteria: [{ warehouse: 'w-2' }] }))];

  it('show five of the elements observed, and how many more', () => {
    for (const message of messages) {
      expect(message).toContain('… (+1995)');
      expect(message).not.toContain('r-5"');
    }
  });

  it('are written as the others: a capital first, a period last', () => {
    for (const message of messages) expect(message).toMatch(/^[A-Z][\s\S]*\.$/);
  });
});
