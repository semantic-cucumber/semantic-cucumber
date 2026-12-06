import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { refreshedSemanticTypesLine, runTypes, semanticTypesProblem } from '../../../../src/entry-points/cli/commands/types-command';
import { projectWith } from '../generate/fixtures';
import { CommandLine, readCommandLine } from '../../../../src/entry-points/cli/command-line/command-line';
import { TYPES_SPECIFICATION, TypesOptions } from '../../../../src/entry-points/cli/commands/types-command';

const en = createTranslator(CATALOGS.en, 'en');
const silent = { out: () => undefined, err: () => undefined };

const initWith = (actors: readonly string[]) =>
  [
    "import { initSemantics, Actors } from '@semantic-cucumber/cucumber';",
    ...actors.map((actor) => `class ${actor[0]!.toUpperCase()}${actor.slice(1)} extends Actors.Human {}`),
    `initSemantics({ actors: { ${actors.map((actor) => `${actor}: ${actor[0]!.toUpperCase()}${actor.slice(1)}`).join(', ')} } });`,
    '',
  ].join('\n');

const generatedFileOf = (root: string) => path.join(root, 'semantics/semantic-types.generated.ts');

function projectGeneratedFor(actors: readonly string[]): string {
  const root = projectWith({ 'semantics/init.ts': initWith(actors) });
  runTypes(root, silent, en);
  return root;
}

describe('semantic-cucumber types', () => {
  it('says the generated file is up to date when it follows init.ts', () => {
    const root = projectGeneratedFor(['auditor']);
    const out: string[] = [];

    expect(runTypes(root, { out: (line) => out.push(line), err: () => undefined }, en)).toBe(0);
    expect(out).toEqual([`✔ ${generatedFileOf(root)} is up to date.`]);
  });
});

describe('run and check keep the generated file in step with init.ts', () => {
  it('create the file when it is missing, and say how many types it holds', () => {
    const root = projectWith({ 'semantics/init.ts': initWith(['auditor', 'customer']) });

    const line = refreshedSemanticTypesLine(root, en);

    expect(line).toMatch(/^✔ .*semantic-types\.generated\.ts created: 2 semantic types\.$/);
    expect(fs.existsSync(generatedFileOf(root))).toBe(true);
  });

  it('rewrite the file and name the actor init.ts added since', () => {
    const root = projectGeneratedFor(['auditor']);
    fs.writeFileSync(path.join(root, 'semantics/init.ts'), initWith(['auditor', 'customer']));

    expect(refreshedSemanticTypesLine(root, en)).toMatch(/^✔ .*semantic-types\.generated\.ts updated: customer added\.$/);
    expect(semanticTypesProblem(root, en)).toBeUndefined();
  });

  it('say a file from an older template was brought to the current one, rather than that nothing changed', () => {
    const root = projectGeneratedFor(['auditor']);
    fs.writeFileSync(generatedFileOf(root), fs.readFileSync(generatedFileOf(root), 'utf8').replace(/ {4}loaded: true;\n/, ''));

    expect(refreshedSemanticTypesLine(root, en)).toMatch(/^✔ .*semantic-types\.generated\.ts updated to the current template\.$/);
  });

  it('say nothing when the file already follows init.ts', () => {
    expect(refreshedSemanticTypesLine(projectGeneratedFor(['auditor']), en)).toBeUndefined();
  });

  it('say nothing in a project without init.ts', () => {
    expect(refreshedSemanticTypesLine(projectWith({ 'features/a.feature': 'Feature: a\n' }), en)).toBeUndefined();
  });

  it('warn without stopping when the file cannot be written', () => {
    const root = projectWith({ 'semantics/init.ts': initWith(['auditor']) });
    fs.mkdirSync(generatedFileOf(root));

    expect(refreshedSemanticTypesLine(root, en)).toMatch(/^⚠ .*semantic-types\.generated\.ts could not be written \(.+\): the editor keeps typing from the previous one\.$/);
  });
});

describe('check --strict, which writes nothing', () => {
  it('fails on a missing file and says what the editor loses', () => {
    const root = projectWith({ 'semantics/init.ts': initWith(['auditor']) });

    expect(semanticTypesProblem(root, en)).toMatch(
      /^✖ .*semantic-types\.generated\.ts is missing: phrases naming an actor or a suite type are not typed in the editor\.\n {2}Run semantic-cucumber check \(without --strict\) or run, and commit the file\.$/,
    );
    expect(fs.existsSync(generatedFileOf(root))).toBe(false);
  });

  it('names the actor init.ts added since the file was generated, without writing it', () => {
    const root = projectGeneratedFor(['auditor']);
    fs.writeFileSync(path.join(root, 'semantics/init.ts'), initWith(['auditor', 'customer']));

    expect(semanticTypesProblem(root, en)).toMatch(/^✖ .*semantic-types\.generated\.ts is behind init\.ts: customer added\.\n/);
    expect(fs.readFileSync(generatedFileOf(root), 'utf8')).not.toContain('customer');
  });

  it('says a file generated from an older template is so', () => {
    const root = projectGeneratedFor(['auditor']);
    fs.writeFileSync(generatedFileOf(root), fs.readFileSync(generatedFileOf(root), 'utf8').replace(/ {4}loaded: true;\n/, ''));

    expect(semanticTypesProblem(root, en)).toMatch(/^✖ .*semantic-types\.generated\.ts was generated from an older template\.\n/);
  });
});

describe('the options of types', () => {
  it('give the root, the current folder when none is given', () => {
    const line = readCommandLine([], TYPES_SPECIFICATION);

    expect(line instanceof CommandLine ? new TypesOptions(line).root : line).toBe(process.cwd());
  });
});
