import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drivers, useDrivers, type BrowserClient, type SerializedLocator } from '@semantic-cucumber/system';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { Actor } from '../../../src/runtime/actors/actor';
import { UI } from '../../../src/runtime/front/pages';

const sharing = () =>
  UI.page({
    route: '/albums/:id',
    scope: UI.by.css('main'),
    access: 'authenticated',
    description: 'An album',
    elements: {
      accesses: UI.components.list(UI.by.css('li'), {
        fields: { name: 'strong', email: '.email' },
        actions: { withdraw: UI.components.button('Retirer') },
        description: 'Who has access to the album',
      }),
    },
  });

function listShowing(rows: readonly Record<string, string>[]) {
  const clicks: SerializedLocator[] = [];
  const client: BrowserClient = {
    filtersByContent: true,
    async open() {},
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    async snapshot(projection) {
      return { subject: projection.subject, items: rows };
    },
    async isVisible() {
      return true;
    },
    async click(locator) {
      clicks.push(locator);
    },
    async fill() {},
    async select() {},
    async close() {},
  };
  useDrivers({ browser: Drivers.browser(client) });
  return { clicks: () => clicks };
}

async function failureOf(acting: Promise<void>, expected: RegExp): Promise<void> {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
  try {
    const failure = expect(acting).rejects.toThrow(expected);
    await vi.runAllTimersAsync();
    await failure;
  } finally {
    vi.useRealTimers();
  }
}

afterEach(() => forgetDrivers());

describe('a row of a list, chosen by what it shows', () => {
  it('gives the targets of the row whose fields hold the values, each looked up inside that row', () => {
    listShowing([]);
    expect(sharing().accesses.row({ name: 'Bob' }).withdraw).toEqual({
      kind: 'role',
      role: 'button',
      name: 'Retirer',
      within: { kind: 'css', value: 'li', has: [{ select: 'strong', text: 'Bob' }] },
    });
  });

  // A list read by a function names no CSS per field: there is nothing to find a row by.
  it('is refused on a list that declares actions without fields', () => {
    expect(() => UI.components.list(UI.by.css('li'), { actions: { withdraw: UI.components.button('Retirer') } })).toThrow(/fields/);
  });

  it('refuses a field the list does not read, naming those it does', () => {
    listShowing([]);
    expect(() => sharing().accesses.row({ role: 'Bob' } as never)).toThrow(/role.*name, email/);
  });

  it('acts on the row once the list shows it', async () => {
    const spy = listShowing([{ name: 'Alice', email: 'a@x.io' }, { name: 'Bob', email: 'b@x.io' }]);

    await new Actor('member', 'member').click(sharing().accesses.row({ name: 'Bob' }).withdraw);

    expect(spy.clicks()).toHaveLength(1);
  });

  it('says which rows the list shows when none holds the values, without acting', async () => {
    const spy = listShowing([{ name: 'Alice', email: 'a@x.io' }]);

    await failureOf(
      new Actor('member', 'member').click(sharing().accesses.row({ name: 'Bob' }).withdraw),
      /no row of "Who has access to the album" holds \{ name: "Bob" \} — it shows \{ name: "Alice", email: "a@x.io" \}/,
    );
    expect(spy.clicks()).toEqual([]);
  });

  // Acting on the first would be a bet: the scenario names one row.
  it('refuses when several rows hold the values, without acting', async () => {
    const spy = listShowing([{ name: 'Bob', email: 'b@x.io' }, { name: 'Bob', email: 'bob@y.io' }]);

    await failureOf(
      new Actor('member', 'member').click(sharing().accesses.row({ name: 'Bob' }).withdraw),
      /2 rows of "Who has access to the album" hold \{ name: "Bob" \}/,
    );
    expect(spy.clicks()).toEqual([]);
  });
});
