import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../../src/model/check';
import { diskSources, editorSources } from '../../../src/analysis/sources/project-sources';
import { canSymlink } from '../../fixtures/symlinks';

let root: string;

function project(files: Record<string, string>): void {
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
}

const at = (relative: string) => path.join(root, relative);

const FEATURE = `Feature: Order

  Scenario: Delete
    Given an order exists
`;

const STEPS = `import { Given } from '@cucumber/cucumber';

Given('an order exists', () => {});
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-sources-'));
  project({ 'features/order.feature': FEATURE, 'steps/order.steps.ts': STEPS });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const unmatchedTexts = (sources = diskSources) => check({ root, sources }).unmatched.map(({ occurrence }) => occurrence.text);

describe('the analysis of an editor’s text', () => {
  it('reads the disk when no document is open', () => {
    expect(unmatchedTexts()).toEqual([]);
  });

  it('reads a feature as the editor shows it, before it is saved', () => {
    const sources = editorSources(diskSources, new Map([[at('features/order.feature'), `${FEATURE}    And nothing matches\n`]]));

    expect(unmatchedTexts(sources)).toEqual(['nothing matches']);
  });

  it('reads a step file as the editor shows it, before it is saved', () => {
    const sources = editorSources(
      diskSources,
      new Map([
        [at('features/order.feature'), `${FEATURE}    And nothing matches\n`],
        [at('steps/order.steps.ts'), `${STEPS}Given('nothing matches', () => {});\n`],
      ]),
    );

    expect(unmatchedTexts(sources)).toEqual([]);
  });

  it('analyses a document never saved, as if it were on the disk', () => {
    const sources = editorSources(diskSources, new Map([[at('features/draft.feature'), 'Feature: Draft\n\n  Scenario: New\n    Given a draft step\n']]));

    expect(check({ root, sources }).featureFiles).toBe(2);
    expect(unmatchedTexts(sources)).toEqual(['a draft step']);
  });
});

describe('the sources of an editor', () => {
  it('lists the documents never saved among the files of their directory, in order', () => {
    const sources = editorSources(diskSources, new Map([[at('features/a.feature'), 'Feature: A\n']]));

    expect(sources.list(at('features'), (name) => name.endsWith('.feature'))).toEqual([at('features/a.feature'), at('features/order.feature')]);
  });

  it('knows a document never saved is a file, and leaves the disk to say the rest', () => {
    const sources = editorSources(diskSources, new Map([[at('steps/new.ts'), '']]));

    expect([sources.isFile(at('steps/new.ts')), sources.isFile(at('steps/order.steps.ts')), sources.isFile(at('steps/none.ts'))]).toEqual([true, true, false]);
  });

  it('leaves out a document outside the directory listed', () => {
    const sources = editorSources(diskSources, new Map([[path.join(os.tmpdir(), 'elsewhere.feature'), 'Feature: E\n']]));

    expect(sources.list(at('features'), (name) => name.endsWith('.feature'))).toEqual([at('features/order.feature')]);
  });
});

describe('the analysis of a suite shared through links', () => {
  it.skipIf(!canSymlink)('reads the features and the steps a link brings, as Cucumber plays them', () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-shared-'));
    try {
      fs.mkdirSync(path.join(shared, 'features'));
      fs.writeFileSync(path.join(shared, 'features/linked.feature'), FEATURE.replace('an order exists', 'a linked order exists'));
      fs.writeFileSync(path.join(shared, 'linked.steps.ts'), STEPS.replace('an order exists', 'a linked order exists'));
      fs.symlinkSync(path.join(shared, 'features'), at('features/linked'));
      fs.symlinkSync(path.join(shared, 'linked.steps.ts'), at('steps/linked.steps.ts'));

      const result = check({ root, sources: diskSources });

      expect(result.featureFiles).toBe(2);
      expect(result.unmatched).toEqual([]);
    } finally {
      fs.rmSync(shared, { recursive: true, force: true });
    }
  });
});
