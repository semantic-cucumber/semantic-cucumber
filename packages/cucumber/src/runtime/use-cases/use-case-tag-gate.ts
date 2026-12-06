import { identityOf, type PickledScenario, type ScenarioIdentity } from '../../vocabulary/scenario-identity';
import { useCaseTagOf, type TaggedDocument, type UseCaseTagReading } from '../../vocabulary/use-case-tag';

/** What Cucumber hands a `Before` hook: the scenario, and the document that carries its tags. */
export interface TaggedScenario extends PickledScenario {
  readonly gherkinDocument?: PickledScenario['gherkinDocument'] & TaggedDocument;
}

/**
 * The running scenario's `@use-case` tag. Without one, the scenario counts outside the use cases and `check` warns;
 * two at one level are refused before the event is delivered.
 */
export class ScenarioUseCaseTag {
  private reading: UseCaseTagReading = { kind: 'none' };
  private scenario: ScenarioIdentity = { feature: '', scenario: '', line: 0 };

  enter(parameter: TaggedScenario): void {
    this.reading = useCaseTagOf(parameter.gherkinDocument, parameter.pickle?.astNodeIds ?? []);
    this.scenario = identityOf(parameter);
  }

  refuseTwoUseCases(): void {
    if (this.reading.kind !== 'conflict') return;
    throw twoUseCases(`The scenario "${this.scenario.scenario}" (${this.scenario.feature}:${this.scenario.line})`, this.reading.names);
  }
}

function twoUseCases(where: string, names: readonly string[]): Error {
  return new Error(
    `${where} names two use cases at one level (${names.map((name) => `@use-case:${name}`).join(', ')}): ` +
      'a scenario tests one use case. Keep one, or write a scenario per use case.',
  );
}

type ScenarioHook = (handler: (parameter: TaggedScenario) => void) => void;

export interface UseCaseTagDependencies {
  readonly gate: ScenarioUseCaseTag;
  readonly install: () => void;
}

/** The hook is installed once, and only when a step reacts to an event: a suite without one gets none. */
export function useCaseTagDependencies(before: ScenarioHook): UseCaseTagDependencies {
  const gate = new ScenarioUseCaseTag();
  let installed = false;
  return {
    gate,
    install: () => {
      if (installed) return;
      installed = true;
      before((parameter) => gate.enter(parameter));
    },
  };
}
