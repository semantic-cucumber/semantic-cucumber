import { describe, expect, it } from 'vitest';
import { unknownDomainTagKeys } from '../../../../../src/model/judgements/project/coverage/domain-tag-keys';

describe('the keys of domainTags that name no domain', () => {
  it('names a mistyped key, the tags it claims, and the domain it most likely meant', () => {
    expect(unknownDomainTagKeys({ order: ['Commandes', 'Paiements'], catalog: ['Produits'] }, ['catalog', 'orders'])).toEqual([
      { key: 'order', tags: ['Commandes', 'Paiements'], closest: 'orders' },
    ]);
  });

  it('proposes no domain when none is close to the key', () => {
    expect(unknownDomainTagKeys({ billing: ['Factures'] }, ['catalog', 'orders'])).toEqual([{ key: 'billing', tags: ['Factures'] }]);
  });

  it('finds nothing when every key is a domain, the one named after a flat suite\'s project included', () => {
    expect(unknownDomainTagKeys({ orders: ['Commandes'], shop: ['Boutique'] }, ['orders', 'shop'])).toEqual([]);
  });
});
