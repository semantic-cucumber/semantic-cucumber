import { describe, expect, it } from 'vitest';
import { describeCommandChange } from '../../../../../src/entry-points/cli/generate/existing/command-change';

describe('a changed command, as init --existing shows it', () => {
  it('shows only what a shell command gained, a quoted argument kept whole', () => {
    const before = 'npx cucumber-js test/integration/features/ --require test/integration/steps/**/*.ts --require-module ts-node/register';
    const after = "npx cucumber-js test/integration/features/ --require 'test/integration/semantics/**/*.ts' --require test/integration/steps/**/*.ts --require-module ts-node/register";

    expect(describeCommandChange(before, after)).toEqual(["+ --require 'test/integration/semantics/**/*.ts'"]);
  });

  it('names the npm script the command belongs to', () => {
    const before = 'mkdir -p reports && cucumber-js test/integration/features/ --require test/integration/steps/';
    const after = "mkdir -p reports && cucumber-js test/integration/features/ --require 'test/integration/semantics/**/*.ts' --require test/integration/steps/";

    expect(describeCommandChange(before, after, 'test:integration:ci')).toEqual(['test:integration:ci', "  + --require 'test/integration/semantics/**/*.ts'"]);
  });

  it('does not count a glob newly quoted as a change', () => {
    expect(describeCommandChange('cucumber-js --require test/steps/**/*.ts', "cucumber-js --require 'test/semantics/**/*.ts' --require 'test/steps/**/*.ts'")).toEqual([
      "+ --require 'test/semantics/**/*.ts'",
    ]);
  });

  it('says what was removed too', () => {
    expect(describeCommandChange('cucumber-js --format progress --require steps', 'cucumber-js --require steps --format summary')).toEqual([
      '- --format progress',
      '+ --format summary',
    ]);
  });

  it('shows a new script whole, cut when it runs long', () => {
    const added = `npm run test:integration:ci -- --tags @semantic --format-options '{"run":"reports/semantic/semantic-exec.json"}' ${'x'.repeat(80)}`;

    const [name, shown = ''] = describeCommandChange('', added, 'test:integration:semantic');

    expect(name).toBe('test:integration:semantic');
    expect(shown.startsWith('  + npm run test:integration:ci -- --tags @semantic')).toBe(true);
    expect(shown.endsWith('…')).toBe(true);
  });
});
