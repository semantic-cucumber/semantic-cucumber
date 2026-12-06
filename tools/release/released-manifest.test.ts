import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLISHED, releasedManifest, strayFiles, unpublishedImports, versionOfTag } from './released-manifest';
import { PACKAGE_HOMEPAGE, PACKAGE_REPOSITORY } from './guide/official-links';

const root = path.resolve(import.meta.dirname, '../..');
const manifestOf = (name: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(root, 'packages', name, 'package.json'), 'utf8'));

describe('a manifest as it is published', () => {
  it("takes the release's version, and needs the lib's other packages at that very version", () => {
    const released = releasedManifest(
      { name: '@semantic-cucumber/cucumber', version: '0.0.0', dependencies: { '@cucumber/gherkin': '^30' }, peerDependencies: { '@cucumber/cucumber': '>=10', '@semantic-cucumber/system': '*' } },
      '0.1.0-alpha.1',
    );

    expect(released.version).toBe('0.1.0-alpha.1');
    expect(released.peerDependencies).toEqual({ '@cucumber/cucumber': '>=10', '@semantic-cucumber/system': '0.1.0-alpha.1' });
    expect(released.dependencies).toEqual({ '@cucumber/gherkin': '^30' });
  });

  it('reads the version from a release tag, and refuses another tag', () => {
    expect(versionOfTag('v0.1.0-alpha.1')).toBe('0.1.0-alpha.1');
    expect(versionOfTag('v1.2.3')).toBe('1.2.3');
    expect(() => versionOfTag('alpha')).toThrow('alpha is not a release tag');
  });

  it('tells the packages of the lib a declaration file imports that nobody can install', () => {
    const declarations = [
      "import { IoCategory } from '@semantic-cucumber/sequence-format';",
      "export { SEQUENCE_FORMAT_VERSION } from '@semantic-cucumber/sequence-format';",
      "import { Engines } from '@semantic-cucumber/system';",
      "type Record = import('@semantic-cucumber/replay').Recording;",
      "import { SpanKind } from '@opentelemetry/api';",
    ].join('\n');

    expect(unpublishedImports(declarations)).toEqual(['@semantic-cucumber/sequence-format']);
  });

  it('tells the files that leaked into an archive', () => {
    expect(strayFiles(['package.json', 'dist/index.js', 'bin/cli.js', 'LICENSE', 'src/index.ts', 'dist/index.js.map', 'tsconfig.json'])).toEqual(['src/index.ts', 'dist/index.js.map', 'tsconfig.json']);
  });
});

describe('the manifests of the workspace', () => {
  it('say where each published package comes from, that npm publishes it in public, and which Node it needs', () => {
    for (const name of PUBLISHED) {
      const manifest = manifestOf(name);
      expect(manifest.private, name).toBeUndefined();
      expect(manifest.repository, name).toEqual({ type: 'git', url: PACKAGE_REPOSITORY, directory: `packages/${name}` });
      expect(manifest.homepage, name).toBe(PACKAGE_HOMEPAGE);
      expect(manifest.publishConfig, name).toEqual({ access: 'public' });
      expect(manifest.engines, name).toEqual({ node: '>=22' });
      expect(manifest.license, name).toBe('MIT');
    }
  });

  it('keep every other package out of a publication', () => {
    for (const name of ['sequence-format']) expect(manifestOf(name).private, name).toBe(true);
  });
});
