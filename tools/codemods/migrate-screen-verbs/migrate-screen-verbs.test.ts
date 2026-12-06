import { describe, expect, it } from 'vitest';
import type { SemanticFamily } from '../../../packages/system/src/core/system';
import { migrateScreenVerbs } from './migrate-screen-verbs';

const FAMILIES: Readonly<Record<string, SemanticFamily>> = {
  'Layout.toasts': 'shown',
  'Layout.toasts.visible': 'state',
  'Layout.toasts.shown': 'state',
  'CartPage.lines': 'state',
  'PaymentPage.confirm': 'state',
  'Browser.route': 'state',
  ordersDb: 'stored',
  mailbox: 'message',
};
const familyOf = (target: string): SemanticFamily | undefined =>
  Object.entries(FAMILIES)
    .filter(([declared]) => target === declared || target.startsWith(`${declared}.`))
    .sort(([a], [b]) => b.length - a.length)[0]?.[1];
const migrated = (source: string) => migrateScreenVerbs(source, { familyOf });

describe('migrateScreenVerbs', () => {
  it('writes a named negation as .not before the verb it denies', () => {
    expect(migrated(`Then.Fact('quiet').notCreatedIn(ordersDb.tables.orders, immediately()).notSent(mailbox, throughout('3s'));`).content).toBe(
      `Then.Fact('quiet').not.createdIn(ordersDb.tables.orders, immediately()).not.sent(mailbox, throughout('3s'));`,
    );
    expect(migrated(`Then.Fact('quiet').unchangedIn(ordersDb, immediately()).notRequested(payments, immediately());`).content).toBe(
      `Then.Fact('quiet').not.changedIn(ordersDb, immediately()).not.requested(payments, immediately());`,
    );
  });

  it('writes what a toaster noted during the When as what appears, and its absence under .not', () => {
    expect(migrated(`Then.Fact('saved').shown(Layout.toasts, within('5s'), (toasts) => toasts);`).content).toBe(
      `Then.Fact('saved').appears(Layout.toasts, within('5s'), (toasts) => toasts);`,
    );
    expect(migrated(`Then.Fact('no error').notShown(Layout.toasts, throughout('3s'));`).content).toBe(`Then.Fact('no error').not.appears(Layout.toasts, throughout('3s'));`);
  });

  it('writes what a page element shows at the check as .shown, the toaster read by itself', () => {
    expect(migrated(`Then.Fact('lines').holdsIn(CartPage.lines, within('5s'), (rows) => rows);`).content).toBe(`Then.Fact('lines').shown(CartPage.lines, within('5s'), (rows) => rows);`);
    expect(migrated(`Then.Fact('still').holdsIn(Layout.toasts.visible, (toasts) => toasts);`).content).toBe(`Then.Fact('still').shown(Layout.toasts, (toasts) => toasts);`);
  });

  it('says a visible element with .shown alone, and a hidden one with .not.shown', () => {
    expect(migrated(`Then.Fact('open').holdsIn(PaymentPage.confirm, within('5s'), Asserts.visible());`).content).toBe(`Then.Fact('open').shown(PaymentPage.confirm, within('5s'));`);
    expect(migrated(`Then.Fact('closed').holdsIn(PaymentPage.confirm, within('5s'), Asserts.hidden());`).content).toBe(`Then.Fact('closed').not.shown(PaymentPage.confirm, within('5s'));`);
    expect(migrated(`Then.Fact('closed').holdsIn(PaymentPage.confirm, Asserts.hidden());`).content).toBe(`Then.Fact('closed').not.shown(PaymentPage.confirm);`);
  });

  it('leaves .holdsIn on the browser and on a system', () => {
    const source = `Then.Fact('there').holdsIn(Browser.route, within('5s'), (route) => route).holdsIn(ordersDb, (db) => db);`;
    expect(migrated(source)).toMatchObject({ content: source, migrated: 0 });
  });

  it('counts what it rewrote, and leaves to a person a .shown whose target no declaration names', () => {
    const result = migrated(`Then.Fact('a').notSent(mailbox, immediately()).shown(somewhere, () => undefined);`);
    expect(result.migrated).toBe(1);
    expect(result.manual).toEqual(['steps.ts:1  shown(somewhere, …): no declaration says whether somewhere is a toaster or an element; write its verb by hand']);
  });
});
