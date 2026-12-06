import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyMigration, planMigration } from '../../../../src/entry-points/cli/codemod/migration';

let root: string;

/** On disk: the migration writes, it needs real files. */
function projet(files: Record<string, string>): void {
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
}

const read = (relative: string) => fs.readFileSync(path.join(root, relative), 'utf8');

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('planMigration', () => {
  it('lists the files concerned without writing anything', () => {
    const source = "import { Given } from '@cucumber/cucumber';\n";
    projet({
      'package.json': '{\n  "devDependencies": {\n    "@cucumber/cucumber": "^11.0.0"\n  }\n}\n',
      'features/steps.ts': source,
      'src/app.ts': 'export const answer = 42;\n',
    });

    const plan = planMigration('attach', { root });

    expect(plan.files).toEqual([{ file: 'features/steps.ts', occurrences: 1 }]);
    expect(plan.manifestChanged).toBe(true);
    expect(read('features/steps.ts')).toBe(source);
  });
});

describe('applyMigration', () => {
  it('rewrites the imports and adds the dependency', () => {
    projet({
      'package.json': '{\n  "devDependencies": {\n    "@cucumber/cucumber": "^11.0.0"\n  }\n}\n',
      'features/steps.ts': "import { Given } from '@cucumber/cucumber';\n",
    });

    applyMigration('attach', { root, version: '^1.0.0' });

    expect(read('features/steps.ts')).toContain("from '@semantic-cucumber/cucumber'");
    expect(JSON.parse(read('package.json')).devDependencies['@semantic-cucumber/cucumber']).toBe(
      '^1.0.0',
    );
  });

  it('does not walk into node_modules', () => {
    projet({
      'node_modules/paquet/index.js': "require('@cucumber/cucumber');\n",
      'features/steps.ts': "import { Given } from '@cucumber/cucumber';\n",
    });

    const plan = applyMigration('attach', { root });

    expect(plan.files.map((f) => f.file)).toEqual(['features/steps.ts']);
  });

  it('is idempotent', () => {
    projet({
      'package.json': '{\n  "devDependencies": {\n    "@cucumber/cucumber": "^11.0.0"\n  }\n}\n',
      'features/steps.ts': "import { Given } from '@cucumber/cucumber';\n",
    });

    applyMigration('attach', { root });
    const second = applyMigration('attach', { root });

    expect(second.files).toEqual([]);
    expect(second.manifestChanged).toBe(false);
  });

  it('restores the original state after a round trip', () => {
    const steps = "import { Given, When } from '@cucumber/cucumber';\nGiven('a step', () => {});\n";
    const manifest = '{\n  "devDependencies": {\n    "@cucumber/cucumber": "^11.0.0"\n  }\n}\n';
    projet({ 'package.json': manifest, 'features/steps.ts': steps });

    applyMigration('attach', { root, version: '^1.0.0' });
    applyMigration('detach', { root });

    expect(read('features/steps.ts')).toBe(steps);
    expect(read('package.json')).toBe(manifest);
  });

  it('works without package.json', () => {
    projet({ 'features/steps.ts': "import { Given } from '@cucumber/cucumber';\n" });

    const plan = applyMigration('attach', { root });

    expect(plan.manifestChanged).toBe(false);
    expect(read('features/steps.ts')).toContain('@semantic-cucumber/cucumber');
  });
});
