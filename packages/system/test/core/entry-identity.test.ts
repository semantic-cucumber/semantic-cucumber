import { describe, expect, it } from 'vitest';
import { declaredState } from '../../src/core/declared-state';
import { entryIdentityOf } from '../../src/core/entry-identity';
import { StateObservable } from '../../src/core/state';

interface Loan {
  id: number;
  status: string;
}

class LoanRows extends StateObservable<Loan> {
  readonly name = 'sqlite:loans';
  readonly rowsNow: Loan[] = [];

  constructor(private readonly keyed: boolean) {
    super();
  }

  protected rows(): Promise<readonly Loan[]> {
    return Promise.resolve([...this.rowsNow]);
  }

  protected override identity(row: Loan): string {
    return this.keyed ? String(row.id) : super.identity(row);
  }
}

function loans(keyed: boolean) {
  return declaredState('db:loans', () => new LoanRows(keyed), ['created', 'updated', 'removed']) as unknown as Record<'created' | 'updated' | 'removed', object>;
}

const identityIn = (facet: object, entry: unknown): string | undefined => entryIdentityOf(facet)?.(entry);

describe('the identity of an entry of a declared table', () => {
  it('is its key, so a row read and then modified before the end of the act stays the row that was read', () => {
    const { created } = loans(true);

    expect(identityIn(created, { id: 1, status: 'OPEN' })).toBe(identityIn(created, { id: 1, status: 'CLOSED' }));
    expect(identityIn(created, { id: 1, status: 'OPEN' })).not.toBe(identityIn(created, { id: 2, status: 'OPEN' }));
  });

  it('is the key of the row after the change, for an update', () => {
    const { created, updated } = loans(true);

    expect(identityIn(updated, { before: { id: 1, status: 'OPEN' }, after: { id: 1, status: 'CLOSED' } })).toBe(identityIn(created, { id: 1, status: 'CLOSED' }));
  });

  it('is the key of the row, for a removal', () => {
    const { created, removed } = loans(true);

    expect(identityIn(removed, { id: 1, status: 'OPEN' })).toBe(identityIn(created, { id: 1, status: 'OPEN' }));
  });

  it('is the whole row without a key, as the comparison of the table reads it', () => {
    const { created } = loans(false);

    expect(identityIn(created, { id: 1, status: 'OPEN' })).not.toBe(identityIn(created, { id: 1, status: 'CLOSED' }));
  });

  it('is unknown of an observable that does not say it', () => {
    const journal = { name: 'mail:outbox', form: 'journal' as const, mark: async () => 0, since: async () => [] };

    expect(entryIdentityOf(journal)).toBeUndefined();
  });
});
