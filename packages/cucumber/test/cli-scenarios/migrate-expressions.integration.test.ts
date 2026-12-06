import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { REGULAR_EXPRESSION_STEPS, suiteWithRegularExpressions } from './project-templates';
import { ScratchProject } from './scratch-project';
import { semanticCucumber } from './semantic-cucumber';

const STEPS = 'steps/cart.steps.ts';

describe('migrate-expressions, outside a terminal', () => {
  let project: ScratchProject;

  beforeEach(() => {
    project = ScratchProject.create('migrate-expressions', suiteWithRegularExpressions());
  });
  afterEach(() => project.remove());

  it('shows each rewrite with --dry-run, and writes nothing', async () => {
    const outcome = await semanticCucumber(project, 'migrate-expressions', '--dry-run');

    expect(outcome.stdout).toContain('I have {int} item(s) in my cart');
    expect(outcome.stdout).toContain('I search for {string}');
    expect(project.read(STEPS)).toBe(REGULAR_EXPRESSION_STEPS);
  });

  it('writes nothing without --yes, and exits with 1', async () => {
    const outcome = await semanticCucumber(project, 'migrate-expressions');

    expect(outcome.exitCode).toBe(1);
    expect(project.read(STEPS)).toBe(REGULAR_EXPRESSION_STEPS);
  });

  it('rewrites the anchored expressions with --yes, and leaves the one an expression would change', async () => {
    const outcome = await semanticCucumber(project, 'migrate-expressions', '--yes');

    expect(outcome.exitCode).toBe(0);
    const rewritten = project.read(STEPS);
    expect(rewritten).toMatch(/Given\((['"`])I have \{int\} item\(s\) in my cart\1/);
    expect(rewritten).toMatch(/When\((['"`])I search for \{string\}\1/);
    expect(rewritten).toContain('Then(/the total is (\\d+)/');
  });
});
