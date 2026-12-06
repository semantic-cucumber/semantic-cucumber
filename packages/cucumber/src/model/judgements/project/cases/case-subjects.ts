import type { ActionDeclaration } from '../../../../analysis/declarations/actions';
import type { HttpAccess } from '../../../../vocabulary/outcome-kind';
import type { ScenarioModel } from '../../../scenario-model';
import { scenarioKey } from '../../../../vocabulary/scenario-identity';
import { shapeOf, UNKNOWN_SHAPE, type ActionShape } from './case-applicability';
import { variantName } from '../../../../configuration/project/variant-names';

/** What owns a checklist: a use case, or one trigger of a use case several endpoints serve. */
export interface CaseSubject {
  readonly key: string;
  readonly shape: ActionShape;
  readonly access?: HttpAccess;
  readonly trigger?: string;
}

/** A subject a scenario plays, and the run that proves it: the scenario's own, or its replay with a way of doing. */
export interface PlayedSubject {
  readonly subject: string;
  readonly proofKey: string;
  readonly way?: string;
}

export class CaseSubjects {
  private readonly bySubjectKey = new Map<string, CaseSubject>();
  private readonly byAction = new Map<string, readonly CaseSubject[]>();

  constructor(actions: readonly ActionDeclaration[]) {
    for (const action of actions) {
      const subjects = action.triggers === undefined ? [singleSubject(action)] : action.triggers.map((trigger) => triggerSubject(action.description, trigger));
      this.byAction.set(action.description, subjects);
      for (const subject of subjects) this.bySubjectKey.set(subject.key, subject);
    }
  }

  /** The checklists of a use case: one, or one per trigger; an undeclared use case owes every case. */
  of(action: string): readonly CaseSubject[] {
    return this.byAction.get(action) ?? [{ key: action, shape: UNKNOWN_SHAPE }];
  }

  subject(key: string): CaseSubject {
    return this.bySubjectKey.get(key) ?? { key, shape: UNKNOWN_SHAPE };
  }

  /** What a scenario plays of a use case through one trigger, or through any, with the run that proves each. */
  playedThrough(model: ScenarioModel, action: string, trigger: string | undefined): readonly PlayedSubject[] {
    const played = this.played(model, action).filter((each) => trigger === undefined || each.subject === triggerKey(action, trigger));
    return played.length === 0 ? [{ subject: action, proofKey: model.key }] : played;
  }

  /** What a scenario plays of a use case: the use case itself, or the triggers it chose, each with the run proving it. */
  played(model: ScenarioModel, action: string): readonly PlayedSubject[] {
    if (!this.of(action).some((subject) => subject.trigger !== undefined)) return [{ subject: action, proofKey: model.key }];
    return (model.triggerChoices ?? [])
      .filter((choice) => choice.action === action)
      .map((choice) => ({
        subject: triggerKey(action, choice.trigger),
        proofKey: choice.way === undefined ? model.key : scenarioKey(model.feature, model.line, variantName(model.scenario, choice.way)),
        ...(choice.way === undefined ? {} : { way: choice.way }),
      }));
  }
}

function singleSubject(action: ActionDeclaration): CaseSubject {
  return { key: action.description, shape: shapeOf(action), ...(action.access === undefined ? {} : { access: action.access }) };
}

function triggerSubject(description: string, trigger: NonNullable<ActionDeclaration['triggers']>[number]): CaseSubject {
  return {
    key: triggerKey(description, trigger.name),
    shape: shapeOf(trigger),
    ...(trigger.access === undefined ? {} : { access: trigger.access }),
    trigger: trigger.name,
  };
}

function triggerKey(description: string, trigger: string): string {
  return `${description}\u0000${trigger}`;
}
