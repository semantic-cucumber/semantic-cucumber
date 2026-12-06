import { systemsShownDown } from '../../../../model/dependencies/dependency-outage';
import type { ReportModel } from '../../../../model/judgements/project/model';
import { isRequest, rawRequestsOf } from '../../../../model/facts/run/raw-requests';
import { withSequenceViews } from '../../../../model/sequence/sequence-views';
import { nominalShareOf, onlyNominalOf } from '../../../../model/judgements/project/synthesis';
import { scenariosWithOneActOf, withEveryScenario } from '../../../../model/judgements/project/migration/scenarios-of-one-act';

/** The model as the page reads it: a model frozen by an older version brought up to what the page expects. */
export function upgradedModelOf(model: ReportModel): ReportModel {
  return withDrawableSequences(withNominalShare(withOnlyNominal(withoutReactionQuestions(withFailuresNamed(withRawRequestsApart(withEveryScenario(model)))))));
}

/** A model frozen before d09 holds its requests without use case among its use cases. */
function withRawRequestsApart(model: ReportModel): ReportModel {
  if (model.rawRequests !== undefined || model.actions === undefined) return model;
  const isRaw = (action: ReportModel['actions'][number]): boolean => action.constant === null && isRequest(action.name);
  const rawRequests = rawRequestsOf(
    model.actions.filter(isRaw).map((action) => action.name),
    scenariosWithOneActOf(model),
    model.http?.routes ?? [],
  );
  return { ...model, actions: model.actions.filter((action) => !isRaw(action)), rawRequests };
}

/**
 * A model frozen before a reaction had its dependencies asked about a reaction never put down, a question the page no
 * longer says: the partner it now names is not in that model.
 */
function withoutReactionQuestions(model: ReportModel): ReportModel {
  const questions = model.synthesis?.questions;
  if (questions === undefined || !questions.some(isReactionQuestion)) return model;
  return { ...model, synthesis: { ...model.synthesis, questions: questions.filter((question) => !isReactionQuestion(question)) } };
}

function isReactionQuestion(question: { readonly kind?: string }): boolean {
  return question.kind === 'event';
}

/** A model frozen before the count was kept has it worked out from its use cases, not read as none. */
function withOnlyNominal(model: ReportModel): ReportModel {
  if (model.synthesis === undefined || typeof model.synthesis.onlyNominal === 'number') return model;
  return { ...model, synthesis: { ...model.synthesis, onlyNominal: onlyNominalOf(model.actions) } };
}

/** A model frozen before d22 counted the nominal share by case of a trigger: recounted by scenario. */
function withNominalShare(model: ReportModel): ReportModel {
  if (model.synthesis?.nominal === undefined || model.scenarios === undefined) return model;
  return { ...model, synthesis: { ...model.synthesis, nominal: { ...model.synthesis.nominal, ...nominalShareOf(model.actions, scenariosWithOneActOf(model)) } } };
}

/** A model frozen before scenarios named their failures shows its failing inputs down. */
export function withFailuresNamed(model: ReportModel): ReportModel {
  // A model frozen by an older version may lack its scenarios: the page then lists none.
  if (model.scenarios === undefined) return model;
  const named = <Scenario extends ReportModel['scenarios'][number]>(scenarios: readonly Scenario[]) => scenarios.map((scenario) => ({ ...scenario, failures: systemsShownDown(scenario) }));
  return {
    ...model,
    scenarios: named(model.scenarios),
    ...(model.scenariosWithOneAct === undefined ? {} : { scenariosWithOneAct: named(model.scenariosWithOneAct) }),
    ...(model.scenariosOfSeveralActs === undefined ? {} : { scenariosOfSeveralActs: named(model.scenariosOfSeveralActs) }),
  };
}

/** A model frozen before sequence views existed still draws its diagrams. */
function withDrawableSequences(model: ReportModel): ReportModel {
  if (model.execution === null) return model;
  return { ...model, execution: withSequenceViews(model.execution, model.scenarios, model.apis, model.project) };
}
