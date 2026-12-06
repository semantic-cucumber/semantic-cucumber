import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { addImport } from '../../../src/authoring/source/source-edits';

/**
 * addImport takes any file an author is writing, and promises to damage none. Examples cover the shapes someone thought
 * of: here the files are built from parts, every combination of them, and each output is held to what the parts say.
 * A defect found by a review adds its part to a list, never a test of its own.
 */
const LIBRARY = '@semantic-cucumber/cucumber';
const CUCUMBER = '@cucumber/cucumber';

/** What stands first in a file, above its imports. */
const OPENINGS = ['', '﻿', '#!/usr/bin/env node\n', "'use strict';\n", '// @ts-nocheck\n', '/** The steps of the cart. */\n\n', "import 'reflect-metadata';\n"];

/** What an author leaves on a line while typing: an import not finished, or a stray character. */
const BEING_TYPED = [
  'import',
  'import {',
  'import { Wh',
  'import { Wh }',
  'import { When } from',
  "import { When } from '@cucu",
  'import Then',
  'import Then from',
  'import * as steps from',
  'import type',
  'import type { World } from',
  'import steps = ',
  'import {} from',
  'import {\n  When,\n} from',
  "import { When } from '@cucumber/cucumber' with",
  'import { Given, , When } from',
  '}',
  ')',
  ']',
  ',',
  '=>',
  'const pending = ',
];

