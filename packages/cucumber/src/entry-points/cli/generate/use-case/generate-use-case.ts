import path from 'node:path';
import type { MessageKey, Translate } from '../../../../i18n';
import { shownPath } from '../../../../configuration/project/shown-path';
import { readSemanticsLayout } from '../../../../authoring/templates/layout';
import { applyPlan, type GenerationPlan } from '../../../../authoring/planning/plan';
import type { Prompter } from '../questions';
import { withPlannedSemanticTypes, withSemanticTypes } from '../detection/semantic-types';
import { useCaseNextSteps } from './use-case-next-steps';
import { eventsFileOf } from '../../../../authoring/templates/event-source';
import { planUseCase, type UseCaseAnswers } from './use-case-plan';
import { outsideTheInventory, readUseCaseProject, stepsFileOfTheDomain, type UseCaseProject } from './use-case-project';
import { completeUseCase, type GivenUseCase } from './use-case-questions';

export interface GeneratedUseCase {
  readonly plan: GenerationPlan;
  /** The next step: the phrase that plays it in a scenario, and the tag of that scenario. */
  readonly nextSteps: string;
}

export async function generateUseCase(
  given: GivenUseCase,
  root: string,
  projectDirectory: string,
  translate: Translate<MessageKey>,
  prompter: Prompter | undefined,
  dryRun = false,
): Promise<GeneratedUseCase> {
  const layout = readSemanticsLayout(root);
  const project = readUseCaseProject(root, projectDirectory);
  const answers = await completeUseCase(given, project, translate, prompter);
  const plan = planUseCase(answers, project, layout);
  const newEvent = answers.trigger.kind === 'event' ? answers.trigger.newEvent : undefined;
  const nextSteps = useCaseNextSteps(answers, translate, {
    ...withValue('stepsFile', shownStepsFile(plan, project, root, layout.semanticsDir)),
    ...withValue('eventsFile', newEvent === undefined ? undefined : shownPath(eventsFileOf(newEvent.producer, layout.semanticsDir))),
    ...withValue('useCasesFile', answers.trigger.kind === 'ui' && plan.writes[0] !== undefined ? shownPath(plan.writes[0].file) : undefined),
    ...withValue('missingFactoryIn', project.factories.length === 0 ? shownPath(layout.initFile ?? path.join(layout.semanticsDir, 'init.ts')) : undefined),
    ...(project.actors.length === 0 ? { noActor: true } : {}),
    ...outsideTheInventoryOf(answers, project),
  });
  if (dryRun) return { plan: withPlannedSemanticTypes(plan, layout.initFile), nextSteps };
  applyPlan(plan);
  return { plan: withSemanticTypes(plan, readSemanticsLayout(root).initFile), nextSteps };
}

function shownStepsFile(plan: GenerationPlan, project: UseCaseProject, root: string, semanticsDir: string): string | undefined {
  const stepsFile = stepsFileOfTheDomain(root, semanticsDir, plan.writes[0]?.file, project.useCases);
  return stepsFile === undefined ? undefined : shownPath(stepsFile);
}

// A route given by --route or typed at the prompt was never chosen from the inventory.
function outsideTheInventoryOf(answers: UseCaseAnswers, project: UseCaseProject): { outsideTheInventory?: readonly string[] } {
  if (answers.trigger.kind !== 'http') return {};
  const closest = outsideTheInventory(answers.trigger.route, project.routes);
  return closest === undefined ? {} : { outsideTheInventory: closest };
}

function withValue<K extends string>(key: K, value: string | undefined): Partial<Record<K, string>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, string>);
}
