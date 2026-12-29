import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLISHED, releasedManifest, strayFiles, subpathImports, unpublishedImports, versionOfTag, typedSubpaths, unreachableImports } from './released-manifest';
import { PACKAGE_HOMEPAGE, PACKAGE_REPOSITORY } from './official-links';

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
      "import { Adapters } from '@semantic-cucumber/system';",
      "type Record = import('@semantic-cucumber/replay').Recording;",
      "import { SpanKind } from '@opentelemetry/api';",
      "import '@semantic-cucumber/ide-views';",
    ].join('\n');

    expect(unpublishedImports(declarations)).toEqual(['@semantic-cucumber/sequence-format', '@semantic-cucumber/ide-views']);
  });

  it('lets a declaration file import the entry below a root that its package types for node10', () => {
    const manifest = { name: '@semantic-cucumber/system', version: '0.0.0', typesVersions: { '*': { adapters: ['./dist/adapters.d.ts'] } } };
    const declarations = "import { Adapters } from '@semantic-cucumber/system/adapters';\nimport { forgetDrivers } from '@semantic-cucumber/system/internal';";

    expect(unreachableImports(declarations, typedSubpaths(manifest))).toEqual(['@semantic-cucumber/system/internal']);
  });

  it('tells the entries below a package root a declaration file imports, which a node10 project cannot resolve', () => {
    const declarations = [
      "import { forgetDrivers } from '@semantic-cucumber/system/internal';",
      "type Node = import('@semantic-cucumber/replay/internal').SharedNode;",
      "export { restoreKeyframe } from '@semantic-cucumber/replay/snapshot-restore';",
      "import '@semantic-cucumber/otel/register';",
      'export * from "@semantic-cucumber/cucumber/run-summary";',
      'import type {\n  ExecutionReport,\n} from "@semantic-cucumber/cucumber/execution-report";',
      "declare module '@semantic-cucumber/cucumber/lsp-protocol' {}",
      '/// <reference types="@semantic-cucumber/playwright/fixtures" />',
      "import fixtures = require('@semantic-cucumber/playwright/fixtures');",
      "import { recordedRequest } from '@semantic-cucumber/system/internal';",
      "import { Adapters } from '@semantic-cucumber/system';",
      "import { Page } from 'playwright/test';",
    ].join('\n');

    expect(subpathImports(declarations)).toEqual([
      '@semantic-cucumber/system/internal',
      '@semantic-cucumber/replay/internal',
      '@semantic-cucumber/replay/snapshot-restore',
      '@semantic-cucumber/otel/register',
      '@semantic-cucumber/cucumber/run-summary',
      '@semantic-cucumber/cucumber/execution-report',
      '@semantic-cucumber/cucumber/lsp-protocol',
      '@semantic-cucumber/playwright/fixtures',
    ]);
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
