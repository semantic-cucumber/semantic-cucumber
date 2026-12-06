import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-infra-shape-'));
  const files = {
    'features/shop/browse.feature': 'Feature: Shop\n\n  Scenario: Browse\n    Given the shop is open\n',
    'semantics/init.ts': "import { initSemantics } from '@semantic-cucumber/cucumber';\nimport { front } from '@semantic-cucumber/playwright';\n\nconst infra = front({ baseUrl: 'http://localhost:4200' });\n\ninitSemantics({ infra });\n",
  };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the shape of the project the analysis reads', () => {
  it('is the infra its init.ts builds, a front known before any page is declared', () => {
    expect(check({ root }).infraShape).toBe('front');
  });
});
