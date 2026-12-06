import type { CurrentStepHolder } from './current-step';
import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';
import type { StepCatalogue } from './step-catalogue';
import { isStepPattern, type StepPattern } from '../../vocabulary/steps/step-pattern';
import type { UsageLog } from './usage-log';

/** Not retyped here (`(expression, code)`, `(expression, options, code)`): the public facade reuses Cucumber's types. */
export type DefineStep = (...args: never[]) => void;

export interface StepDefinitionDependencies {
  readonly catalogue: StepCatalogue;
  readonly usage: UsageLog;
  readonly currentStep: CurrentStepHolder;
  readonly given: DefineStep;
  readonly when: DefineStep;
  readonly then: DefineStep;
}

export interface StepDefinitions {
  readonly Given: DefineStep;
  readonly When: DefineStep;
  readonly Then: DefineStep;
}

/** Dependencies are injected so the behaviour is testable without loading Cucumber. */
export function createStepDefinitions(deps: StepDefinitionDependencies): StepDefinitions {
  return {
    Given: recording('context', deps.given, deps),
    When: recording('action', deps.when, deps),
    Then: recording('outcome', deps.then, deps),
  };
}

function recording(
  role: NarrativeRole,
  define: DefineStep,
  deps: StepDefinitionDependencies,
): DefineStep {
  return (...args: never[]) => {
    const passed = [...(args as unknown[])];
    const [pattern] = passed;

    // A malformed call is passed through unrecorded, so Cucumber raises its own, more precise error.
    if (isStepPattern(pattern)) {
      deps.catalogue.record({ pattern, role });

      const last = passed.length - 1;
      const code = passed[last];
      if (typeof code === 'function') {
        passed[last] = observing(code as StepCode, pattern, role, deps);
      }
    }

    define(...(passed as never[]));
  };
}

type StepCode = (this: unknown, ...args: unknown[]) => unknown;

/**
 * - Arity is preserved: Cucumber reads `fn.length` to tell sync, promise and callback steps apart; a variadic wrapper
 *   would have arity 0 and Cucumber would refuse every step.
 * - `this` is passed on: it is the World most suites depend on.
 * - Inert by default: nothing is recorded until a hook has set the current step, so the import replacement alone
 *   changes nothing.
 */
function observing(
  code: StepCode,
  pattern: StepPattern,
  declared: NarrativeRole,
  deps: StepDefinitionDependencies,
): StepCode {
  function wrapper(this: unknown, ...args: unknown[]): unknown {
    const current = deps.currentStep.get();

    if (current?.role !== undefined) {
      deps.usage.record({
        pattern,
        declared,
        used: current.role,
        text: current.text,
        scenario: current.scenario,
        feature: current.feature,
      });
    }

    return code.apply(this, args);
  }

  Object.defineProperty(wrapper, 'length', { value: code.length });
  return wrapper;
}
