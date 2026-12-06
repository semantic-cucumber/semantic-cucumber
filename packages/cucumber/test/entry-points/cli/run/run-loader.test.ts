import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { REPOSITORY_ROOT } from '../../../package-paths';
import { cucumberConfigurationFile, suiteConfigurationFile, cucumberProfilesOf, profilesWithoutConfiguration, nodeStripsTypes, resolveFromProject, stepLoadingOf, inModulePackage, resolveImportFromProject, typeScriptLoaderActive, typeScriptPreparation, withOnlyRunExecutionReport } from '../../../../src/entry-points/cli/run/run-loader';

describe('typeScriptPreparation', () => {
  it('registers tsx for TypeScript steps loaded as ES modules, when the project has it', () => {
    expect(typeScriptPreparation({ importPaths: ['steps/**/*.ts'], loaderActive: false, tsxAvailable: true, nodeStripsTypes: false })).toBe('register-tsx');
  });

  it('reports the missing loader rather than failing at the first import', () => {
    expect(typeScriptPreparation({ importPaths: ['steps/**/*.ts'], loaderActive: false, tsxAvailable: false, nodeStripsTypes: false })).toBe('missing-loader');
  });

  it('does nothing when a loader is already active', () => {
    expect(typeScriptPreparation({ importPaths: ['steps/**/*.ts'], loaderActive: true, tsxAvailable: true, nodeStripsTypes: false })).toBe('nothing');
  });

  it('lets Node load the TypeScript itself when it can and tsx is missing', () => {
    expect(typeScriptPreparation({ importPaths: ['steps/**/*.ts'], loaderActive: false, tsxAvailable: false, nodeStripsTypes: true })).toBe('nothing');
  });

  it('prefers tsx to Node’s TypeScript, which does not resolve an import written without its extension', () => {
    expect(typeScriptPreparation({ importPaths: ['steps/**/*.ts'], loaderActive: false, tsxAvailable: true, nodeStripsTypes: true })).toBe('register-tsx');
  });

  it('does nothing for steps in JavaScript, or loaded by require', () => {
    expect(typeScriptPreparation({ importPaths: ['steps/**/*.mjs'], loaderActive: false, tsxAvailable: false, nodeStripsTypes: false })).toBe('nothing');
    expect(typeScriptPreparation({ importPaths: [], loaderActive: false, tsxAvailable: false, nodeStripsTypes: false })).toBe('nothing');
  });
});

describe('nodeStripsTypes', () => {
  it('recognizes a Node that strips or transforms types, and not a Node that cannot read them', () => {
    expect(nodeStripsTypes({ typescript: 'strip' })).toBe(true);
    expect(nodeStripsTypes({ typescript: 'transform' })).toBe(true);
    expect(nodeStripsTypes({ typescript: false })).toBe(false);
    expect(nodeStripsTypes({})).toBe(false);
  });
});

describe('typeScriptLoaderActive', () => {
  it('recognizes tsx and ts-node passed through NODE_OPTIONS or the command line', () => {
    expect(typeScriptLoaderActive('--import tsx', [])).toBe(true);
    expect(typeScriptLoaderActive(undefined, ['--loader', 'ts-node/esm'])).toBe(true);
    expect(typeScriptLoaderActive('--require ts-node/register', [])).toBe(true);
  });

  it('ignores unrelated options', () => {
    expect(typeScriptLoaderActive('--max-old-space-size=4096', ['--enable-source-maps'])).toBe(false);
  });
});

describe('cucumberConfigurationFile', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) fs.rmSync(directory, { recursive: true, force: true });
  });

  it('finds the project’s Cucumber configuration, and nothing when it has none', () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-loader-'));
    expect(cucumberConfigurationFile(directory)).toBeUndefined();
    fs.writeFileSync(path.join(directory, 'cucumber.mjs'), 'export default {};');
    expect(cucumberConfigurationFile(directory)).toBe(path.join(directory, 'cucumber.mjs'));
  });

  it('does not take the configuration of another suite, at the repository root, for the suite’s own', () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-loader-'));
    fs.writeFileSync(path.join(directory, 'cucumber.mjs'), 'export default { paths: ["tests/integration/**"] };');
    const suite = path.join(directory, 'test', 'integration');
    fs.mkdirSync(suite, { recursive: true });
    expect(cucumberConfigurationFile(suite)).toBeUndefined();
  });
});

