import { describe, expect, it } from 'vitest';
import { CurrentStepHolder } from '../../../src/runtime/steps/current-step';
import { StepCatalogue } from '../../../src/runtime/steps/step-catalogue';
import { createStepDefinitions, type DefineStep } from '../../../src/runtime/steps/step-definitions';
import { UsageLog } from '../../../src/runtime/steps/usage-log';

/** A fake Cucumber that only records what it was handed. */
function fakeCucumber() {
  const calls: { keyword: string; args: unknown[] }[] = [];
  const spy = (keyword: string): DefineStep =>
    ((...args: unknown[]) => {
      calls.push({ keyword, args });
    }) as DefineStep;

  return {
    calls,
    given: spy('Given'),
    when: spy('When'),
    then: spy('Then'),
  };
}

/** Inert while diagnostics are off. */
function inertDependencies() {
  return { usage: new UsageLog(), currentStep: new CurrentStepHolder() };
}

describe('createStepDefinitions', () => {
  it('records the narrative role the keyword carries', () => {
    const catalogue = new StepCatalogue();
    const cucumber = fakeCucumber();
    const { Given, When, Then } = createStepDefinitions({ catalogue, ...inertDependencies(), ...cucumber });

    (Given as (...a: unknown[]) => void)('an order exists', () => {});
    (When as (...a: unknown[]) => void)('the user deletes it', () => {});
    (Then as (...a: unknown[]) => void)('it is gone', () => {});

    expect(catalogue.entries()).toEqual([
      { pattern: 'an order exists', role: 'context' },
      { pattern: 'the user deletes it', role: 'action' },
      { pattern: 'it is gone', role: 'outcome' },
    ]);
  });

  it('passes the expression and the options to Cucumber unchanged', () => {
    const cucumber = fakeCucumber();
    const { Given } = createStepDefinitions({ catalogue: new StepCatalogue(), ...inertDependencies(), ...cucumber });
    const options = { timeout: 5000 };

    (Given as (...a: unknown[]) => void)('an order exists', options, () => {});

    const [call] = cucumber.calls;
    expect(call?.args[0]).toBe('an order exists');
    expect(call?.args[1]).toBe(options);
  });

  // Cucumber reads fn.length to tell a synchronous step, a promise or a callback: a variadic wrapper would have arity
  // zero, and Cucumber would refuse every step of the project.
  it('preserves the arity of the wrapped code', () => {
    const cucumber = fakeCucumber();
    const { Given } = createStepDefinitions({ catalogue: new StepCatalogue(), ...inertDependencies(), ...cucumber });

    (Given as (...a: unknown[]) => void)('an order named {string}', (_name: string) => {});

    const wrapper = cucumber.calls[0]?.args[1] as (...a: unknown[]) => unknown;
    expect(wrapper.length).toBe(1);
  });

  it('calls the original code with the same this and the same arguments', () => {
    const cucumber = fakeCucumber();
    const { Given } = createStepDefinitions({ catalogue: new StepCatalogue(), ...inertDependencies(), ...cucumber });
    const world = { world: true };
    let received: { self: unknown; args: unknown[] } | undefined;

    (Given as (...a: unknown[]) => void)('an order named {string}', function (this: unknown, ...args: unknown[]) {
      received = { self: this, args };
      return 'valeur de retour';
    });

    const wrapper = cucumber.calls[0]?.args[1] as (this: unknown, ...a: unknown[]) => unknown;
    const returned = wrapper.call(world, 'Bordeaux');

    expect(received).toEqual({ self: world, args: ['Bordeaux'] });
    expect(returned).toBe('valeur de retour');
  });

  it('records no usage while diagnostics are off', () => {
    const cucumber = fakeCucumber();
    const dependencies = inertDependencies();
    const { Given } = createStepDefinitions({ catalogue: new StepCatalogue(), ...dependencies, ...cucumber });

    (Given as (...a: unknown[]) => void)('an order exists', () => {});
    (cucumber.calls[0]?.args[1] as () => void)();

    expect(dependencies.usage.entries()).toEqual([]);
  });

  it('tells the roles apart for the same expression', () => {
    const catalogue = new StepCatalogue();
    const cucumber = fakeCucumber();
    const { Given, Then } = createStepDefinitions({ catalogue, ...inertDependencies(), ...cucumber });

    (Given as (...a: unknown[]) => void)('{word} is completed', () => {});
    (Then as (...a: unknown[]) => void)('{word} is completed', () => {});

    expect(catalogue.rolesOf('{word} is completed')).toEqual(['context', 'outcome']);
  });

  it('accepts a regular expression', () => {
    const catalogue = new StepCatalogue();
    const cucumber = fakeCucumber();
    const { When } = createStepDefinitions({ catalogue, ...inertDependencies(), ...cucumber });

    (When as (...a: unknown[]) => void)(/^the user deletes (.*)$/, () => {});

    expect(catalogue.rolesOf(/^the user deletes (.*)$/)).toEqual(['action']);
  });

  it('delegates a malformed call without recording anything', () => {
    const catalogue = new StepCatalogue();
    const cucumber = fakeCucumber();
    const { Given } = createStepDefinitions({ catalogue, ...inertDependencies(), ...cucumber });

    // Cucumber will throw its own error, more precise than ours.
    (Given as (...a: unknown[]) => void)(undefined, () => {});

    expect(catalogue.entries()).toEqual([]);
    expect(cucumber.calls).toHaveLength(1);
  });
});
