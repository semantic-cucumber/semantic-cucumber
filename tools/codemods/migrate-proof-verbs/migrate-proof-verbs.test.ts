import { describe, expect, it } from 'vitest';
import type { SemanticFamily } from '../../../packages/system/src/core/system';
import { migrateProofVerbs } from './migrate-proof-verbs';

const FAMILIES: Readonly<Record<string, SemanticFamily>> = {
  ordersDb: 'stored',
  orderEvents: 'message',
  mailbox: 'message',
  payments: 'call',
  inventory: 'call',
  'Layout.toasts': 'shown',
  'Layout.toasts.shown': 'state',
  CartPage: 'state',
};
const familyOf = (target: string): SemanticFamily | undefined =>
  Object.entries(FAMILIES)
    .filter(([declared]) => target === declared || target.startsWith(`${declared}.`))
    .sort(([a], [b]) => b.length - a.length)[0]?.[1];
const migrated = (source: string) => migrateProofVerbs(source, { familyOf });

// The verb follows the semantic family of the target: the arguments stay as written.
describe('migrateProofVerbs', () => {
  it('says the kind of change in a table by the verb, the table being the place', () => {
    expect(migrated(`Then.Fact('placed').changedIn(ordersDb.tables.orders.created, (rows) => rows);`).content).toBe(
      `Then.Fact('placed').createdIn(ordersDb.tables.orders, (rows) => rows);`,
    );
    expect(migrated(`Then.Fact('cancelled').changedIn(ordersDb.tables.orders.updated, within('2s'), check);`).content).toBe(
      `Then.Fact('cancelled').updatedIn(ordersDb.tables.orders, within('2s'), check);`,
    );
    expect(migrated(`Then.Fact('deleted').changedIn(ordersDb.tables.orders.removed);`).content).toBe(`Then.Fact('deleted').removedFrom(ordersDb.tables.orders);`);
  });

  it('writes the absence of a kind of change by its negation', () => {
    expect(migrated(`Then.Fact('none placed').unchangedIn(ordersDb.tables.orders.created, immediately());`).content).toBe(
      `Then.Fact('none placed').notCreatedIn(ordersDb.tables.orders, immediately());`,
    );
  });

  it('leaves a change in the whole table as it is', () => {
    const source = `Then.Fact('no order is changed').unchangedIn(ordersDb.tables.orders, immediately());`;
    expect(migrated(source)).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('writes a call an external API received as requested, its absence as notRequested', () => {
    expect(migrated(`Then.Fact('refunded').requestedIn(payments.refundPayment, body('orderId'));`).content).toBe(
      `Then.Fact('refunded').requested(payments.refundPayment, body('orderId'));`,
    );
    expect(migrated(`Then.Fact('gift').changedIn(payments.refundPayment, within('5s'), (requests) => check(requests));`).content).toBe(
      `Then.Fact('gift').requested(payments.refundPayment, within('5s'), (requests) => check(requests));`,
    );
    expect(migrated(`Then.Fact('never').unchangedIn(inventory, immediately());`).content).toBe(`Then.Fact('never').notRequested(inventory, immediately());`);
  });

  it('writes a mail or an event as sent, its absence as notSent', () => {
    expect(migrated(`Then.Fact('mailed').requestedIn(mailbox.report, within('15s'), body('to'));`).content).toBe(
      `Then.Fact('mailed').sent(mailbox.report, within('15s'), body('to'));`,
    );
    expect(migrated(`Then.Fact('announced').changedIn(orderEvents.topics.orders, within('10s'), check);`).content).toBe(
      `Then.Fact('announced').sent(orderEvents.topics.orders, within('10s'), check);`,
    );
    expect(migrated(`Then.Fact('no mail').unchangedIn(mailbox, throughout('3s'));`).content).toBe(`Then.Fact('no mail').notSent(mailbox, throughout('3s'));`);
  });

  it('writes what a page journal caught as shown, and reads what a toaster shows now as visible', () => {
    expect(migrated(`Then.Fact('toast').changedIn(Layout.toasts, within('5s'), check);`).content).toBe(`Then.Fact('toast').shown(Layout.toasts, within('5s'), check);`);
    expect(migrated(`Then.Fact('still').holdsIn(Layout.toasts.shown, within('2s'), check);`).content).toBe(
      `Then.Fact('still').holdsIn(Layout.toasts.visible, within('2s'), check);`,
    );
  });

  it('rewrites every check of a fact, each by the family of its target', () => {
    const result = migrated(`Then.Fact('refunded')
  .requestedIn(payments.refundPayment, body('orderId'))
  .changedIn(ordersDb.tables.orders.updated, (updated) => check(updated));`);
    expect(result.content).toBe(`Then.Fact('refunded')
  .requested(payments.refundPayment, body('orderId'))
  .updatedIn(ordersDb.tables.orders, (updated) => check(updated));`);
    expect(result.migrated).toBe(2);
  });

  // A callback of requestedIn returned the expected parameters; one of requested asserts the requests.
  it('leaves to a person a requestedIn whose callback returns the parameters', () => {
    const source = `Then.Fact('asked').requestedIn(payments.refundPayment, ({ orderId }) => ({ orderId }));`;
    const result = migrateProofVerbs(source, { familyOf, file: 'steps.ts' });
    expect(result.content).toBe(source);
    expect(result.manual).toEqual([expect.stringMatching(/^steps\.ts:1 .*callback/)]);
  });

  it('leaves to a person a target whose family it cannot read', () => {
    const source = `Then.Fact('nothing leaves').unchangedIn(outsideWorld, immediately());`;
    const result = migrateProofVerbs(source, { familyOf, file: 'steps.ts' });
    expect(result.content).toBe(source);
    expect(result.manual).toEqual([expect.stringMatching(/^steps\.ts:1 .*outsideWorld/)]);
  });
});