/** Imports written whole, each with the names it binds: what the file binds whatever is typed beside them. */
interface Whole {
  readonly text: string;
  readonly binds: readonly (readonly [name: string, module: string])[];
}
const WHOLE: readonly Whole[] = [
  { text: `import { Given, Then } from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import {\n  Given,\n  Then,\n} from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import {\n  Given,\n  Then, } from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import { Given,\n  Then } from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import {\n  Given, // sets the stage\n  Then, /* checks\n  the outcome */\n} from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import {\n  Given, /* sets\n  the stage */ Then\n} from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import cucumber, { Then /* } */ } from '${CUCUMBER}';`, binds: [['cucumber', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import { Then } from '${CUCUMBER}'`, binds: [['Then', CUCUMBER]] },
  { text: `import { Fact } from '${LIBRARY}';\nimport { z } from 'zod';`, binds: [['Fact', LIBRARY], ['z', 'zod']] },
  { text: `import { z } from 'zod';\n\nimport { a } from './a';`, binds: [['z', 'zod'], ['a', './a']] },
  { text: `// @ts-expect-error not typed yet\nimport { legacy } from 'legacy';\nimport { z } from 'zod';`, binds: [['legacy', 'legacy'], ['z', 'zod']] },
  { text: `// eslint-disable-next-line import/no-unresolved\n// @ts-ignore\nimport { legacy } from 'legacy';`, binds: [['legacy', 'legacy']] },
  { text: `import { Then } from '${CUCUMBER}'; Then('a step', function () {\n  return 1;\n});`, binds: [['Then', CUCUMBER]] },
  { text: `import {\n  Given\n  , Then\n  , When\n} from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER], ['When', CUCUMBER]] },
  { text: `import {\n  Given,\n  Then\n  ,\n} from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import { Given, Then, When } from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['Then', CUCUMBER], ['When', CUCUMBER]] },
  { text: `import { Then } from '${CUCUMBER}';\nimport { Fact } from '${LIBRARY}';`, binds: [['Then', CUCUMBER], ['Fact', LIBRARY]] },
  { text: `// @ts-expect-error old types\nimport { Then } from '${CUCUMBER}';\nimport { Fact } from '${LIBRARY}';\nimport { z } from 'zod';`, binds: [['Then', CUCUMBER], ['Fact', LIBRARY], ['z', 'zod']] },
  { text: `import { type World, Given as Soit, /* checks */ Then } from '${CUCUMBER}';`, binds: [['World', CUCUMBER], ['Soit', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import {\n  // sets the stage\n  Given,\n  When, // acts\n  Then\n} from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['When', CUCUMBER], ['Then', CUCUMBER]] },
  { text: `import {\n  // sets the stage\n  Given,\n  When, // acts\n  Then, // checks\n} from '${CUCUMBER}';`, binds: [['Given', CUCUMBER], ['When', CUCUMBER], ['Then', CUCUMBER]] },
  { text: '', binds: [] },
];

/** What follows the imports: code, with what could be taken for an import inside it. */
const BODIES = ['', "\nGiven('a customer', step);\n", "\nconst tpl = `\nimport { Given } from 'tpl';\n`;\n", "\n/*\nimport { When } from '@cucumber/cucumber';\n*/\nconst meta = import.meta.url;\n"];

const ASKS: readonly (readonly [name: string, module: string])[] = [['Then', LIBRARY], ['Given', LIBRARY], ['When', LIBRARY], ['Given', CUCUMBER], ['Fact', LIBRARY], ['z', 'zod'], ['b', './b'], ['within', '@semantic-cucumber/system']];

function parseErrorsOf(text: string): number {
  const file = ts.createSourceFile('steps.ts', text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  return (file as unknown as { parseDiagnostics: readonly unknown[] }).parseDiagnostics.length;
}

/** What each import binds, read by the parser in a file that parses: the local name, what it imports when renamed, a type or a value. */
function bindingsOf(text: string): string[] {
  const file = ts.createSourceFile('steps.ts', text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  return file.statements.filter(ts.isImportDeclaration).flatMap((declaration) => {
    const module = (declaration.moduleSpecifier as ts.StringLiteral).text;
    const clause = declaration.importClause;
    const named =
      clause?.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings)
        ? clause.namedBindings.elements.map((element) => `${element.isTypeOnly || clause.isTypeOnly ? 'type ' : ''}${element.propertyName === undefined ? '' : `${element.propertyName.text} as `}${element.name.text}`)
        : [];
    return [...(clause?.name === undefined ? [] : [clause.name.text]), ...named].map((name) => `${name} from ${module}`);
  });
}

/** Each comment that excuses the line under it, with the module that line imports: parted from it, the comment excuses another line. */
function excusedLinesOf(text: string): string[] {
  const lines = text.split(/\r?\n/);
  return lines.flatMap((line, index) => (/^\s*\/\/ (?:@ts-expect-error|@ts-ignore|eslint-disable-next-line)/.test(line) ? [`${line.trim()} ⏎ ${/from ['"]([^'"]+)['"]/.exec(lines[index + 1] ?? '')?.[1] ?? lines[index + 1]}`] : []));
}

/**
 * The comments of the names that stay, in an import that writes each name on a line of its own: nothing asks to touch
 * those lines when another name leaves.
 */
function commentsThatStay(whole: Whole, leaving: string): string[] {
  const lines = whole.text.split('\n');
  const eachOnItsLine = lines.length > 2 && lines.slice(1, -1).every((line) => /^\s*(?:\/\/.*|\w+,?\s*(?:\/\/.*)?)$/.test(line));
  if (!eachOnItsLine) return [];
  return lines.filter((line) => !new RegExp(`\\b${leaving}\\b`).test(line)).flatMap((line) => /\/\/.*$/.exec(line)?.[0] ?? []);
}

/** The bindings of the file once the name is imported: the same, the name added, or moved from Cucumber to the library. */
function expectedAfter(bindings: readonly string[], [name, module]: readonly [string, string]): string[] {
  const kept = bindings.filter((binding) => !(module === LIBRARY && binding === `${name} from ${CUCUMBER}`));
  return kept.includes(`${name} from ${module}`) ? kept : [...kept, `${name} from ${module}`];
}

describe('a name imported into any file its author is writing', () => {
  it('leaves a file that parsed parsing, binds the name once, and changes no other binding', () => {
    const damaged: string[] = [];
    for (const opening of OPENINGS) for (const whole of WHOLE) for (const body of BODIES) for (const ask of ASKS) for (const lineEnd of ['\n', '\r\n']) {
      const source = `${opening}${whole.text}${whole.text === '' ? '' : '\n'}${body}`.replace(/\n/g, lineEnd);
      if (parseErrorsOf(source) > 0) continue;
      const written = addImport(source, ask[0], ask[1]);
      const leaves = ask[1] === LIBRARY && whole.binds.some(([name, module]) => name === ask[0] && module === CUCUMBER);
      const excusedStill = excusedLinesOf(source).filter((excused) => !(leaves && excused.includes(CUCUMBER)));
      const reason =
        parseErrorsOf(written) > 0
          ? 'no longer parses'
          : JSON.stringify([...bindingsOf(written)].sort()) !== JSON.stringify(expectedAfter(bindingsOf(source), ask).sort())
            ? 'binds other names'
            : addImport(written, ask[0], ask[1]) !== written
              ? 'adds again at the second call'
              : !written.endsWith(body.replace(/\n/g, lineEnd))
                ? 'changes the code under the imports'
                : !written.startsWith(opening.trimEnd())
                  ? 'moves what stands first in the file'
                  : excusedStill.some((excused) => !excusedLinesOf(written).includes(excused))
                    ? 'parts a comment from the line it excuses'
                    : commentsThatStay(whole, ask[0]).some((comment) => !written.includes(comment))
                      ? 'loses the comment of a name that stays'
                      : undefined;
      if (reason !== undefined) damaged.push(`${reason}: ask ${ask.join(' from ')} in ${JSON.stringify(source)} → ${JSON.stringify(written)}`);
    }

    expect(damaged.slice(0, 5)).toEqual([]);
  });

  it('reads the imports written whole whatever is being typed above or under them', () => {
    const damaged: string[] = [];
    for (const typed of BEING_TYPED) for (const whole of WHOLE) for (const above of [true, false]) for (const body of BODIES.slice(0, 2)) for (const ask of ASKS) {
      if (whole.text === '') continue;
      const source = above ? `${typed}\n${whole.text}\n${body}` : `${whole.text}\n${typed}\n${body}`;
      const written = addImport(source, ask[0], ask[1]);
      const alreadyBound = whole.binds.some(([name, module]) => name === ask[0] && module === ask[1]);
      const reason =
        alreadyBound && written !== source
          ? 'binds again a name an import written whole binds'
          : parseErrorsOf(written) > parseErrorsOf(source)
            ? 'adds errors'
            : !written.includes(typed)
              ? 'rewrites what is being typed'
              : addImport(written, ask[0], ask[1]) !== written
                ? 'adds again at the second call'
                : undefined;
      if (reason !== undefined) damaged.push(`${reason}: ask ${ask.join(' from ')} in ${JSON.stringify(source)} → ${JSON.stringify(written)}`);
    }

    expect(damaged.slice(0, 5)).toEqual([]);
  });

  it('leaves what is being typed after an import on its line, whatever it does to that import', () => {
    const damaged: string[] = [];
    for (const typed of BEING_TYPED) for (const whole of WHOLE) for (const body of BODIES.slice(0, 2)) for (const ask of ASKS) {
      if (whole.text === '' || !whole.text.endsWith(';')) continue;
      const source = `${whole.text} ${typed}\n${body}`;
      const written = addImport(source, ask[0], ask[1]);
      const reason = !written.includes(typed) ? 'rewrites what is being typed' : parseErrorsOf(written) > parseErrorsOf(source) ? 'adds errors' : addImport(written, ask[0], ask[1]) !== written ? 'adds again at the second call' : undefined;
      if (reason !== undefined) damaged.push(`${reason}: ask ${ask.join(' from ')} in ${JSON.stringify(source)} → ${JSON.stringify(written)}`);
    }

    expect(damaged.slice(0, 5)).toEqual([]);
  });
});
