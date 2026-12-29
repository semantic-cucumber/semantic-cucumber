import type { GherkinStep, ScenarioModel } from '../scenario-model';

export function thenStepsAfterTheEvent(model: ScenarioModel): readonly GherkinStep[] {
  const steps = model.gherkin ?? [];
  const event = steps.map((step) => step.operation).lastIndexOf('MessageReceived');
  const start = event >= 0 ? event : steps.map((step) => step.role).lastIndexOf('action');
  return steps.slice(start + 1).filter((step) => step.role === 'outcome');
}
