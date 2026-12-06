import { describe, expect, it } from 'vitest';
import {
  applyProcessVariables,
  runProcessVariables,
  type ProcessVariablesFacts,
} from '../../../../../src/entry-points/cli/run/play/process-variables';
import { STACK_ENVIRONMENT_VARIABLE } from '../../../../../src/configuration/project/run-stacks';

const facts = (overrides: Partial<ProcessVariablesFacts> = {}): ProcessVariablesFacts => ({
  exported: {},
  declared: {},
  composeNamesItself: false,
  composeProjectName: 'shop-tests',
  ...overrides,
});

const postgres = {
  names: ['postgres'],
  label: 'postgres',
  vars: { DB: 'postgres' },
};

describe('the variables a run sets in its process', () => {
  it('names the Compose project when neither the shell nor the compose file names it', () => {
    const variables = runProcessVariables(facts());

    expect(variables.set['COMPOSE_PROJECT_NAME']).toBe('shop-tests');
  });

  it('leaves the name to a compose file that names itself, and clears one a previous run set', () => {
    const variables = runProcessVariables(facts({ composeNamesItself: true }));

    expect(variables.set).not.toHaveProperty('COMPOSE_PROJECT_NAME');
    expect(variables.unset).toContain('COMPOSE_PROJECT_NAME');
  });

  it('keeps the Compose project name the shell exported', () => {
    const variables = runProcessVariables(facts({ exported: { COMPOSE_PROJECT_NAME: 'mine' } }));

    expect(variables.set).not.toHaveProperty('COMPOSE_PROJECT_NAME');
    expect(variables.unset).not.toContain('COMPOSE_PROJECT_NAME');
  });

  it('gives the stack the last word, then the shell, then the declared default, and lists the defaults the shell replaced', () => {
    const variables = runProcessVariables(
      facts({
        stack: postgres,
        exported: { DB: 'mysql', GREETING: 'bonjour' },
        declared: { DB: 'sqlite', GREETING: 'hello' },
      }),
    );

    expect(variables.set).toMatchObject({
      DB: 'postgres',
      GREETING: 'bonjour',
    });
    expect(variables.values).toEqual({ DB: 'postgres', GREETING: 'bonjour' });
    expect(variables.overridden).toEqual(['GREETING']);
  });
});

describe('the variables applied to a process environment', () => {
  it('sets what the run sets and removes what it clears', () => {
    const environment: NodeJS.ProcessEnv = {
      [STACK_ENVIRONMENT_VARIABLE]: 'mysql',
      KEPT: 'yes',
    };

    applyProcessVariables(environment, {
      values: { DB: 'postgres' },
      set: { DB: 'postgres' },
      unset: [STACK_ENVIRONMENT_VARIABLE],
      overridden: [],
    });

    expect(environment).toEqual({ DB: 'postgres', KEPT: 'yes' });
  });
});
