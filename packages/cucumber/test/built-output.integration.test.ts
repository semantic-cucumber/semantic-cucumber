import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { PUBLISHED_SCHEMA } from '../src/configuration/project/schema/published-schema';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(packageRoot, 'dist');
const require = createRequire(import.meta.url);

interface Library {
  readonly Actors: Readonly<Record<string, object>>;
}

/** The lines tsc refuses in a source that is never written to disk. */
function diagnosticLines(file: string, source: string, module: ts.ModuleKind, moduleResolution: ts.ModuleResolutionKind): number[] {
  const options: ts.CompilerOptions = { module, moduleResolution, target: ts.ScriptTarget.ES2022, strict: true, noEmit: true, skipLibCheck: true };
  const host = ts.createCompilerHost(options);
  const onDisk = { fileExists: host.fileExists.bind(host), getSourceFile: host.getSourceFile.bind(host) };
  host.fileExists = (name) => name === file || onDisk.fileExists(name);
  host.getSourceFile = (name, version) => (name === file ? ts.createSourceFile(name, source, version, true) : onDisk.getSourceFile(name, version));
  const program = ts.createProgram([file], options, host);
  return ts.getPreEmitDiagnostics(program, program.getSourceFile(file)).map((diagnostic) => diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start!).line + 1);
}

/**
 * Parity is checked on the compiled output, not only on the sources: `export * from '@cucumber/cucumber'` goes through
 * a bundler, and Node infers the named exports of a CommonJS module at run time. Nothing guarantees the list survives
 * compilation, or matches between ESM and CJS — this class of fault already cost a double Cucumber instance.
 */
