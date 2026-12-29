import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';
import { refusedByCheck } from '../../src/entry-points/cli/check/check-refusals';

const BACK = '@semantic-cucumber/cucumber';
const FRONT = '@semantic-cucumber/cucumber/front';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-misplaced-actors-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const initOf = (infra: string) => `import { initSemantics } from '${BACK}';\nimport { front, back } from '@semantic-cucumber/system';\ninitSemantics({ infra: ${infra} });\n`;

function checked(infra: string, files: Readonly<Record<string, string>>) {
  for (const [relative, content] of Object.entries({ 'features/cart.feature': 'Feature: Cart\n', 'semantics/init.ts': initOf(infra), ...files })) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
  return check({ root });
}

const customerFrom = (module: string) => ({ 'semantics/customer.actor.ts': `// The one who buys.\nimport { Actors } from '${module}';\nexport class Customer extends Actors.Human {}\n` });

describe('Actors imported from the other kind of suite', () => {
  it('is an error on a front that imports those of a back', () => {
    const result = checked("front({ baseUrl: 'http://localhost:4200' })", customerFrom(BACK));

    expect(result.misplacedActorsImports).toEqual([{ file: 'semantics/customer.actor.ts', line: 2, names: ['Actors'], shape: 'front', expected: FRONT }]);
    expect(refusedByCheck(result)).toBe(true);
  });

  it('is an error on a back that imports those of a front', () => {
    const result = checked("back({ baseUrl: 'http://localhost:3000' })", customerFrom(FRONT));

    expect(result.misplacedActorsImports).toEqual([{ file: 'semantics/customer.actor.ts', line: 2, names: ['Actors'], shape: 'back', expected: BACK }]);
  });

  it('is found among other names, over several lines, at the line of its import', () => {
    const steps = { 'steps/actors.steps.ts': `import path from 'node:path';\nimport {\n  Actors,\n  Given,\n} from "${BACK}";\n` };

    expect(checked("front({ baseUrl: '' })", steps).misplacedActorsImports).toEqual([expect.objectContaining({ file: 'steps/actors.steps.ts', line: 2 })]);
  });

  it('says nothing of an import in its place, nor of the other names of the library', () => {
    const steps = { 'steps/actors.steps.ts': `import { Given } from '${BACK}';\n// import { Actors } from '${BACK}';\n`, ...customerFrom(FRONT) };

    expect(checked("front({ baseUrl: '' })", steps).misplacedActorsImports).toEqual([]);
  });

  it('says nothing of the generated types, which follow init.ts', () => {
    const generated = { 'semantics/semantic-types.generated.ts': `import type { Actors as LibraryActors } from '${BACK}';\n` };

    expect(checked("front({ baseUrl: '' })", generated).misplacedActorsImports).toEqual([]);
  });

  it('says nothing when the infra does not tell whether the suite is a front or a back', () => {
    const result = checked('infraOfTheTeam()', customerFrom(FRONT));

    expect(result.misplacedActorsImports).toEqual([]);
    expect(refusedByCheck(result)).toBe(false);
  });

  it.each([
    ['beside a default import', `import library, { Actors } from '${BACK}';`],
    ['without a space', `import{Actors}from'${BACK}';`],
    ['beside a comment', `import { Given, // the steps\n  Actors } from '${BACK}';`],
  ])('is found %s', (_form, source) => {
    expect(checked("front({ baseUrl: '' })", { 'steps/actors.steps.ts': `${source}\n` }).misplacedActorsImports).toEqual([expect.objectContaining({ line: 1, names: ['Actors'] })]);
  });

  it('is found for the type of a person, imported with it or alone', () => {
    const files = { 'semantics/a.ts': `import { Actors, type HumanActor } from '${BACK}';\n`, 'semantics/b.ts': `import type { HumanActor } from '${BACK}';\n` };

    expect(checked("front({ baseUrl: '' })", files).misplacedActorsImports.map(({ names }) => names)).toEqual([['Actors', 'HumanActor'], ['HumanActor']]);
  });

  it('says nothing of an import written in a string', () => {
    const text = { 'steps/actors.steps.ts': `import { Given } from '${BACK}';\nconst written = "import { Actors } from '${BACK}'";\nconst other = \`import { Actors } from '${BACK}';\`;\n` };

    expect(checked("front({ baseUrl: '' })", text).misplacedActorsImports).toEqual([]);
  });

  it('says nothing under a root that holds suites of both kinds, each checked from its own folder', () => {
    const web = { 'web/semantics/init.ts': initOf("front({ baseUrl: '' })"), 'web/semantics/customer.actor.ts': `import { Actors } from '${FRONT}';\nexport class Customer extends Actors.Human {}\n` };

    expect(checked("back({ baseUrl: '' })", { ...web, ...customerFrom(BACK) }).misplacedActorsImports).toEqual([]);
  });
});
