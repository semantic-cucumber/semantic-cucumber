import { afterAll, describe, expect, it } from 'vitest';
import { forgetInitialisedTutorial, initialisedTutorial } from './initialised-tutorial';
import { EXPLORED_PROJECTS } from './starts';

describe('the tutorial as init leaves it, which the assistant is explored on', () => {
  afterAll(forgetInitialisedTutorial);

  it('is built by init and migrate-expressions from the tutorial, so that a clone of the repository has it', async () => {
    const project = await initialisedTutorial();

    expect(project.has('test/integration/semantics/init.ts')).toBe(true);
    expect(project.read('test/integration/steps/orders.steps.ts')).toContain("from '@semantic-cucumber/cucumber'");
    expect(EXPLORED_PROJECTS.find((explored) => explored.name === 'initialised')?.directory).toBe(project.root);
  }, 120_000);
});
