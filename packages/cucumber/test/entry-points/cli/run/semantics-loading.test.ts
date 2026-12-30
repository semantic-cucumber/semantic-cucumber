import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { commandsLoadingTests, commandsWithoutSemantics, testsLoadedWarning, unloadedSemanticsWarning } from '../../../../src/entry-points/cli/run/semantics-loading';

const translate = createTranslator(CATALOGS.en, 'en');
const WITH_SEMANTICS =
  "cucumber-js test/integration/features --require 'test/integration/semantics/**/*.ts' --require 'test/integration/steps/**/*.ts'";
const WITHOUT_SEMANTICS = "cucumber-js test/integration/features --require 'test/integration/steps/**/*.ts' --require-module ts-node/register";

function project(files: Record<string, string>, migrated = true): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'semantics-loading-'));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  if (migrated) fs.mkdirSync(path.join(root, 'test/integration/semantics'), { recursive: true });
  return root;
}

const twoScripts = (extra: Record<string, string> = {}) =>
  JSON.stringify({ scripts: { 'test:integration:ci': WITH_SEMANTICS, 'test:bdd': WITHOUT_SEMANTICS, ...extra } });

describe('commandsWithoutSemantics', () => {
  // A script added after init, or one it never saw, fails on "types not loaded" without saying why.
  it('names the one command that loads the steps without semantics/, with the command that would', () => {
    const root = project({ 'package.json': twoScripts() });

    const found = commandsWithoutSemantics(path.join(root, 'test/integration'));

    expect(found.map(({ command }) => command.script)).toEqual(['test:bdd']);
    expect(found[0]?.remedy).toEqual({
      command:
        "cucumber-js test/integration/features --require 'test/integration/semantics/**/!(*.test).ts' --require 'test/integration/steps/**/*.ts' --require-module ts-node/register",
    });
  });

  it('keeps the command that follows in the command it advises', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { 'test:bdd': "cucumber-js --require 'steps/**/*.ts' && npm run clean" } }) });

    expect(commandsWithoutSemantics(path.join(root, 'test/integration'))[0]?.remedy).toEqual({
      command: "cucumber-js --require 'test/integration/semantics/**/!(*.test).ts' --require 'steps/**/*.ts' && npm run clean",
    });
  });

  it('does not take the --require of the command that follows for one of Cucumber', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { 'test:bdd': 'cucumber-js && mocha --require setup.js' } }) });

    expect(commandsWithoutSemantics(path.join(root, 'test/integration'))).toEqual([]);
  });

  it('reads a shell script an npm script calls', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { 'test:integration': './scripts/run.sh' } }), 'scripts/run.sh': `npx ${WITHOUT_SEMANTICS} --exit\n` });

    expect(commandsWithoutSemantics(path.join(root, 'test/integration')).map(({ command }) => command.file)).toEqual(['scripts/run.sh']);
  });

  it('trusts a configuration file that lists semantics/, and points at one that does not', () => {
    const listed = project({
      'package.json': JSON.stringify({ scripts: { 'test:bdd': 'cucumber-js --config cucumber.json' } }),
      'cucumber.json': JSON.stringify({ default: { require: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'] } }),
    });
    const unlisted = project({
      'package.json': JSON.stringify({ scripts: { 'test:bdd': 'cucumber-js --config cucumber.json' } }),
      'cucumber.json': JSON.stringify({ default: { require: ['test/integration/steps/**/*.ts'] } }),
    });

    expect(commandsWithoutSemantics(path.join(listed, 'test/integration'))).toEqual([]);
    expect(commandsWithoutSemantics(path.join(unlisted, 'test/integration'))[0]?.remedy).toEqual({ configurationFile: 'cucumber.json' });
  });

  it('says nothing of a suite with no semantics/ yet', () => {
    const root = project({ 'package.json': twoScripts() }, false);

    expect(commandsWithoutSemantics(path.join(root, 'test/integration'))).toEqual([]);
  });
});

describe('unloadedSemanticsWarning', () => {
  it('says how many commands, which ones, and the line that loads semantics/', () => {
    const root = project({ 'package.json': twoScripts() });

    const warning = unloadedSemanticsWarning(path.join(root, 'test/integration'), translate);

    expect(warning).toContain('1 Cucumber command loads the steps without semantics/');
    expect(warning).toContain(`  npm run test:bdd: ${WITHOUT_SEMANTICS}`);
    expect(warning).toContain("    → cucumber-js test/integration/features --require 'test/integration/semantics/**/!(*.test).ts'");
  });

  it('is silent when every command loads semantics/', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { 'test:integration:ci': WITH_SEMANTICS } }) });

    expect(unloadedSemanticsWarning(path.join(root, 'test/integration'), translate)).toBeUndefined();
  });
});

describe('a command that loads the test files kept under semantics/', () => {
  const ENGINE = { 'test/integration/semantics/systems/engines/sqlite.ts': 'export {};\n' };
  const CONTRACT = { 'test/integration/semantics/systems/engines/sqlite.contract.test.ts': 'export {};\n' };

  // Cucumber would load the engine's contract test outside Vitest: "Vitest failed to access its internal state".
  it('is named, with the pattern that leaves the tests out', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { 'test:integration:ci': WITH_SEMANTICS } }), ...ENGINE, ...CONTRACT });

    const found = commandsLoadingTests(path.join(root, 'test/integration'));

    expect(found.map(({ command }) => command.script)).toEqual(['test:integration:ci']);
    expect(found[0]?.remedy).toEqual({
      command: "cucumber-js test/integration/features --require 'test/integration/semantics/**/!(*.test).ts' --require 'test/integration/steps/**/*.ts'",
    });
  });

  it('points at the configuration file that lists semantics/**/*.ts', () => {
    const root = project({
      'package.json': JSON.stringify({ scripts: { 'test:bdd': 'cucumber-js --config cucumber.json' } }),
      'cucumber.json': JSON.stringify({ default: { require: ['test/integration/semantics/**/*.ts', 'test/integration/steps/**/*.ts'] } }),
      ...CONTRACT,
    });

    expect(commandsLoadingTests(path.join(root, 'test/integration'))[0]?.remedy).toEqual({ configurationFile: 'cucumber.json' });
  });

  it('is not one that already leaves the tests out', () => {
    const root = project({
      'package.json': JSON.stringify({ scripts: { 'test:integration:ci': WITH_SEMANTICS.replace('semantics/**/*.ts', 'semantics/**/!(*.test).ts') } }),
      ...CONTRACT,
    });

    expect(commandsLoadingTests(path.join(root, 'test/integration'))).toEqual([]);
  });

  it('is not one when no test file lives under semantics/', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { 'test:integration:ci': WITH_SEMANTICS } }), ...ENGINE });

    expect(commandsLoadingTests(path.join(root, 'test/integration'))).toEqual([]);
  });

  it('is told with the command and its remedy', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { 'test:integration:ci': WITH_SEMANTICS } }), ...CONTRACT });

    const warning = testsLoadedWarning(path.join(root, 'test/integration'), translate);

    expect(warning).toContain('1 Cucumber command loads the test files under semantics/ with the steps');
    expect(warning).toContain(`  npm run test:integration:ci: ${WITH_SEMANTICS}`);
    expect(warning).toContain("    → cucumber-js test/integration/features --require 'test/integration/semantics/**/!(*.test).ts'");
  });
});