describe('suiteConfigurationFile', () => {
  let repository: string | undefined;
  afterEach(() => {
    if (repository !== undefined) fs.rmSync(repository, { recursive: true, force: true });
  });

  function project(): { readonly root: string; readonly base: string } {
    repository = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-configuration-'));
    const root = path.join(repository, 'services', 'orders');
    const base = path.join(root, 'test', 'integration');
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    return { root, base };
  }

  it('reads the configuration at the project root, where cucumber-js reads it, when the tests root has none', () => {
    const { root, base } = project();
    fs.writeFileSync(path.join(root, 'cucumber.mjs'), 'export default {};');
    expect(suiteConfigurationFile(base)).toBe(path.join(root, 'cucumber.mjs'));
  });

  it('prefers the configuration of the tests root to the project one', () => {
    const { root, base } = project();
    fs.writeFileSync(path.join(root, 'cucumber.mjs'), 'export default {};');
    fs.writeFileSync(path.join(base, 'cucumber.js'), 'module.exports = {};');
    expect(suiteConfigurationFile(base)).toBe(path.join(base, 'cucumber.js'));
  });

  it('does not climb past the project: the repository root describes another suite', () => {
    const { base } = project();
    fs.writeFileSync(path.join(repository!, 'package.json'), '{}');
    fs.writeFileSync(path.join(repository!, 'cucumber.mjs'), 'export default {};');
    expect(suiteConfigurationFile(base)).toBeUndefined();
  });

  it('reads only the tests root when no package.json says where the project starts', () => {
    repository = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-configuration-'));
    const base = path.join(repository, 'test', 'integration');
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(repository, 'cucumber.mjs'), 'export default {};');
    expect(suiteConfigurationFile(base)).toBeUndefined();
  });
});

describe('resolveFromProject', () => {
  it('resolves a module installed in the project, and nothing otherwise', () => {
    const root = REPOSITORY_ROOT;
    expect(resolveFromProject(root, 'tsx/esm/api')).toMatch(/tsx/);
    expect(resolveFromProject(root, 'no-such-module-anywhere')).toBeUndefined();
  });
});

describe('resolveImportFromProject', () => {
  const projects: string[] = [];
  afterEach(() => projects.splice(0).forEach((project) => fs.rmSync(project, { recursive: true, force: true })));

  function projectWith(exports: unknown): string {
    const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'resolve-import-')));
    projects.push(project);
    const packageDir = path.join(project, 'node_modules', 'dual');
    fs.mkdirSync(path.join(packageDir, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'dual', exports }));
    for (const file of ['api.mjs', 'api.cjs', 'index.mjs']) fs.writeFileSync(path.join(packageDir, 'dist', file), '');
    fs.writeFileSync(path.join(project, 'package.json'), '{}');
    return project;
  }

  it('picks the ES module variant a dual package exports, where require would pick the CommonJS one', () => {
    const project = projectWith({
      './api': { import: { types: './dist/api.d.mts', default: './dist/api.mjs' }, require: { default: './dist/api.cjs' } },
    });

    expect(resolveFromProject(project, 'dual/api')).toMatch(/api\.cjs$/);
    expect(resolveImportFromProject(project, 'dual/api')).toBe(path.join(project, 'node_modules/dual/dist/api.mjs'));
  });

  it('finds the package even when its exports map hides package.json', () => {
    const project = projectWith({ '.': { import: './dist/index.mjs' } });

    expect(resolveImportFromProject(project, 'dual')).toBe(path.join(project, 'node_modules/dual/dist/index.mjs'));
  });

  it('resolves nothing for a module the project lacks', () => {
    const project = projectWith({});

    expect(resolveImportFromProject(project, 'no-such-module-anywhere/api')).toBeUndefined();
  });

  it('resolves the ES module API of the tsx the repository installs', () => {
    const root = REPOSITORY_ROOT;

    expect(resolveImportFromProject(root, 'tsx/esm/api')?.split(path.sep).join('/')).toMatch(/tsx\/dist\/esm\/api\/index\.mjs$/);
  });
});

