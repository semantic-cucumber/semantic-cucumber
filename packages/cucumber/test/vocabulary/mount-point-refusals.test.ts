import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../src/i18n';
import { declaredRoutesRefusal, describeUnknownMountBackends, unknownMountBackends } from '../../src/vocabulary/mount-point-refusals';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');

describe('a mount point that names no declared backend', () => {
  it('is found with the backends there are, as a typo would be', () => {
    expect(unknownMountBackends({ catlog: '/catalog', payments: '/payments' }, ['payments', 'catalog', 'inventory', 'catalog'])).toEqual({
      unknown: ['catlog'],
      declared: ['catalog', 'inventory', 'payments'],
    });
  });

  it('lets through mount points that all name a declared backend', () => {
    expect(unknownMountBackends({ catalog: '/catalog' }, ['catalog']).unknown).toEqual([]);
  });

  it('is refused with each mount point, then the backends to choose from', () => {
    expect(describeUnknownMountBackends({ unknown: ['catlog'], declared: ['catalog', 'payments'] }, en)).toEqual([
      '✖ 1 mount point of semantic-cucumber.json names no backend of a declared external API.',
      '    mocks.mountPoints.catlog',
      '  → Write the backend of a declared external API (catalog, payments), or remove the mount point.',
    ]);
  });

  it('says so when no external API is declared at all', () => {
    expect(describeUnknownMountBackends({ unknown: ['catalog'], declared: [] }, en).at(-1)).toBe(
      '  → No external API is declared: declare the one this backend stands for, or remove the mount point.',
    );
  });

  it('says it in French to a French project', () => {
    expect(describeUnknownMountBackends({ unknown: ['catlog', 'paiments'], declared: ['catalog'] }, fr)).toEqual([
      "✖ 2 points de montage de semantic-cucumber.json ne désignent le backend d'aucune API externe déclarée.",
      '    mocks.mountPoints.catlog',
      '    mocks.mountPoints.paiments',
      "  → Écrivez le backend d'une API externe déclarée (catalog), ou retirez le point de montage.",
    ]);
  });

  it('says nothing when every mount point names a declared backend', () => {
    expect(describeUnknownMountBackends({ unknown: [], declared: ['catalog'] }, en)).toEqual([]);
  });
});

describe('why the run stops before its first scenario, raised in English as every error of the library', () => {
  const route = (backend: string) => ({ system: `${backend}:tokens`, backend, operation: 'getToken', method: 'POST', path: '/oauth/token', distinguishedByBody: false, address: '' });

  it('names a mount point for no backend first: the shared route it hides would be said wrong', () => {
    expect(declaredRoutesRefusal({ catlog: '/catalog' }, [route('catalog'), route('payments')], ['catalog', 'payments'])?.split('\n')[0]).toBe(
      '✖ 1 mount point of semantic-cucumber.json names no backend of a declared external API.',
    );
  });

  it('then the routes two backends share at one address', () => {
    expect(declaredRoutesRefusal({}, [route('catalog'), route('payments')], ['catalog', 'payments'])?.split('\n')[1]).toBe('    POST /oauth/token   catalog:tokens.getToken · payments:tokens.getToken');
  });

  it('lets a run through whose mount points and routes leave every call to one backend', () => {
    expect(declaredRoutesRefusal({ catalog: '/catalog' }, [route('catalog'), { ...route('payments'), address: '/payments' }], ['catalog', 'payments'])).toBeUndefined();
  });

  it('lets through the prefix of an external API declared with no operation yet', () => {
    expect(declaredRoutesRefusal({ catalog: '/api/catalog' }, [], ['catalog'])).toBeUndefined();
  });
});
