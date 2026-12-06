import { describe, expect, it } from 'vitest';
import { addImport } from '../../../src/authoring/source/source-edits';

const LIBRARY = '@semantic-cucumber/cucumber';
const UNDER = "import { Given, Then } from '@cucumber/cucumber';\n\nGiven('a customer', step);\n";

// What an author leaves above their imports while typing one: every shape the parser reads as an import with an error.
const BEING_TYPED = [
  'import { When } from',
  'import { Wh }',
  'import',
  'import Then',
  'import Then from',
  'import * as steps from',
  'import type',
  'import type { World } from',
  'import steps = ',
  'import {} from',
  'import {\n  When,\n} from',
  'import {',
  'import { Wh',
  "import { When } from '@cucumber/cucumber' with",
];

describe('an import still being typed above the imports of a file', () => {
  it.each(BEING_TYPED)('hides none of the imports under it: %j', (typed) => {
    const source = `${typed}\n${UNDER}`;

    expect(addImport(source, 'Given', '@cucumber/cucumber')).toBe(source);
  });

  it.each(BEING_TYPED)('lets a name move from the import of Cucumber under it: %j', (typed) => {
    const moved = addImport(`${typed}\n${UNDER}`, 'Then', LIBRARY);

    expect(moved).toBe(`${typed}\nimport { Given } from '@cucumber/cucumber';\nimport { Then } from '${LIBRARY}';\n\nGiven('a customer', step);\n`);
  });

  it.each(BEING_TYPED)('is left as it was typed, and a second call adds nothing: %j', (typed) => {
    const source = `${typed}\n\nconst total = 1;\n`;
    const once = addImport(source, 'Then', LIBRARY);

    expect(once).toContain(source);
    expect(once).toContain(`import { Then } from '${LIBRARY}'`);
    expect(addImport(once, 'Then', LIBRARY)).toBe(once);
  });

  it('binds no name: what it is typing is not imported yet', () => {
    expect(addImport(`import Then\n\nconst total = 1;\n`, 'Then', LIBRARY)).toContain(`import { Then } from '${LIBRARY}'`);
  });
});

// The parser charges an error to the statement it was finishing: read by its own shape, an import written whole stays one.
describe('an import written whole above something the parser cannot read', () => {
  it('stays read above an import whose module opens a comment never closed', () => {
    const source = `import { Then } from '${LIBRARY}';\n\nimport { When } from /*\n`;

    expect(addImport(source, 'Then', LIBRARY)).toBe(source);
  });

});

// What follows it on its line is words still being typed, or code: a line written after it would take them for its own.
describe('an import with words left after its module on its line', () => {
  const source = "import { Given } from '@cucumber/cucumber' from 'elsewhere';\n";

  it('stays read: its name is bound', () => {
    expect(addImport(source, 'Given', '@cucumber/cucumber')).toBe(source);
  });

  it('has a new import written above it, never in the middle of its line', () => {
    expect(addImport(source, 'When', LIBRARY)).toBe(`import { When } from '${LIBRARY}'\n${source}`);
  });
});

describe('an import written whole beside a stray character', () => {
  it.each(['}', ')', ']', ',', '=>'])('stays read under %j', (stray) => {
    const source = `import { z } from 'zod';\n${stray}\nimport { Fact } from '${LIBRARY}';\n`;

    expect(addImport(source, 'Fact', LIBRARY)).toBe(source);
  });

  it('stays read with a statement the parser cannot read after it on its line', () => {
    const source = "import { Then } from '@cucumber/cucumber'; Then('a step', function () {\n  const total = ;\n});\n";

    expect(addImport(source, 'Then', '@cucumber/cucumber')).toBe(source);
  });
});

describe('an import whose names the parser could not read', () => {
  it('is left as it is typed, a name asked taking an import of its own', () => {
    const source = "import { Given, , When } from '@cucumber/cucumber';\n";

    expect(addImport(source, 'When', LIBRARY)).toBe(`import { When } from '${LIBRARY}';\n\n${source}`);
  });
});

