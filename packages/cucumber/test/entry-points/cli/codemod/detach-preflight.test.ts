import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cucumberSurfaceOf, exportedNames, unportableConstructs, unportableInSource } from '../../../../src/entry-points/cli/codemod/detach-preflight';
import { CUCUMBER_DECLARATION, projectWithCucumber } from './cucumber-installation';

const surface = exportedNames(CUCUMBER_DECLARATION);

describe('exportedNames', () => {
  it('reads the values and the types a declaration exports, renamed defaults included', () => {
    expect([...surface].sort()).toEqual(['DataTable', 'Given', 'IWorld', 'IWorldOptions', 'Then', 'When', 'World', 'setWorldConstructor']);
  });
});

describe('unportableInSource', () => {
  it('lets through a file that takes only what Cucumber exports', () => {
    const source = `import { Given, DataTable, setWorldConstructor, type IWorld } from '@semantic-cucumber/cucumber';
import type { IWorldOptions } from '@semantic-cucumber/cucumber';
Given('a step', function (this: IWorld, table: DataTable) {});
`;

    expect(unportableInSource(source, surface)).toEqual([]);
  });

  it('refuses a semantic operation, under the name the file gave the keyword', () => {
    const source = `import { Given as Soit, When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('(the ){customer} orders', cb);
Soit.ActorSignedOut('(the ){actor} is signed out').forLegacyScenarios(cb);
`;

    expect(unportableInSource(source, surface)).toEqual([
      { line: 3, construct: 'When.ActorPerforms', kind: 'operation' },
      { line: 4, construct: 'Soit.ActorSignedOut', kind: 'operation' },
    ]);
  });

  it('refuses a name Cucumber does not export, values and types alike', () => {
    const source = `import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { type Credentials } from '@semantic-cucumber/cucumber';
`;

    expect(unportableInSource(source, surface).map(({ construct, kind }) => [construct, kind])).toEqual([
      ['Actors', 'notInCucumber'],
      ['initSemantics', 'notInCucumber'],
      ['Credentials', 'notInCucumber'],
    ]);
  });

  it('refuses another package of the library, a subpath of the facade included', () => {
    const source = `import { back } from '@semantic-cucumber/system';
const report = require('@semantic-cucumber/cucumber/report');
`;

    expect(unportableInSource(source, surface)).toEqual([
      { line: 1, construct: '@semantic-cucumber/system', kind: 'libraryPackage' },
      { line: 2, construct: '@semantic-cucumber/cucumber/report', kind: 'libraryPackage' },
    ]);
  });

  it('refuses a namespace or default import, whose uses cannot be checked', () => {
    const source = `import * as sc from '@semantic-cucumber/cucumber';
import cucumber from '@semantic-cucumber/cucumber';
`;

    expect(unportableInSource(source, surface).map(({ line, kind }) => [line, kind])).toEqual([
      [1, 'wholeModule'],
      [2, 'wholeModule'],
    ]);
  });

  it('reads a CommonJS require the same way', () => {
    const source = `const { Given, within } = require('@semantic-cucumber/cucumber');
Given.Fact('x').applyIn(system, cb);
`;

    expect(unportableInSource(source, surface).map(({ construct }) => construct)).toEqual(['within', 'Given.Fact']);
  });

  it('leaves alone a file of plain Cucumber, whose Given has no members', () => {
    expect(unportableInSource("import { Given } from '@cucumber/cucumber';\nGiven.call(null);\n", surface)).toEqual([]);
  });
});

describe('unportableConstructs', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'detach-preflight-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('lists every construction of every file, with its file and line, outside node_modules', () => {
    projectWithCucumber(root, {
      'steps/order.steps.ts': "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('x', cb);\n",
      'semantics/init.ts': "import { initSemantics } from '@semantic-cucumber/cucumber';\nimport { back } from '@semantic-cucumber/system';\n",
    });

    expect(unportableConstructs(root, cucumberSurfaceOf(root) ?? new Set())).toEqual([
      { file: 'semantics/init.ts', line: 1, construct: 'initSemantics', kind: 'notInCucumber' },
      { file: 'semantics/init.ts', line: 2, construct: '@semantic-cucumber/system', kind: 'libraryPackage' },
      { file: 'steps/order.steps.ts', line: 2, construct: 'When.ActorPerforms', kind: 'operation' },
    ]);
  });

  it('reads what Cucumber exports from the project, and knows when it is not installed', () => {
    projectWithCucumber(root);

    expect(cucumberSurfaceOf(root)?.has('setWorldConstructor')).toBe(true);
    expect(cucumberSurfaceOf(fs.mkdtempSync(path.join(os.tmpdir(), 'no-cucumber-')))).toBeUndefined();
  });

  it('names the entry of the front, whose actors have no plain Cucumber form', () => {
    expect(unportableInSource("import { Actors } from '@semantic-cucumber/cucumber/front';", new Set())).toEqual([
      { line: 1, construct: '@semantic-cucumber/cucumber/front', kind: 'libraryPackage' },
    ]);
  });
});
