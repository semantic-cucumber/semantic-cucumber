import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { describeMountPointProblems, mountPointsLoadingError } from '../../../src/configuration/project/mount-point-messages';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');

describe('what is said of a mount point the library cannot use', () => {
  it('says nothing when every mount point can be used', () => {
    expect(describeMountPointProblems([], en)).toEqual([]);
  });

  it('counts the mount points it cannot use, then says what is wrong with each and what to write', () => {
    expect(
      describeMountPointProblems(
        [
          { kind: 'missingAt', backend: 'catalog' },
          { kind: 'neitherPathNorUrl', backend: 'payments', at: 'payments' },
          { kind: 'queryOrFragment', backend: 'carrier', at: '/carrier?x=1' },
          { kind: 'sharedRoot', backend: 'stock', at: '/' },
          { kind: 'nested', outer: 'prices', outerPrefix: '/prices', inner: 'promotions', innerPrefix: '/prices/promotions' },
        ],
        en,
      ),
    ).toEqual([
      '✖ 5 mount points of semantic-cucumber.json cannot be used: the library would not know where to place their stubs.',
      '    mocks.mountPoints.catalog has no "at": write a path under the mock server (/catalog) or the URL of another mock server.',
      '    mocks.mountPoints.payments: "payments" is neither a path (/payments) nor a URL (http://localhost:9092).',
      '    mocks.mountPoints.carrier: "/carrier?x=1" carries a query or a fragment; a mount point is a path or a URL.',
      '    mocks.mountPoints.stock: "/" is the root of the shared mock server, where a backend without a mount point already is; give it a path or leave it out.',
      '    mocks.mountPoints: prices (/prices) and promotions (/prices/promotions) are on one mock server and one path holds the other; give them paths side by side.',
    ]);
  });

  it('says it in French to a French project', () => {
    expect(describeMountPointProblems([{ kind: 'neitherPathNorUrl', backend: 'payments', at: 'payments' }], fr)).toEqual([
      '✖ 1 point de montage de semantic-cucumber.json est inutilisable : la bibliothèque ne saurait pas où poser ses mocks.',
      "    mocks.mountPoints.payments : « payments » n'est ni un chemin (/payments) ni une URL (http://localhost:9092).",
    ]);
  });
});

describe('why loading init.ts stops on a mount point, raised in English as every error of the library', () => {
  it('raises the lines check writes, in English', () => {
    expect(mountPointsLoadingError({ catalog: 'catalog' })?.split('\n')).toEqual([
      '✖ 1 mount point of semantic-cucumber.json cannot be used: the library would not know where to place its stubs.',
      '    mocks.mountPoints.catalog: "catalog" is neither a path (/catalog) nor a URL (http://localhost:9092).',
    ]);
  });

  it('raises nothing when every mount point can be used', () => {
    expect(mountPointsLoadingError({ catalog: '/catalog' })).toBeUndefined();
  });
});
