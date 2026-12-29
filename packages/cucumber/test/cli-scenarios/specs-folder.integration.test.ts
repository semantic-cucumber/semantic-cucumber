import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { everythingPrinted } from './processes';
import { SCENARIO_TIMEOUT_MS, run, semanticCucumber } from './run-environment-project';
import { cucumberSuite } from './project-templates';
import { ScratchProject, type ProjectFiles } from './scratch-project';

const OWN_CONFIGURATION = `export default { paths: ['specs/**/*.feature'], import: ['steps/**/*.ts'] };
`;

// Cucumber looks in features/ by default, but nothing obliges a suite to: its configuration says where its scenarios are.
function suiteInSpecs(): ProjectFiles {
  const { 'features/ordering/place-order.feature': feature, ...others } = cucumberSuite("NODE_OPTIONS='--import tsx' cucumber-js");
  return { ...others, 'specs/ordering/place-order.feature': feature ?? '', 'cucumber.mjs': OWN_CONFIGURATION, 'semantic-cucumber.json': '{}\n' };
}

class SuitesInSpecs {
  private readonly projects: ScratchProject[] = [];

  project(): ScratchProject {
    const project = ScratchProject.create('specs-folder', suiteInSpecs());
    this.projects.push(project);
    return project;
  }

  removeAll(): void {
    for (const project of this.projects.splice(0)) project.remove();
  }
}

describe('a suite whose scenarios live in specs/, as its own Cucumber configuration says', () => {
  const runs = new SuitesInSpecs();
  afterAll(() => runs.removeAll());

  it(
    'is played by run',
    async () => {
      const project = runs.project();

      const outcome = await run(project);

      expect(everythingPrinted(outcome)).not.toContain('features');
      expect(outcome.exitCode).toBe(0);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'is analysed by check',
    async () => {
      const project = runs.project();

      const outcome = await semanticCucumber(project, ['check']);

      expect(everythingPrinted(outcome)).toContain('Checked 1 .feature file');
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('init in front of a suite whose scenarios live in specs/', () => {
  const runs = new SuitesInSpecs();
  let initialised: Awaited<ReturnType<typeof semanticCucumber>>;
  let project: ScratchProject;

  beforeAll(async () => {
    project = runs.project();
    initialised = await semanticCucumber(project, ['init', '--name', 'Shop']);
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => runs.removeAll());

  it('hooks into it without being told where it is', () => {
    expect(everythingPrinted(initialised)).toContain('Existing suite in .:');
    expect(everythingPrinted(initialised)).toContain('steps: steps');
    expect(initialised.exitCode).toBe(0);
  });

  it(
    'leaves a suite run still plays',
    async () => {
      const outcome = await run(project);

      expect(outcome.exitCode).toBe(0);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('run, where the scenarios are', () => {
  const runs = new SuitesInSpecs();
  afterAll(() => runs.removeAll());

  // run --features used to be read for the report alone, while Cucumber played features/ all the same.
  for (const option of ['--features', '--steps']) {
    it(
      `refuses ${option}: the suite's Cucumber configuration says where its scenarios are`,
      async () => {
        const project = runs.project();

        const outcome = await semanticCucumber(project, ['run', option, 'specs']);

        expect(outcome.exitCode).toBe(2);
        expect(everythingPrinted(outcome)).toContain(`${option} is not an option of run.`);
      },
      SCENARIO_TIMEOUT_MS,
    );
  }
});
