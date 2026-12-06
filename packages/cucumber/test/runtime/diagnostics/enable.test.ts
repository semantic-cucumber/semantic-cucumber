import { describe, expect, it } from 'vitest';
import { CurrentStepHolder } from '../../../src/runtime/steps/current-step';
import { installDiagnostics, type StepHookParameter } from '../../../src/runtime/diagnostics/enable';
import { UsageLog } from '../../../src/runtime/steps/usage-log';
import { CATALOGS, createTranslator } from '../../../src/i18n';

const fr = createTranslator(CATALOGS.fr, 'fr');

/** A fake Cucumber that keeps the handlers so the test fires them by hand. */
function harness() {
  const hooks: { beforeStep?: (p: StepHookParameter) => void; afterAll?: () => void } = {};
  const written: string[] = [];

  const deps = {
    usage: new UsageLog(),
    currentStep: new CurrentStepHolder(),
    beforeStep: (h: (p: StepHookParameter) => void) => {
      hooks.beforeStep = h;
    },
    afterAll: (h: () => void) => {
      hooks.afterAll = h;
    },
    write: (text: string) => written.push(text),
    colour: false,
    translate: fr,
  };

  return { deps, hooks, written };
}

describe('installDiagnostics', () => {
  it('sets the current step from the hook', () => {
    const { deps, hooks } = harness();
    installDiagnostics(deps);

    hooks.beforeStep?.({
      pickle: { name: 'Cancel an order' },
      pickleStep: { text: 'an order named "O-1" exists', type: 'Context' },
      gherkinDocument: { uri: 'features/order.feature' },
    });

    expect(deps.currentStep.get()).toEqual({
      role: 'context',
      text: 'an order named "O-1" exists',
      scenario: 'Cancel an order',
      feature: 'features/order.feature',
    });
  });

  it('survives an incomplete hook', () => {
    const { deps, hooks } = harness();
    installDiagnostics(deps);

    hooks.beforeStep?.({});

    expect(deps.currentStep.get()).toEqual({
      role: undefined,
      text: '',
      scenario: '',
      feature: '',
    });
  });

  it('confirms it looked when there is no mismatch', () => {
    const { deps, hooks, written } = harness();
    installDiagnostics(deps);
    deps.usage.record({
      pattern: 'an order exists',
      declared: 'context',
      used: 'context',
      text: 'an order exists',
      scenario: 'S',
      feature: 'f.feature',
    });

    hooks.afterAll?.();

    const block = written.join('');
    expect(block).toContain('1 step observée');
    expect(block).toContain('aucune incohérence');
  });

  it('writes the block when a mismatch exists', () => {
    const { deps, hooks, written } = harness();
    installDiagnostics(deps);
    deps.usage.record({
      pattern: 'an order exists',
      declared: 'context',
      used: 'outcome',
      text: 'an order exists',
      scenario: 'Un scénario',
      feature: 'features/order.feature',
    });

    hooks.afterAll?.();

    const block = written.join('');
    expect(block).toContain('1 incohérence de rôle narratif');
    expect(block).toContain('déclarée avec Given, employée sous Then');
    expect(block).toContain('Un scénario');
  });
});