describe('compiled output', () => {
  beforeAll(() => {
    if (!fs.existsSync(dist)) {
      throw new Error("dist/ absent : lancer `npm run build` avant les tests (ou `npm test`).");
    }
  });

  it('exposes the whole Cucumber surface in CommonJS', () => {
    const cjs = require(path.join(dist, 'index.cjs')) as Record<string, unknown>;
    const cucumber = require('@cucumber/cucumber') as Record<string, unknown>;

    expect(Object.keys(cucumber).filter((name) => !(name in cjs))).toEqual([]);
  });

  // In a Node process of its own: Vitest's loader lends a `require` that an ES module run by Node does not have.
  it('loads the formatter Cucumber imports by its subpath, in ESM as in CommonJS', () => {
    const esm = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(path.join(dist, 'report', 'execution-report.js')).href)})`], { encoding: 'utf8' });
    const cjs = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(dist, 'report', 'execution-report.cjs'))})`], { encoding: 'utf8' });

    expect(esm.stderr).toBe('');
    expect(cjs.stderr).toBe('');
  });

  it('exposes the whole Cucumber surface in ESM', async () => {
    const esm = (await import(path.join(dist, 'index.js'))) as Record<string, unknown>;
    const cucumber = await import('@cucumber/cucumber');

    expect(Object.keys(cucumber).filter((name) => !(name in esm))).toEqual([]);
  });

  it('replaces Given, When and Then in both formats', async () => {
    const cjs = require(path.join(dist, 'index.cjs')) as Record<string, unknown>;
    const esm = (await import(path.join(dist, 'index.js'))) as Record<string, unknown>;
    const cucumber = require('@cucumber/cucumber') as Record<string, unknown>;

    for (const format of [cjs, esm]) {
      for (const name of ['Given', 'When', 'Then']) {
        expect(format[name]).not.toBe(cucumber[name]);
      }
    }
  });

  it('ships the schema an editor completes semantic-cucumber.json with', () => {
    const shipped: unknown = JSON.parse(fs.readFileSync(require.resolve('@semantic-cucumber/cucumber/schema.json'), 'utf8'));

    expect(shipped).toEqual(PUBLISHED_SCHEMA);
  });

  it('produces a type declaration for each format', () => {
    // Without the .d.cts, a CommonJS project resolves the ESM declaration and TypeScript refuses the import, though it
    // runs.
    expect(fs.existsSync(path.join(dist, 'index.d.ts'))).toBe(true);
    expect(fs.existsSync(path.join(dist, 'index.d.cts'))).toBe(true);
  });

  it('does not bundle Cucumber again', () => {
    const bundle = fs.readFileSync(path.join(dist, 'index.cjs'), 'utf8');

    // Required, not inlined: two instances would break everything.
    expect(bundle).toContain('@cucumber/cucumber');
    // An order of magnitude, not a measure: inlined Cucumber would weigh ~2 MB (its `lib/`). The threshold follows the
    // package's legitimate growth: the `detach` template, the offline replay reader, the CI collection, the
    // report sources and domains — 613 KB on 2026-10-15; the IDE's live channel and the
    // application's HTTP map — 790 KB on 2026-10-18; the CI of GitHub — 854 KB on 2026-10-26; served files, the
    // replay's blob images, the screen's access — 932 KB on 2026-11-08; the editor's assistants and the verbs of the
    // screen — 1000 KB on 2026-11-11; the front's acts, the mount paths and the refusal pages — 1112 KB on 2026-11-20; the answer
    // of the act, what a run played of the suite and the coverage of a part — 1224 KB on 2026-11-28; the scope of a
    // page, what a screen tells beside its actions and the two counts of a page — 1307 KB on 2026-12-02; the masked
    // secrets, the shared results and the identity of a project — 1401 KB on 2026-12-21; the report and the refusals of
    // the 1.0 with the tooltips of its API — 1475 KiB on 2026-12-28.
    expect(bundle.length).toBeLessThan(1_600_000);
    expect(bundle).not.toContain('SupportCodeLibraryBuilder');
  });

  // Two copies of the actors would give a front classes its own library does not know.
  it('gives a front actors of the very library its steps import, in both formats', async () => {
    const cjs = [require('@semantic-cucumber/cucumber'), require('@semantic-cucumber/cucumber/front')] as Library[];
    const esm = (await Promise.all([import(path.join(dist, 'index.js')), import(path.join(dist, 'front.js'))])) as Library[];

    for (const [library, front] of [cjs, esm]) {
      expect(Object.getPrototypeOf(front!.Actors['Human'])).toBe(Object.getPrototypeOf(library!.Actors['Human']));
      expect(front!.Actors['create']).toBe(library!.Actors['create']);
    }
  });

  // The build may move them to a chunk the entry only re-exports: what matters is that `declare module` still reaches them.
  it.each([
    ['bundler', ts.ModuleKind.ESNext, ts.ModuleResolutionKind.Bundler, 'probe.ts'],
    ['NodeNext, ESM', ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext, 'probe.mts'],
    ['NodeNext, CommonJS', ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext, 'probe.cts'],
  ])('lets a suite augment its interfaces through the published declarations (%s)', (_resolution, module, moduleResolution, file) => {
    const augmented = ['SemanticActors', 'SemanticTypes', 'SemanticTypeNames', 'SemanticMessageFactories', 'SemanticTypesLoaded'];
    const probe = [
      `import type { ${augmented.join(', ')} } from '@semantic-cucumber/cucumber';`,
      "declare module '@semantic-cucumber/cucumber' {",
      ...augmented.map((name) => `  interface ${name} { probe: true }`),
      '}',
      ...augmented.map((name, index) => `export const reached${index}: keyof ${name} = 'probe';`),
      "export const control: keyof SemanticActors = 'nobody';",
    ].join('\n');

    expect(diagnosticLines(path.join(packageRoot, 'test', file), probe, module, moduleResolution)).toEqual([probe.split('\n').length]);
  });

  it.each([
    ['node10', { module: ts.ModuleKind.CommonJS, moduleResolution: ts.ModuleResolutionKind.Node10, ignoreDeprecations: '6.0' }],
    ['node16', { module: ts.ModuleKind.Node16, moduleResolution: ts.ModuleResolutionKind.Node16 }],
    ['bundler', { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler }],
  ])('resolves the types of the front entry with moduleResolution %s', (_name, options) => {
    const from = path.join(packageRoot, 'test', 'consumer.ts');
    const { resolvedModule } = ts.resolveModuleName('@semantic-cucumber/cucumber/front', from, options, ts.sys);

    expect(path.basename(resolvedModule?.resolvedFileName ?? '')).toMatch(/^front\.d\.c?ts$/);
  });
});
