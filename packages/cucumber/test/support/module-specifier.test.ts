import { describe, expect, it } from 'vitest';
import {
  CUCUMBER_MODULE,
  SEMANTIC_CUCUMBER_MODULE,
  referencesModule,
  rewriteModuleSpecifier,
} from '../../src/support/module-specifier';

const rewrite = (source: string) =>
  rewriteModuleSpecifier(source, CUCUMBER_MODULE, SEMANTIC_CUCUMBER_MODULE);

describe('rewriteModuleSpecifier', () => {
  it.each([
    ["import { Given } from '@cucumber/cucumber';", "import { Given } from '@semantic-cucumber/cucumber';"],
    ['import { Given } from "@cucumber/cucumber";', 'import { Given } from "@semantic-cucumber/cucumber";'],
    ["import type { IWorld } from '@cucumber/cucumber';", "import type { IWorld } from '@semantic-cucumber/cucumber';"],
    ["import * as cucumber from '@cucumber/cucumber';", "import * as cucumber from '@semantic-cucumber/cucumber';"],
    ["import '@cucumber/cucumber';", "import '@semantic-cucumber/cucumber';"],
    ["const { Given } = require('@cucumber/cucumber');", "const { Given } = require('@semantic-cucumber/cucumber');"],
    ["await import('@cucumber/cucumber');", "await import('@semantic-cucumber/cucumber');"],
    ["export { Given } from '@cucumber/cucumber';", "export { Given } from '@semantic-cucumber/cucumber';"],
  ])('rewrites %s', (source, expected) => {
    expect(rewrite(source).content).toBe(expected);
  });

  it('counts the occurrences', () => {
    const source = [
      "import { Given } from '@cucumber/cucumber';",
      "import type { IWorld } from '@cucumber/cucumber';",
    ].join('\n');

    expect(rewrite(source).occurrences).toBe(2);
  });

  it('leaves the same text alone outside a specifier position', () => {
    const source = [
      '// migré depuis @cucumber/cucumber',
      "const documentation = 'voir @cucumber/cucumber';",
    ].join('\n');

    expect(rewrite(source)).toEqual({ content: source, occurrences: 0 });
  });

  it('leaves alone a subpath, which the facade does not re-export', () => {
    const source = "import { IRunEnvironment } from '@cucumber/cucumber/api';";

    expect(rewrite(source)).toEqual({ content: source, occurrences: 0 });
  });

  it('leaves a file without reference intact', () => {
    const source = "export const answer = 42;\n";

    expect(rewrite(source)).toEqual({ content: source, occurrences: 0 });
  });

  it('is idempotent', () => {
    const once = rewrite("import { Given } from '@cucumber/cucumber';");
    const twice = rewrite(once.content);

    expect(twice).toEqual({ content: once.content, occurrences: 0 });
  });

  it('makes the round trip unchanged', () => {
    const source = "import { Given, When } from '@cucumber/cucumber';\nimport fs from 'node:fs';\n";

    const forward = rewrite(source);
    const back = rewriteModuleSpecifier(
      forward.content,
      SEMANTIC_CUCUMBER_MODULE,
      CUCUMBER_MODULE,
    );

    expect(back.content).toBe(source);
  });
});

describe('referencesModule', () => {
  it('recognizes a reference', () => {
    expect(referencesModule("import { Given } from '@cucumber/cucumber';", CUCUMBER_MODULE)).toBe(true);
  });

  it('ignores a mention in a comment', () => {
    expect(referencesModule('// @cucumber/cucumber', CUCUMBER_MODULE)).toBe(false);
  });
});