describe('the last name of an import of Cucumber, moved to the library', () => {
  it('leaves the default beside it whole, a brace written in a comment being no brace', () => {
    const commented = "import cucumber, { Then /* } */ } from '@cucumber/cucumber';\n";

    expect(addImport(commented, 'Then', LIBRARY)).toBe(`import cucumber from '@cucumber/cucumber';\nimport { Then } from '${LIBRARY}';\n`);
  });

  // No cut among commented names is sure to spare a comment, nor to close the one it opens: the import is written anew.
  it.each([
    ['on one line', "import { Given /* stage */, Then } from '@cucumber/cucumber';\n"],
    ['the last on the line that closes the import', "import { Given, // sets the stage\n  Then } from '@cucumber/cucumber';\n"],
    ['a comment of several lines after the last', "import {\n  Given,\n  Then, /* checks\n  the outcome */\n} from '@cucumber/cucumber';\n"],
    ['a comment of several lines before the last', "import {\n  Given, /* sets\n  the stage */ Then\n} from '@cucumber/cucumber';\n"],
  ])('writes the names that stay on one line when comments stand among them, %s', (_layout, commented) => {
    expect(addImport(commented, 'Then', LIBRARY)).toBe(`import { Given } from '@cucumber/cucumber';\nimport { Then } from '${LIBRARY}';\n`);
  });

  it('goes with its line when it stands alone on it, the name before it keeping its comment', () => {
    const lines = "import {\n  Given, // sets the stage\n  Then, // checks\n} from '@cucumber/cucumber';\n";

    expect(addImport(lines, 'Then', LIBRARY)).toBe(`import {\n  Given, // sets the stage\n} from '@cucumber/cucumber';\nimport { Then } from '${LIBRARY}';\n`);
  });

  it.each([
    ['its comma and the brace on its line', "import {\n  Given,\n  Then, } from '@cucumber/cucumber';\n", "import {\n  Given, } from '@cucumber/cucumber';\n"],
    ['a comma after it', "import {\n  Given,\n  Then,\n} from '@cucumber/cucumber';\n", "import {\n  Given,\n} from '@cucumber/cucumber';\n"],
    ['no comma after it', "import {\n  Given,\n  Then\n} from '@cucumber/cucumber';\n", "import {\n  Given\n} from '@cucumber/cucumber';\n"],
    ['the brace on its line', "import { Given,\n  Then } from '@cucumber/cucumber';\n", "import { Given } from '@cucumber/cucumber';\n"],
  ])('goes with one comma, whatever the lines: %s', (_layout, source, left) => {
    expect(addImport(source, 'Then', LIBRARY)).toBe(`${left}import { Then } from '${LIBRARY}';\n`);
  });
});

// A comment that excuses or configures the line under it must stay on that line: parted from it, the file no longer compiles.
describe('an import a comment excuses on the line above it', () => {
  it.each(['// @ts-expect-error not exported yet', '// @ts-ignore', '// eslint-disable-next-line import/no-unresolved', '// prettier-ignore'])('keeps %j when a new import takes its place before it', (comment) => {
    const source = `import { a } from './a';\n${comment}\nimport { missing } from './c';\n`;

    expect(addImport(source, 'b', './b')).toBe(`import { a } from './a';\nimport { b } from './b';\n${comment}\nimport { missing } from './c';\n`);
  });

  it('keeps it when a new import comes first in the file', () => {
    const source = "// @ts-ignore\nimport { missing } from './c';\n";

    expect(addImport(source, 'Then', LIBRARY)).toBe(`import { Then } from '${LIBRARY}';\n\n// @ts-ignore\nimport { missing } from './c';\n`);
  });

  it('keeps two of them stacked, and one written between stars', () => {
    const stacked = "import { a } from './a';\n// eslint-disable-next-line @typescript-eslint/ban-ts-comment\n/* @ts-ignore */\nimport { missing } from './c';\n";

    expect(addImport(stacked, 'b', './b')).toBe("import { a } from './a';\nimport { b } from './b';\n// eslint-disable-next-line @typescript-eslint/ban-ts-comment\n/* @ts-ignore */\nimport { missing } from './c';\n");
  });

  it('takes it away with the import it excused, when that import leaves', () => {
    const excused = `import { Fact } from '${LIBRARY}';\n// @ts-expect-error old types\nimport { Then } from '@cucumber/cucumber';\nimport { z } from 'zod';\n`;

    expect(addImport(excused, 'Then', LIBRARY)).toBe(`import { Fact, Then } from '${LIBRARY}';\nimport { z } from 'zod';\n`);
  });

  it('leaves an ordinary comment where it was written, above the import that follows the new one', () => {
    const source = "import { a } from './a';\n// the checkout\nimport { c } from './c';\n";

    expect(addImport(source, 'b', './b')).toBe("import { a } from './a';\n// the checkout\nimport { b } from './b';\nimport { c } from './c';\n");
  });
});
