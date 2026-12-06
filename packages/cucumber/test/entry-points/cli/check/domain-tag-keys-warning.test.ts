import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { domainTagKeysWarning } from '../../../../src/entry-points/cli/check/domain-tag-keys-warning';

const features = ['features/orders/place.feature', 'features/catalog/browse.feature'];

describe('the warning of check on the keys of domainTags', () => {
  it('names the key that is no folder of features/, the tags it leaves without a domain, and the folder it most likely meant', () => {
    const warning = domainTagKeysWarning(features, 'shop', { order: ['Commandes', 'Paiements'], catalog: ['Produits'] }, createTranslator(CATALOGS.en, 'en'));

    expect(warning?.text).toContain('"order"');
    expect(warning?.text).toContain('Commandes, Paiements');
    expect(warning?.text).toContain('"orders"');
    expect(warning?.summary).toBe('1 key of domainTags naming no domain');
  });

  it('says it in French too', () => {
    expect(domainTagKeysWarning(features, 'shop', { order: ['Commandes'] }, createTranslator(CATALOGS.fr, 'fr'))?.summary).toBe('1 clé de domainTags qui ne désigne aucun domaine');
  });

  it('says nothing when every key is a domain', () => {
    expect(domainTagKeysWarning(features, 'shop', { orders: ['Commandes'] }, createTranslator(CATALOGS.en, 'en'))).toBeUndefined();
  });
});
