import { describe, expect, it } from 'vitest';
import { immediately, Systems, table, within } from '@semantic-cucumber/system';
import type { SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { withKeywordOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from '../steps/play-step';
import { builtByLibrary } from '../../built-by-library';

type Operations = Record<SemanticOperation, (...args: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const orders = Systems.SqlDatabase.create({ name: 'db:shop', tables: { orders: table('orders', { key: 'id' }) } }).tables.orders;
const ledger = builtByLibrary({ name: 'ledger', form: 'journal' as const, mark: () => 0, since: () => [] });
const mailbox = builtByLibrary({ name: 'mail:outbox', semanticFamily: 'message' as const, form: 'journal' as const, mark: () => 0, since: () => [] });

function then(): Operations {
  const harness = stepHarness();
  return withKeywordOperations('Then', harness.define, { phrases: harness.phrases }) as unknown as Operations;
}

describe('a verb on stored data with no callback', () => {
  it.each(['createdIn', 'updatedIn', 'removedFrom'])('is refused at load by .%s, with the line to write', (verb) => {
    expect(() => then().Fact('an order moved')[verb](orders)).toThrow(
      `Then.Fact('an order moved').${verb}(db:shop.orders) says that something moved, not what it holds. ` +
        `Write .${verb}(db:shop.orders, (observed) => observed.should.…).`,
    );
  });

  it('is refused by .changedIn on a system measured by the project', () => {
    expect(() => then().Fact('the ledger moved').changedIn(ledger)).toThrow('Write .changedIn(ledger, (observed) => observed.should.…).');
  });

  it('is refused under within too, the line to write keeping the window', () => {
    expect(() => then().Fact('an order is recorded').createdIn(orders, within('5s'))).toThrow(
      'Write .createdIn(db:shop.orders, within(…), (observed) => observed.should.…).',
    );
  });

  it('leaves an absence written without a filter, which reads everything', () => {
    expect(() => then().Fact('no order is recorded').not.createdIn(orders, immediately())).not.toThrow();
  });

  it('leaves .sent without a callback, which says what was emitted', () => {
    expect(() => then().Fact('a mail is sent').sent(mailbox)).not.toThrow();
  });
});
