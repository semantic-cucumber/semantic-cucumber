import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { indentOfSource, indentOfTypeScriptIn } from '../../../src/authoring/source/source-indent';
import { projectWith } from '../../entry-points/cli/generate/fixtures';

describe('indentOfSource', () => {
  it('reads the indentation of the first indented line, JSDoc continuation lines aside', () => {
    expect(indentOfSource('/**\n * A comment.\n */\nexport const a = {\n    b: 1,\n};\n')).toBe('    ');
    expect(indentOfSource('if (a) {\n\treturn;\n}\n')).toBe('\t');
  });

  it('says nothing of a source without an indented line', () => {
    expect(indentOfSource("export const a = 1;\n")).toBeUndefined();
  });
});

describe('indentOfTypeScriptIn', () => {
  it('takes the first TypeScript file that shows an indentation, subfolders included', () => {
    const root = projectWith({
      'steps/a.steps.ts': "export const a = 1;\n",
      'steps/b/b.steps.ts': 'export const b = {\n    c: 1,\n};\n',
      'steps/c.d.ts': 'declare const c: {\n  d: 1;\n};\n',
    });

    expect(indentOfTypeScriptIn(path.join(root, 'steps'))).toBe('    ');
  });

  it('ignores node_modules and says nothing of a missing folder', () => {
    const root = projectWith({ 'node_modules/x/index.ts': 'export const x = {\n  y: 1,\n};\n' });
    fs.mkdirSync(path.join(root, 'empty'));

    expect(indentOfTypeScriptIn(root)).toBeUndefined();
    expect(indentOfTypeScriptIn(path.join(root, 'missing'))).toBeUndefined();
  });
});
