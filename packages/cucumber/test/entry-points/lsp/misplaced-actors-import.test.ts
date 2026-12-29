import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { misplacedActorsImportActions } from '../../../src/entry-points/lsp/language-features/code-actions';
import { misplacedActorsImportDiagnostics } from '../../../src/entry-points/lsp/language-features/diagnostics';

const translate = createTranslator(CATALOGS.en, 'en');
const BACK = '@semantic-cucumber/cucumber';
const FRONT = '@semantic-cucumber/cucumber/front';
const URI = 'file:///suite/steps/actors.steps.ts';

function fixed(text: string, line = 0): string {
  const range = { start: { line, character: 0 }, end: { line, character: 10 } };
  const [action, ...others] = misplacedActorsImportActions([{ code: 'misplacedActorsImport', range }], URI, text, translate);
  expect(others).toEqual([]);
  return (action!.edit as unknown as { changes: Record<string, { newText: string }[]> }).changes[URI]![0]!.newText;
}

describe('Actors imported from the other kind of suite, in the editor', () => {
  it('underlines its import line as an error, naming the module to import from', () => {
    const text = `import { Actors } from '${BACK}';\n`;
    const found = [{ file: 'steps/actors.steps.ts', line: 1, names: ['Actors', 'HumanActor'], shape: 'front' as const, expected: FRONT }];

    expect(misplacedActorsImportDiagnostics(found, () => true, text, translate)).toEqual([
      expect.objectContaining({
        severity: 1,
        code: 'misplacedActorsImport',
        range: { start: { line: 0, character: 0 }, end: { line: 0, character: text.trimEnd().length } },
        message: `This suite is a front. Import Actors, HumanActor from '${FRONT}'.`,
      }),
    ]);
    expect(misplacedActorsImportDiagnostics(found, () => false, text, translate)).toEqual([]);
  });

  it('is fixed in place when the line imports nothing else', () => {
    expect(fixed(`import { Actors } from '${BACK}';\n`)).toBe(`import { Actors } from '${FRONT}';\n`);
    expect(fixed(`import { Actors } from '${FRONT}';\n`)).toBe(`import { Actors } from '${BACK}';\n`);
  });

  it('moves Actors alone, the other names staying where they are', () => {
    expect(fixed(`import { Actors, Given, type Credentials } from '${BACK}';\n`)).toBe(`import { Given, type Credentials } from '${BACK}';\nimport { Actors } from '${FRONT}';\n`);
  });

  it('joins the import of the module it moves to, when the file has one', () => {
    expect(fixed(`import { Actors } from '${FRONT}';\nimport { Given } from '${BACK}';\n`)).toBe(`import { Actors, Given } from '${BACK}';\n`);
  });

  it('keeps the name the file gives it', () => {
    expect(fixed(`import { Actors as People, Given } from '${BACK}';\n`)).toBe(`import { Given } from '${BACK}';\nimport { Actors as People } from '${FRONT}';\n`);
  });

  it('is offered for no other diagnostic', () => {
    const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 10 } };

    expect(misplacedActorsImportActions([{ code: 'misplacedAct', range }], URI, `import { Actors } from '${BACK}';\n`, translate)).toEqual([]);
  });

  it('moves the import of the line underlined, whatever else the file imports', () => {
    const text = `import { Actors } from '${BACK}';\nimport { Actors as Visitors } from '${FRONT}';\n`;

    expect(fixed(text, 1)).toBe(`import { Actors, Actors as Visitors } from '${BACK}';\n`);
    expect(fixed(text, 0)).toBe(`import { Actors as Visitors, Actors } from '${FRONT}';\n`);
  });

  it('moves the type of a person with Actors', () => {
    expect(fixed(`import { Actors, Given, type HumanActor } from '${BACK}';\n`)).toBe(`import { Given } from '${BACK}';\nimport { Actors, type HumanActor } from '${FRONT}';\n`);
  });

  it('is offered no longer once the line imports something else', () => {
    const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 10 } };

    expect(misplacedActorsImportActions([{ code: 'misplacedActorsImport', range }], URI, `import { Given } from '${BACK}';\n`, translate)).toEqual([]);
  });
});
