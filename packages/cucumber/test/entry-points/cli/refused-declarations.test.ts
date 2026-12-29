import { describe, expect, it } from 'vitest';
import type { RunFileConfig } from '../../../src/configuration/project/run-config';
import { refusedDeclarations } from '../../../src/entry-points/cli/refused-declarations';
import { CATALOGS, createTranslator, type MessageKey, type Translate } from '../../../src/i18n';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');
const refusalsOf = (config: RunFileConfig, translate: Translate<MessageKey>) => refusedDeclarations(config, translate, 'shop-orders').map(({ refusal }) => refusal);

describe('what semantic-cucumber.json declares and no run can use', () => {
  it('refuses a path to hand over when nothing says where the application reaches the mock server', () => {
    expect(refusalsOf({ mocks: { mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' } } } }, en)).toEqual([
      '✖ mocks.mountPoints.catalog.overrides: CATALOG_URL needs the mock server as the application reaches it: give mocks.seenByApp (http://partners:8080 from a container, or the address the tests use when the application runs beside them).',
    ]);
  });

  it('says it in French to a French project', () => {
    expect(refusalsOf({ mocks: { mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' } } } }, fr)).toEqual([
      "✖ mocks.mountPoints.catalog.overrides : CATALOG_URL a besoin de l'adresse du serveur de mocks telle que l'application la joint. Renseignez mocks.seenByApp (http://partners:8080 depuis un conteneur, ou l'adresse qu'utilisent les tests quand l'application tourne à côté d'eux).",
    ]);
  });

  it('refuses a mount point it cannot read before computing any variable, instead of crashing on it', () => {
    expect(refusalsOf({ mocks: { seenByApp: 'http://partners:8080', mountPoints: { catalog: { at: 'catalog', overrides: 'CATALOG_URL' } } } }, en)).toEqual([
      [
        '✖ 1 mount point of semantic-cucumber.json cannot be used: the library would not know where to place its stubs.',
        '    mocks.mountPoints.catalog: "catalog" is neither a path (/catalog) nor a URL (http://localhost:9092).',
      ].join('\n'),
    ]);
  });

  it('refuses the name of a project without its id, giving the one that keeps its history', () => {
    const [refusal] = refusalsOf({ project: { name: 'Orders' } } as RunFileConfig, en);

    expect(refusal).toContain('"id": "shop-orders"');
  });

  it.each(['', '..', '../orders', 'my orders', '@shop/orders', '-orders'])('refuses the id %j, which names no folder', (id) => {
    expect(refusalsOf({ project: { id } }, en)).toHaveLength(1);
  });

  it('refuses an empty name, and takes any other', () => {
    expect(refusalsOf({ project: { id: 'orders', name: ' ' } }, en)).toHaveLength(1);
    expect(refusalsOf({ project: { id: 'orders', name: '../Commandes // Été' } }, en)).toEqual([]);
  });

  it('says every one of them at once', () => {
    expect(refusedDeclarations({ application: ' ', secrets: { mask: ['token'], show: ['token'] } }, en, 'shop-orders').map(({ declares }) => declares)).toEqual(['application', 'secrets']);
  });

  it('lets a run through whose mount points can all be used and handed over', () => {
    expect(refusalsOf({ mocks: { seenByApp: 'http://partners:8080', mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' } } } }, en)).toEqual([]);
    expect(refusalsOf({}, en)).toEqual([]);
  });
});
