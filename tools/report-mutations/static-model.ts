import { check } from '../../packages/cucumber/src/model/check';
import { buildReportModel, type ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';

/** The report the analysis alone writes, without a run: the steps of each scenario and their primitive. */
export function staticModelOf(integrationBase: string, project: string): ReportModel {
  return buildReportModel(check({ root: integrationBase }), { project });
}

export interface StepInModel {
  readonly text: string;
  readonly role: string | undefined;
  readonly operation: string | undefined;
  readonly systems: readonly { readonly key: string; readonly family?: string; readonly absent?: boolean; readonly mentioned?: boolean }[];
}

export function stepsOf(model: ReportModel, scenario: string): readonly StepInModel[] {
  const entry = model.scenarios.find((candidate) => candidate.scenario === scenario);
  if (entry === undefined) throw new Error(`No scenario named "${scenario}" in the analysis of ${model.project}.`);
  return entry.gherkin.map((step) => ({ text: step.text, role: step.role, operation: step.operation, systems: step.systems ?? [] }));
}
