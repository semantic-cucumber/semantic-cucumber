import { describe, expect, it } from 'vitest';
import { accountMenuEntries } from '../../common/src/account-menu';

describe('the account menu', () => {
  it('leads a customer to their orders and their account', () => {
    expect(accountMenuEntries({ email: 'alice@demo-shop.test', kind: 'customer' }).map((entry) => entry.label)).toEqual(['My orders', 'My account']);
  });

  it('leads a merchandiser to catalog management too', () => {
    expect(accountMenuEntries({ email: 'merch@demo-shop.test', kind: 'merchandiser' })).toContainEqual({ label: 'Catalog management', href: '/admin' });
  });
});
