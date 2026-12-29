import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';
import { main } from '../../src/entry-points/cli/main';

let root: string;

const FEATURE = 'Feature: Catalog\n\n  Scenario: Browse\n    Given the mug is on sale\n    And the cup is on sale\n';

const STEPS = `import { Given } from '@semantic-cucumber/cucumber';

function serveProduct(api, sku) {
  api.readProduct.succeedsWith(200, { sku });
}

Given.Fact('the mug is on sale', catalog, () => serveProduct(catalog, 'mug'));

Given.Fact('the cup is on sale', catalog, () => serveProduct(systems.of('catalog'), 'cup'));
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-unread-helper-mocks-'));
  const files = { 'features/catalog/browse.feature': FEATURE, 'steps/catalog.steps.ts': STEPS };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the mocks of a helper the analysis cannot follow to a system', () => {
  it('names the step, the helper, its parameter and what the call passes, and none the call lets it follow', () => {
    expect(check({ root }).unreadHelperMocks).toEqual([
      { file: 'steps/catalog.steps.ts', line: 9, helper: 'serveProduct', parameter: 'api', argument: "systems.of('catalog')" },
    ]);
  });

  it('says so in the check, without failing it', () => {
    const lines: string[] = [];
    const io = { out: (line: string) => lines.push(line), err: () => undefined };

    main(['check', '--root', root], io);

    expect(lines.join('\n')).toContain("steps/catalog.steps.ts:9   serveProduct(api): systems.of('catalog')");
  });
});
