import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { everythingPrinted } from './processes';
import { cucumberSuite } from './project-templates';
import { ScratchProject } from './scratch-project';
import { semanticCucumber } from './semantic-cucumber';

const STEPS = 'steps/ordering.steps.ts';

function lineOf(source: string, fragment: string): number {
  return source.split('\n').findIndex((line) => line.includes(fragment)) + 1;
}

describe('attach then detach', () => {
  let project: ScratchProject;

  beforeEach(() => {
    project = ScratchProject.create('attach-detach', cucumberSuite());
  });
  afterEach(() => project.remove());

  it('gives the project back as it was, file for file', async () => {
    const original = project.contents();

    const attached = await semanticCucumber(project, 'attach');
    const whileAttached = project.contents();
    const importsTheLibrary = project.read(STEPS).includes("from '@semantic-cucumber/cucumber'");
    const detached = await semanticCucumber(project, 'detach');

    expect([attached.exitCode, detached.exitCode]).toEqual([0, 0]);
    expect(whileAttached).not.toEqual(original);
    expect(importsTheLibrary).toBe(true);
    expect(project.contents()).toEqual(original);
  });

  it('refuses before writing anything a step that has no Cucumber form, naming its file and line', async () => {
    await semanticCucumber(project, 'attach');
    const enriched = project.read(STEPS).replace('Then(', 'Then.Result(');
    project.write(STEPS, enriched);
    const before = project.contents();

    const outcome = await semanticCucumber(project, 'detach');

    expect(outcome.exitCode).not.toBe(0);
    expect(everythingPrinted(outcome)).toContain(`${STEPS}:${lineOf(enriched, 'Then.Result(')}`);
    expect(project.contents()).toEqual(before);
  });
});
