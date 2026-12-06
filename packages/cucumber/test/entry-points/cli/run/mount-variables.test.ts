import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { mountRefusal, mountVariables } from '../../../../src/entry-points/cli/run/mount-variables';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');

describe('the variables a mount point hands the application', () => {
  it('joins the mock server as the application reaches it and the mount point’s path', () => {
    expect(
      mountVariables({
        seenByApp: 'http://partners:8080/',
        mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' }, inventory: { at: '/inventory' } },
      }),
    ).toEqual({ values: { CATALOG_URL: 'http://partners:8080/catalog' }, problems: [] });
  });

  it('takes a mock server of its own as the application reaches it, or as written when the application reaches it the same', () => {
    expect(
      mountVariables({
        mountPoints: {
          payments: { at: 'http://localhost:9092/payments', seenByApp: 'http://partners-payments:8080', overrides: 'PAYMENTS_URL' },
          carrier: { at: 'http://localhost:9093', overrides: 'CARRIER_URL' },
        },
      }).values,
    ).toEqual({ PAYMENTS_URL: 'http://partners-payments:8080/payments', CARRIER_URL: 'http://localhost:9093' });
  });

  it('refuses a path to hand over when nothing says where the application reaches the mock server', () => {
    expect(mountRefusal({ mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' } } }, en)).toBe(
      'mocks.mountPoints.catalog.overrides: CATALOG_URL needs the mock server as the application reaches it: give mocks.seenByApp (http://partners:8080 from a container, or the address the tests use when the application runs beside them).',
    );
  });

  it('says it in French to a French project', () => {
    expect(mountRefusal({ mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' } } }, fr)).toBe(
      "mocks.mountPoints.catalog.overrides : CATALOG_URL a besoin de l'adresse du serveur de mocks telle que l'application la joint. Renseignez mocks.seenByApp (http://partners:8080 depuis un conteneur, ou l'adresse qu'utilisent les tests quand l'application tourne à côté d'eux).",
    );
  });

  it('refuses a mount point it cannot read before computing any variable, instead of crashing on it', () => {
    expect(mountRefusal({ seenByApp: 'http://partners:8080', mountPoints: { catalog: { at: 'catalog', overrides: 'CATALOG_URL' } } }, en)).toBe(
      [
        '✖ 1 mount point of semantic-cucumber.json cannot be used: the library would not know where to place its stubs.',
        '    mocks.mountPoints.catalog: "catalog" is neither a path (/catalog) nor a URL (http://localhost:9092).',
      ].join('\n'),
    );
  });

  it('lets a run through whose mount points can all be used and handed over', () => {
    expect(mountRefusal({ seenByApp: 'http://partners:8080', mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' } } }, en)).toBeUndefined();
    expect(mountRefusal(undefined, en)).toBeUndefined();
  });
});
