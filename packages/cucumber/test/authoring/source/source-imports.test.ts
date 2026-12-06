import { describe, expect, it } from 'vitest';
import { addImport } from '../../../src/authoring/source/source-edits';

const STEPS = `import { When } from '@semantic-cucumber/cucumber';
import { deleteAccount } from '../semantics/domains/accounts/use-cases';

When.ActorPerforms('{actor} deletes the account', ({ actor }) => actor.performs(deleteAccount));
`;

describe('importing a name into a source', () => {
  it('leaves a name imported already among commented names', () => {
    const commented = "import {\n  // helpers\n  Foo,\n} from './a';\n";

    expect(addImport(commented, 'Foo', './b')).toBe(commented);
  });

  it.each([
    ['after a byte order mark', "\uFEFFimport { UseCases } from '@semantic-cucumber/cucumber';\n"],
    ['in an indented import', "  import { UseCases } from '@semantic-cucumber/cucumber';\n"],
    ['in a second import of a line', "import { orders } from './orders'; import { UseCases } from '@semantic-cucumber/cucumber';\n"],
  ])('leaves a name imported already %s', (_where, source) => {
    expect(addImport(source, 'UseCases', '@semantic-cucumber/cucumber')).toBe(source);
  });

  it('gives a value its own import when the only import of its module is one of types', () => {
    const typed = "import type { Actor } from '@semantic-cucumber/cucumber';\n";

    expect(addImport(typed, 'UseCases', '@semantic-cucumber/cucumber')).toBe(
      "import type { Actor } from '@semantic-cucumber/cucumber';\nimport { UseCases } from '@semantic-cucumber/cucumber';\n",
    );
  });

  it('takes an import written in a string after the end of a statement for text', () => {
    const quoted = "const sample = 'run(); import { UseCases } from \"@semantic-cucumber/cucumber\";';\n";

    expect(addImport(quoted, 'UseCases', '@semantic-cucumber/cucumber')).toBe(`import { UseCases } from '@semantic-cucumber/cucumber';\n\n${quoted}`);
  });

  it('leaves the comment that ends the line of an import on that import, taking the line under it', () => {
    const commented = "import { orders } from 'orders'; // eslint-disable-line import/no-unresolved\n";

    expect(addImport(commented, 'payments', 'payments')).toBe(
      "import { orders } from 'orders'; // eslint-disable-line import/no-unresolved\nimport { payments } from 'payments';\n",
    );
  });

  it.each([
    ['two comments', "import { orders } from 'orders'; /* the package */ // kept\n", "import { orders } from 'orders'; /* the package */ // kept\nimport { payments } from 'payments';\n"],
    ['a comment that ends the file', "import { orders } from 'orders'; // kept", "import { orders } from 'orders'; // kept\nimport { payments } from 'payments';"],
  ])('takes the line under an import whose line ends on %s', (_ending, source, written) => {
    expect(addImport(source, 'payments', 'payments')).toBe(written);
  });

  it('takes its line under a comment that goes on below the import it follows', () => {
    const commented = "import { orders } from 'orders'; /* kept\n for the audit */\nconst open = 1;\n";

    expect(addImport(commented, 'payments', 'payments')).toBe("import { orders } from 'orders';\nimport { payments } from 'payments'; /* kept\n for the audit */\nconst open = 1;\n");
  });

  it('takes the line under the last import of the file, its comment left on it, when it opens the group of the relative paths', () => {
    const commented = "import { orders } from 'orders'; // the package\n\nconst open = 1;\n";

    expect(addImport(commented, 'payments', './payments')).toBe("import { orders } from 'orders'; // the package\n\nimport { payments } from './payments';\n\nconst open = 1;\n");
  });

  it('takes for no import a line that reads import.meta above a template saying from', () => {
    const reading = "import { dirname } from 'node:path';\n\nconst here = join(\n  import.meta.dirname,\n  `copied from \"elsewhere\"`,\n);\n";

    expect(addImport(reading, 'orders', 'orders')).toBe(
      "import { dirname } from 'node:path';\nimport { orders } from 'orders';\n\nconst here = join(\n  import.meta.dirname,\n  `copied from \"elsewhere\"`,\n);\n",
    );
  });

  it('leaves a name imported already after a block closed on the same line', () => {
    const afterABlock = "function noop() {} import { UseCases } from '@semantic-cucumber/cucumber';\n";

    expect(addImport(afterABlock, 'UseCases', '@semantic-cucumber/cucumber')).toBe(afterABlock);
  });

  it.each([
    ['a regular expression that holds a backtick', "const quoted = /`/;\nimport { orders } from 'orders';\n"],
    ['a regular expression that holds an apostrophe before a template', "const quoted = /'/, sample = `first\nsecond`;\nimport { orders } from 'orders';\n"],
  ])('leaves a name imported already under %s', (_above, source) => {
    expect(addImport(source, 'orders', 'orders')).toBe(source);
  });

  it.each([
    ['its default import', "import orders from './orders';\n"],
    ['all it exports under one name', "import * as orders from './orders';\n"],
  ])('leaves a name the file binds already to a module by %s', (_how, source) => {
    expect(addImport(source, 'orders', './ordering')).toBe(source);
  });

  it('leaves a name imported already on the line of a regular expression that holds a quote', () => {
    const afterAPattern = "const quoted = /\"/; import { orders } from './orders';\n";

    expect(addImport(afterAPattern, 'orders', './orders')).toBe(afterAPattern);
  });

  it('takes its line under the imports of a file whose next import is still being typed', () => {
    const typing = "import { Given } from '@cucumber/cucumber';\nimport { Th\n\nGiven('a customer', step);\n";

    expect(addImport(typing, 'Then', '@semantic-cucumber/cucumber')).toBe(
      "import { Given } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\nimport { Th\n\nGiven('a customer', step);\n",
    );
  });

  it('leaves the semicolon that guards the line under an import to that line, in a file that ends no import with one', () => {
    const guarded = "import { orders } from 'orders'\n;[1, 2].forEach(run)\n";

    expect(addImport(guarded, 'payments', 'payments')).toBe("import { orders } from 'orders'\nimport { payments } from 'payments'\n;[1, 2].forEach(run)\n");
  });

  it('reads the semicolon of an import after the comment that stands before it', () => {
    const commented = "import { orders } from 'orders' /* the package */;\nconst open = 1;\n";

    expect(addImport(commented, 'payments', 'payments')).toBe("import { orders } from 'orders' /* the package */;\nimport { payments } from 'payments';\nconst open = 1;\n");
  });

  it('puts the names of an import of one line in alphabetical order, the new one among them', () => {
    expect(addImport("import { zed, alpha, mid } from './letters';\n", 'beta', './letters')).toBe("import { alpha, beta, mid, zed } from './letters';\n");
  });

  it('comes last among the names of an import of several lines that does not keep them in order', () => {
    expect(addImport("import {\n  zed,\n  alpha,\n} from './letters';\n", 'beta', './letters')).toBe("import {\n  zed,\n  alpha,\n  beta,\n} from './letters';\n");
  });

  it('takes a line of its own beside the one name of an import written on several lines', () => {
    expect(addImport("import {\n  alpha\n} from './letters';\n", 'beta', './letters')).toBe("import {\n  alpha,\n  beta\n} from './letters';\n");
  });

  it('takes its place among the names of an import written on several lines, each kept on its line', () => {
    const multiline = "import {\n  Alpha,\n  Zed,\n} from './letters';\n";

    expect(addImport(multiline, 'Mid', './letters')).toBe("import {\n  Alpha,\n  Mid,\n  Zed,\n} from './letters';\n");
  });

  it.each([
    ['holds a comment among its names', "import {\n  Alpha,\n  Zed, // last\n} from './letters';\n"],
    ['names nothing', "import {} from './letters';\n"],
  ])('takes an import of its own when the import of its module %s', (_why, source) => {
    expect(addImport(source, 'Mid', './letters')).toBe(`${source}import { Mid } from './letters';\n`);
  });

  it('joins names written with a dollar, each left as written', () => {
    expect(addImport("import { $, $$ } from './queries';\n", 'all', './queries')).toBe("import { $, $$, all } from './queries';\n");
  });

  it('leaves a name bound by a require written as an import', () => {
    const required = "import orders = require('./orders');\n";

    expect(addImport(required, 'orders', './ordering')).toBe(required);
  });

  it.each([
    ['the line that names its interpreter', '#!/usr/bin/env node\n'],
    ['a directive of the language', "'use strict';\n"],
    ['a directive of the compiler', '// @ts-nocheck\n'],
    ['an import played for its effect', "import './setup';\n"],
  ])('opens the imports of a file under %s', (_header, header) => {
    expect(addImport(`${header}const open = 1;\n`, 'orders', 'orders')).toBe(`${header}import { orders } from 'orders';\n\nconst open = 1;\n`);
  });

  it.each([
    ['a comment that excuses the line under it', "// @ts-expect-error legacy call\nconst count: number = 'text';\n"],
    ['the comment that documents what it stands on', '/** Counts the orders. */\nfunction count() {}\n'],
  ])('opens the imports of a file above %s', (_comment, source) => {
    expect(addImport(source, 'orders', 'orders')).toBe(`import { orders } from 'orders';\n\n${source}`);
  });

  it('opens the imports of a file under a reference the compiler reads first', () => {
    expect(addImport('/// <reference types="node" />\nconst open = 1;\n', 'orders', 'orders')).toBe('/// <reference types="node" />\nimport { orders } from \'orders\';\n\nconst open = 1;\n');
  });

  it('opens the imports of a file under the line that names its interpreter, after a byte order mark too', () => {
    expect(addImport('\uFEFF#!/usr/bin/env node\nconst open = 1;\n', 'orders', 'orders')).toBe("\uFEFF#!/usr/bin/env node\nimport { orders } from 'orders';\n\nconst open = 1;\n");
  });

  it('opens the imports of a file as its import played for its effect is written, the semicolon guarding the line under left there', () => {
    expect(addImport("import './setup'\n;[1, 2].forEach(run)\n", 'orders', 'orders')).toBe("import './setup'\nimport { orders } from 'orders'\n\n;[1, 2].forEach(run)\n");
  });

  it('opens the imports of a file under the comment that heads it, a blank line apart', () => {
    expect(addImport('/* Licensed to the shop */\n\nconst open = 1;\n', 'orders', 'orders')).toBe("/* Licensed to the shop */\n\nimport { orders } from 'orders';\n\nconst open = 1;\n");
  });

  it('leaves the import of Cucumber as it is when the name is asked of another module', () => {
    const legacy = "import { Then } from '@cucumber/cucumber';\n";

    expect(addImport(legacy, 'Then', './then')).toBe(legacy);
  });

  it('takes an import written in a template of code for text, and takes its line beside the imports of the file', () => {
    const withSample = "import { orders } from './orders';\n\nconst sample = `\nimport { Then } from '@semantic-cucumber/cucumber';\n`;\n";

    expect(addImport(withSample, 'Then', '@semantic-cucumber/cucumber')).toBe(
      "import { Then } from '@semantic-cucumber/cucumber';\n\nimport { orders } from './orders';\n\nconst sample = `\nimport { Then } from '@semantic-cucumber/cucumber';\n`;\n",
    );
  });

  it('joins the import of its module, in alphabetical order', () => {
    expect(addImport(STEPS, 'closeAccount', '../semantics/domains/accounts/use-cases')).toContain("import { closeAccount, deleteAccount } from '../semantics/domains/accounts/use-cases';");
  });

  it('marks a type joining a value import', () => {
    expect(addImport(STEPS, 'Actor', '@semantic-cucumber/cucumber', { typeOnly: true })).toContain("import { type Actor, When } from '@semantic-cucumber/cucumber';");
  });

  it('leaves a name imported already, as a type too', () => {
    const typed = "import type { Actor } from '@semantic-cucumber/cucumber';\n";

    expect(addImport(typed, 'Actor', '../actors')).toBe(typed);
  });

  it('writes a new import line as the file quotes and ends its imports', () => {
    const doubleQuoted = 'import { When } from "@semantic-cucumber/cucumber"\n\nWhen("x", () => {})\n';

    expect(addImport(doubleQuoted, 'Customer', '../actors/customer.actor', { typeOnly: true })).toBe(
      'import { When } from "@semantic-cucumber/cucumber"\n\nimport type { Customer } from "../actors/customer.actor"\n\nWhen("x", () => {})\n',
    );
  });

  it('starts an empty source with the import alone', () => {
    expect(addImport('', 'UseCases', '@semantic-cucumber/cucumber')).toBe("import { UseCases } from '@semantic-cucumber/cucumber';\n");
  });

  describe('a name the library needs that the file imports from Cucumber, which the library replaces', () => {
    it('is read from the library in place of Cucumber when it was alone in its import', () => {
      const legacy = "import { Then } from '@cucumber/cucumber';\n\nThen('inventory is asked for the stock', function () {});\n";

      expect(addImport(legacy, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Then } from '@semantic-cucumber/cucumber';\n\nThen('inventory is asked for the stock', function () {});\n",
      );
    });

    it('joins the import of the library, the other names of Cucumber left where they are', () => {
      const both = "import { DataTable, Then } from '@cucumber/cucumber';\nimport { When } from '@semantic-cucumber/cucumber';\n";

      expect(addImport(both, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { DataTable } from '@cucumber/cucumber';\nimport { Then, When } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it('is taken from a multiline import, the comments of the other names kept where they are', () => {
      const multiline = "import {\n  Then,\n  DataTable, // tables\n} from '@cucumber/cucumber';\n";

      expect(addImport(multiline, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import {\n  DataTable, // tables\n} from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it('leaves a commented import as it is, taking the name from the live one', () => {
      const commented = "// import { Then } from '@cucumber/cucumber';\nimport { Given, Then } from '@cucumber/cucumber';\n";

      expect(addImport(commented, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "// import { Then } from '@cucumber/cucumber';\nimport { Given } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it('keeps its place at the top of the file, the blank line under it kept', () => {
      const first = "import { Then } from '@cucumber/cucumber';\n\nimport { inventory } from '../semantics/systems/inventory';\n";

      expect(addImport(first, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Then } from '@semantic-cucumber/cucumber';\n\nimport { inventory } from '../semantics/systems/inventory';\n",
      );
    });

    it('keeps the quotes and the ending of the import it replaces', () => {
      const doubleQuoted = 'import { Then } from "@cucumber/cucumber"\n\nThen("x", function () {})\n';

      expect(addImport(doubleQuoted, 'Then', '@semantic-cucumber/cucumber')).toBe('import { Then } from "@semantic-cucumber/cucumber"\n\nThen("x", function () {})\n');
    });

    it('stays a value when the file read it as one, though the definition asks only its type', () => {
      const valued = "import { DataTable } from '@cucumber/cucumber';\n";

      expect(addImport(valued, 'DataTable', '@semantic-cucumber/cucumber', { typeOnly: true })).toBe("import { DataTable } from '@semantic-cucumber/cucumber';\n");
    });

    it('is taken from the import of Cucumber of a file that opens on a byte order mark', () => {
      const marked = "\uFEFFimport { Given, Then } from '@cucumber/cucumber';\n";

      expect(addImport(marked, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "\uFEFFimport { Given } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it.each([
      ['a directive of the compiler', '// @ts-nocheck\n'],
      ['an import played for its effect', "import 'reflect-metadata';\n"],
    ])('keeps the place of the import it replaces, under %s', (_header, header) => {
      expect(addImport(`${header}import { Then } from '@cucumber/cucumber';\n\nThen('x', step);\n`, 'Then', '@semantic-cucumber/cucumber')).toBe(
        `${header}import { Then } from '@semantic-cucumber/cucumber';\n\nThen('x', step);\n`,
      );
    });

    it('leaves an import of Cucumber written in a template of code as it is', () => {
      const withSample = "import { Given } from '@cucumber/cucumber';\nconst sample = `\nimport { Then } from '@cucumber/cucumber';\n`;\n";

      expect(addImport(withSample, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Given } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\nconst sample = `\nimport { Then } from '@cucumber/cucumber';\n`;\n",
      );
    });

    it('stays a value beside an import of types of the library, which it does not join', () => {
      const typed = "import { Given, Then } from '@cucumber/cucumber';\nimport type { Actor } from '@semantic-cucumber/cucumber';\n";

      expect(addImport(typed, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Given } from '@cucumber/cucumber';\nimport type { Actor } from '@semantic-cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it('stays a type when the file read it as one and the definition asks only its type', () => {
      expect(addImport("import type { DataTable } from '@cucumber/cucumber';\n", 'DataTable', '@semantic-cucumber/cucumber', { typeOnly: true })).toBe(
        "import type { DataTable } from '@semantic-cucumber/cucumber';\n",
      );
      expect(addImport("import { Given, type DataTable } from '@cucumber/cucumber';\n", 'DataTable', '@semantic-cucumber/cucumber', { typeOnly: true })).toBe(
        "import { Given } from '@cucumber/cucumber';\nimport type { DataTable } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it('becomes a value when the file read only its type and the definition calls it', () => {
      expect(addImport("import type { Then } from '@cucumber/cucumber';\n", 'Then', '@semantic-cucumber/cucumber')).toBe("import { Then } from '@semantic-cucumber/cucumber';\n");
    });

    it.each([
      ['', ''],
      ['after a byte order mark, ', '\uFEFF'],
    ])('joins the import of the library %sits own line gone with the blank line it left at the top', (_where, mark) => {
      const both = `${mark}import { Then } from '@cucumber/cucumber';\n\nimport { When } from '@semantic-cucumber/cucumber';\n`;

      expect(addImport(both, 'Then', '@semantic-cucumber/cucumber')).toBe(`${mark}import { Then, When } from '@semantic-cucumber/cucumber';\n`);
    });

    it('leaves under its line the comment that goes on below it', () => {
      const commented = "import { Then } from '@cucumber/cucumber'; /* kept\n for the audit */\nimport { When } from '@semantic-cucumber/cucumber';\n";

      expect(addImport(commented, 'Then', '@semantic-cucumber/cucumber')).toBe(" /* kept\n for the audit */\nimport { Then, When } from '@semantic-cucumber/cucumber';\n");
    });

    it('leaves its line alone, the blank lines around it kept, when it goes from the middle of the imports', () => {
      const between = "import { orders } from 'orders';\n\nimport { Then } from '@cucumber/cucumber';\n\nimport { When } from '@semantic-cucumber/cucumber';\n";

      expect(addImport(between, 'Then', '@semantic-cucumber/cucumber')).toBe("import { orders } from 'orders';\n\n\nimport { Then, When } from '@semantic-cucumber/cucumber';\n");
    });

    it('takes with its line the comment that ended it', () => {
      const commented = "import { Then } from '@cucumber/cucumber'; // legacy\nimport { When } from '@semantic-cucumber/cucumber';\n";

      expect(addImport(commented, 'Then', '@semantic-cucumber/cucumber')).toBe("import { Then, When } from '@semantic-cucumber/cucumber';\n");
    });

    it('keeps its place as a value when the only import of the library is one of types', () => {
      const typed = "import { Then } from '@cucumber/cucumber';\nimport type { Actor } from '@semantic-cucumber/cucumber';\n";

      expect(addImport(typed, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Then } from '@semantic-cucumber/cucumber';\nimport type { Actor } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it('is taken from an import of Cucumber that names its default too, which stays', () => {
      expect(addImport("import cucumber, { Then } from '@cucumber/cucumber';\n", 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import cucumber from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n",
      );
      expect(addImport("import cucumber, { Given, Then } from '@cucumber/cucumber';\n", 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import cucumber, { Given } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n",
      );
    });

    it('leaves an import of Cucumber written in a template nested in another as it is', () => {
      const nested = "import { Given } from '@cucumber/cucumber';\nconst sample = `${shown ? `\nimport { Then } from '@cucumber/cucumber';\n` : ''}`;\n";

      expect(addImport(nested, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Given } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\nconst sample = `${shown ? `\nimport { Then } from '@cucumber/cucumber';\n` : ''}`;\n",
      );
    });

    it('leaves the semicolon that guards the line under it to that line', () => {
      expect(addImport("import { Given, Then } from '@cucumber/cucumber'\n;['a', 'b'].forEach(run)\n", 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Given } from '@cucumber/cucumber'\nimport { Then } from '@semantic-cucumber/cucumber'\n;['a', 'b'].forEach(run)\n",
      );
      expect(addImport("import { Then } from '@cucumber/cucumber'\n\n;[1].forEach(run)\n", 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Then } from '@semantic-cucumber/cucumber'\n\n;[1].forEach(run)\n",
      );
    });

    it('is taken from the import of Cucumber under an import still being typed', () => {
      const typing = "import { Wh\nimport { Given, Then } from '@cucumber/cucumber';\n\nGiven('a customer', step);\n";

      expect(addImport(typing, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Wh\nimport { Given } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n\nGiven('a customer', step);\n",
      );
    });

    it('keeps what the import says after its module when it is rewritten in place', () => {
      expect(addImport("import { Then } from '@cucumber/cucumber' with { type: 'steps' };\n", 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Then } from '@semantic-cucumber/cucumber' with { type: 'steps' };\n",
      );
    });

    it('stays where it is when the file renamed it, the name it reads it by being another', () => {
      const renamed = "import { Then as CucumberThen } from '@cucumber/cucumber';\n";

      expect(addImport(renamed, 'Then', '@semantic-cucumber/cucumber')).toBe(
        "import { Then as CucumberThen } from '@cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\n",
      );
    });
  });
});
