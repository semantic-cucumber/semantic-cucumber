import type { ActionEntry, CaseEntry, EventEntry, PermissionContext, ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import type { EffectChange } from '../../packages/cucumber/src/model/facts/run/execution';
import type { GapQuestion } from '../../packages/cucumber/src/model/judgements/project/synthesis';
import type { Branch } from '../../packages/cucumber/src/model/branches';
import { frontFacts } from './front-facts';

/**
 * What a frozen model says, one fact per line, sorted: what a report shows and nothing that changes from
 * one run to the next (durations, traces, bodies, samples, git). A fact reads `<section> <subject> · <detail>`.
 */
export function modelFacts(model: ReportModel): string[] {
  return [
    ...corpusFacts(model),
    ...model.actions.flatMap(actionFacts),
    ...model.events.flatMap(eventFacts),
    ...model.synthesis.questions.map(questionFact),
    ...(typeof model.synthesis.onlyNominal === 'number' ? [`synthesis onlyNominal · ${model.synthesis.onlyNominal}`] : []),
    ...(model.scopeFindings ?? []).map((finding) => `scope ${finding.reading} · ${finding.feature} · ${finding.scenario}`),
    ...executionFacts(model),
    ...frontFacts(model),
  ].sort();
}

function corpusFacts(model: ReportModel): string[] {
  const { features, scenarios, actions, scenariosWithoutModel, inheritedScenarios, unnamedActions } = model.corpus;
  return Object.entries({ features, scenarios, actions, scenariosWithoutModel, inheritedScenarios, unnamedActions }).map(
    ([counter, value]) => `corpus ${counter} · ${value}`,
  );
}

function actionFacts(action: ActionEntry): string[] {
  const subject = action.name;
  return [
    ...action.rights.map((right) => `right ${subject} · ${right.actor}: ${grantLabel(right)}`),
    ...action.branches.map((branch) => `branch ${subject} · ${branchLabel(branch)} → ${branch.outcomes.join(', ')}`),
    ...(action.contexts ?? []).flatMap((context) => context.outcomes.map((outcome) => `context ${subject} · ${contextLabel(context)} → ${outcome.code}: ${grantLabel(outcome)}`)),
    ...(action.accessSignal === undefined ? [] : [`access ${subject} · ${action.accessSignal}${action.accessTrigger === undefined ? '' : ` through ${action.accessTrigger.name}`}`]),
    ...action.cases.map((entry) => `case ${subject} · ${entry.trigger === undefined ? '' : `${entry.trigger} · `}${entry.kind}: ${caseState(entry)}`),
    ...(action.eventCases ?? []).map((entry) => `case ${subject} · event ${entry.kind}: ${entry.covered ? 'covered' : 'uncovered'}`),
    ...action.dependencies.map(
      (dependency) => `dependency ${subject} · ${dependency.system}: failure ${dependency.failureTested ? 'tested' : 'untested'}${dependency.failureSuggested ? ' · suggested' : ''}`,
    ),
    ...action.effects.map((effect) => `effect ${subject} · ${effect.system} ${effect.operation ?? effect.label}`),
  ];
}

function branchLabel(branch: Branch): string {
  const qualifiers = [
    ...scopeQualifiers(branch),
    branch.facts.length > 0 ? `facts ${branch.facts.join(', ')}` : '',
    branch.authentications.length > 0 ? `auth ${branch.authentications.join(', ')}` : '',
  ].filter((qualifier) => qualifier !== '');
  return qualifiers.length === 0 ? branch.actor : `${branch.actor} [${qualifiers.join('; ')}]`;
}

interface Granted {
  readonly grant: string;
  readonly reason: string | null;
  readonly expected?: { readonly grant: string; readonly reason: string | null };
  readonly unproven?: string;
  readonly notPlayedThrough?: readonly string[];
}

/** A grant and its reason; one no run proved says what it expects and why, lest an expectation read as a fact. */
function grantLabel(granted: Granted): string {
  const said = (grant: string, reason: string | null) => `${grant}${reason === null ? '' : ` (${reason})`}`;
  if (granted.grant !== 'unproven' || granted.expected === undefined) return said(granted.grant, granted.reason);
  const because = [granted.unproven, ...(granted.notPlayedThrough ?? [])].filter((part) => part !== undefined).join(' ');
  return [`unproven`, `expected ${said(granted.expected.grant, granted.expected.reason)}`, ...(because === '' ? [] : [because])].join(', ');
}

function contextLabel(context: PermissionContext): string {
  return `${context.actor} · ${scopeQualifiers(context).join('; ') || 'default'}`;
}

function scopeQualifiers(setting: Pick<Branch, 'roles' | 'scope' | 'scopeKind' | 'scopeRelation'>): string[] {
  return [
    setting.roles.length > 0 ? `roles ${setting.roles.join(', ')}` : '',
    setting.scope.length > 0 ? `scope ${setting.scope.join(', ')}${setting.scopeKind === null ? '' : ` (${setting.scopeKind})`}` : '',
    setting.scopeRelation === undefined ? '' : setting.scopeRelation === 'inScope' ? 'in scope' : 'out of scope',
  ].filter((qualifier) => qualifier !== '');
}

function caseState(entry: Pick<CaseEntry, 'applies' | 'covered' | 'written'>): string {
  if (!entry.applies) return entry.covered ? 'observed' : entry.written === true ? 'written' : 'not applicable';
  return entry.covered ? 'covered' : 'uncovered';
}

function eventFacts(event: EventEntry): string[] {
  return event.useCases.map((useCase) => `event ${event.id} · triggers ${useCase}`);
}

function questionFact(question: GapQuestion): string {
  const detail =
    question.kind === 'case' ? `case ${question.caseKind}` : question.kind === 'access' ? `access ${question.signal}` : `dependency ${question.system}`;
  return `question ${question.action} · ${detail}`;
}

function executionFacts(model: ReportModel): string[] {
  return Object.entries(model.execution?.byScenario ?? {}).flatMap(([scenario, run]) => [
    `scenario ${scenario} · ${run.status}`,
    ...(run.silentEffects ?? []).map((effect) => `unmeasured ${scenario} · ${effect.system} (${changeLabel(effect.change)})`),
    ...(run.uncalledStubs ?? []).map((stub) => `uncalled ${scenario} · ${stub}`),
  ]);
}

function changeLabel(change: EffectChange | undefined): string {
  switch (change?.kind) {
    case 'entries':
      return `${change.count} entries`;
    case 'countChange':
      return `count ${change.delta > 0 ? '+' : ''}${change.delta}`;
    case 'contentChanged':
      return 'content changed';
    case 'state':
      return `created ${change.created}, updated ${change.updated}, removed ${change.removed}`;
    default:
      return 'moved';
  }
}