describe('withOnlyRunExecutionReport', () => {
  it('drops the execution report the suite configuration already declared, leaving the others alone', () => {
    const files = {
      'reports/.execution-report.stream': '@semantic-cucumber/cucumber/execution-report',
      '/project/reports/.execution-report.stream': '@semantic-cucumber/cucumber/execution-report',
      'reports/cucumber.json': 'json',
    };
    expect(withOnlyRunExecutionReport(files, '/project/reports/.execution-report.stream')).toEqual({
      '/project/reports/.execution-report.stream': '@semantic-cucumber/cucumber/execution-report',
      'reports/cucumber.json': 'json',
    });
  });
});

describe('cucumberProfilesOf', () => {
  it('reads the Cucumber profiles --profile names, separated by commas', () => {
    expect(cucumberProfilesOf('ci, smoke')).toEqual(['ci', 'smoke']);
  });

  it('leaves Cucumber its default profile when none is named', () => {
    expect(cucumberProfilesOf(undefined)).toBeUndefined();
  });
});

describe('profilesWithoutConfiguration', () => {
  it('tells profiles named while no Cucumber configuration is read, which would be dropped without a word', () => {
    expect(profilesWithoutConfiguration(['ci'], undefined)).toBe(true);
  });

  it('lets profiles through when the suite has its configuration, and no profile at all', () => {
    expect(profilesWithoutConfiguration(['ci'], '/suite/cucumber.mjs')).toBe(false);
    expect(profilesWithoutConfiguration(undefined, undefined)).toBe(false);
  });
});

describe('how steps load without a Cucumber configuration of the project', () => {
  it('goes through the require hook of ts-node for the steps of a CommonJS package that has it', () => {
    expect(stepLoadingOf({ tsNodeResolvable: true, stepsInModulePackage: false })).toBe('require');
  });

  it('imports the steps of an ES module package as modules, though ts-node resolves', () => {
    expect(stepLoadingOf({ tsNodeResolvable: true, stepsInModulePackage: true })).toBe('import');
  });

  it('imports the steps as modules when ts-node does not resolve, whatever their package', () => {
    expect(stepLoadingOf({ tsNodeResolvable: false, stepsInModulePackage: false })).toBe('import');
    expect(stepLoadingOf({ tsNodeResolvable: false, stepsInModulePackage: true })).toBe('import');
  });
});

describe('inModulePackage', () => {
  const made: string[] = [];
  afterEach(() => made.splice(0).forEach((directory) => fs.rmSync(directory, { recursive: true, force: true })));

  function project(manifest: Record<string, unknown> | undefined): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-package-type-'));
    made.push(root);
    if (manifest !== undefined) fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(manifest));
    fs.mkdirSync(path.join(root, 'test/integration'), { recursive: true });
    return root;
  }

  it('is read from the nearest package.json up from the folder', () => {
    expect(inModulePackage(path.join(project({ type: 'module' }), 'test/integration'))).toBe(true);
    expect(inModulePackage(path.join(project({ type: 'commonjs' }), 'test/integration'))).toBe(false);
    expect(inModulePackage(path.join(project({ name: 'shop' }), 'test/integration'))).toBe(false);
  });

  it('is false for a package.json that cannot be read', () => {
    const root = project(undefined);
    fs.writeFileSync(path.join(root, 'package.json'), '{ "type": "module",');

    expect(inModulePackage(path.join(root, 'test/integration'))).toBe(false);
  });

  it('is the nearest package.json that decides, a nested one included', () => {
    const root = project({ type: 'module' });
    fs.writeFileSync(path.join(root, 'test/package.json'), JSON.stringify({ type: 'commonjs' }));

    expect(inModulePackage(path.join(root, 'test/integration'))).toBe(false);
  });
});
