import { INFRA_KINDS } from '../../../authoring/planning/request';
import { MISPLACED_ACT_CAUSES } from '../../../analysis/checks/misplaced-acts';
import type { MessageKey, Translate } from '../../../i18n';
import type { CheckResult, UseCaseTagProblem } from '../../../model/check';
import type { TriggerProblem } from '../../../model/triggers/trigger-problems';
import { describeUnusedLegacyBodies } from '../../../analysis/declarations/legacy-bodies';
import { describeComputedValues, describeUnfollowedValues } from '../../../analysis/sources/written-values';
import { describeSharedPhraseCollisions } from '../../../analysis/phrases/shared-phrases';
import { describeParameterTypeCoincidences } from '../../../analysis/checks/parameter-type-coincidences';
import { describeFinding, describeUnmatched } from '../../../analysis/checks/role-check';
import { unknownSlotTypesError } from '../../../vocabulary/slots/unknown-slot-types';
import { describeRouteOverlaps } from '../../../vocabulary/route-overlaps';
import { describeUnknownMountBackends } from '../../../vocabulary/mount-point-refusals';
import { describeMountPointProblems } from '../../../configuration/project/mount-point-messages';

/** A finding of the analysis: what is printed of it, and how the closing line names it. */
export interface Problem {
  readonly lines: readonly string[];
  readonly summary: string;
}

type ProblemRule = (result: CheckResult, translate: Translate<MessageKey>) => Problem[];

interface ListedKeys {
  readonly heading: MessageKey;
  readonly remedy: MessageKey;
  readonly summary: MessageKey;
}

/** The problems of an analysis, in the order the console shows them. */
export function problemsOf(result: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return PROBLEM_RULES.flatMap((rule) => rule(result, translate));
}

// A heading counting them, a line each, then what to do: the shape most findings are said in.
function listedProblem(translate: Translate<MessageKey>, keys: ListedKeys, lines: readonly string[], remedyParameters?: Readonly<Record<string, string>>): Problem[] {
  if (lines.length === 0) return [];
  const count = lines.length;
  return [{ lines: [translate(keys.heading, { count }), ...lines, translate(keys.remedy, remedyParameters)], summary: translate(keys.summary, { count }) }];
}

function describedProblem(lines: readonly string[], summary: () => string): Problem[] {
  return lines.length === 0 ? [] : [{ lines, summary: summary() }];
}

function actionLine(problem: { readonly file: string; readonly line: number; readonly action: string; readonly expression?: string }): string {
  return `    ${problem.file}:${problem.line}   ${problem.action}${problem.expression === undefined ? '' : `: ${problem.expression}`}`;
}

// Counted as shown: one block per phrase, its uses inside it.
function phraseMismatches({ findings }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  if (findings.length === 0) return [];
  const blocks = findings.flatMap((finding, index) => [...(index === 0 ? [] : ['']), ...describeFinding(finding, translate).map((line) => `    ${line}`)]);
  return [{ lines: [translate('check.mismatches', { count: findings.length }), '', ...blocks], summary: translate('check.problem.mismatches', { count: findings.length }) }];
}

function unmatchedSteps({ unmatched }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  if (unmatched.length === 0) return [];
  return [
    {
      lines: [translate('check.unmatched', { count: unmatched.length }), ...describeUnmatched(unmatched, translate).map((line) => `    ${line}`), translate('check.unmatched.remedy')],
      summary: translate('check.problem.unmatched', { count: unmatched.length }),
    },
  ];
}

function parameterTypeCoincidences(result: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeParameterTypeCoincidences(result.parameterTypeCoincidences, translate), () =>
    translate('check.problem.coincidences', { count: result.parameterTypeCoincidences.length }),
  );
}

function sharedPhraseCollisions(result: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeSharedPhraseCollisions(result.sharedPhraseCollisions, translate), () =>
    translate('check.problem.collisions', { count: result.sharedPhraseCollisions.length }),
  );
}

function unusedLegacyBodies(result: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeUnusedLegacyBodies(result.unusedLegacyBodies, translate), () =>
    translate('check.problem.unusedLegacy', { count: result.unusedLegacyBodies.length }),
  );
}

function duplicateEvents({ duplicateEvents: duplicates }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = duplicates.map(({ topic, event, sites }) => `    ${topic} · ${event}   ${sites.map(({ file, line }) => `${file}:${line}`).join(', ')}`);
  return listedProblem(translate, { heading: 'check.duplicateEvents', remedy: 'check.duplicateEvents.remedy', summary: 'check.problem.duplicateEvents' }, lines);
}

function unknownFactories({ unknownFactories: unknown }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const declared = [...new Set(unknown.flatMap((problem) => problem.declared))].join(', ');
  const lines = unknown.map(({ file, line, event, factory }) => `    ${file}:${line}   ${event}: ${factory}`);
  return listedProblem(translate, { heading: 'check.unknownFactories', remedy: 'check.unknownFactories.remedy', summary: 'check.problem.unknownFactories' }, lines, { declared });
}

function missingFactories({ missingFactories: missing }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return listedProblem(translate, { heading: 'check.missingFactories', remedy: 'check.missingFactories.remedy', summary: 'check.problem.missingFactories' }, missing.map(eventLine));
}

function unnamedFactories({ unnamedFactories: unnamed }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const declared = [...new Set(unnamed.flatMap((problem) => problem.declared))].join(', ');
  return listedProblem(translate, { heading: 'check.unnamedFactories', remedy: 'check.unnamedFactories.remedy', summary: 'check.problem.unnamedFactories' }, unnamed.map(eventLine), { declared });
}

function eventLine({ file, line, event }: { readonly file: string; readonly line: number; readonly event: string }): string {
  return `    ${file}:${line}   ${event}`;
}

function unreadEventAddresses({ unreadEventAddresses: unread }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = unread.map(({ file, line, name }) => `    ${file}:${line}   ${name}`);
  return listedProblem(translate, { heading: 'check.unreadEventAddresses', remedy: 'check.unreadEventAddresses.remedy', summary: 'check.problem.unreadEventAddresses' }, lines);
}

function miswrittenPageRoutes({ miswrittenPageRoutes: miswritten }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = miswritten.map(({ file, line, page, route, corrected, declaresAQuery }) => `    ${file}:${line}   ${page}: '${route}'${corrected === undefined ? '' : `, write '${corrected}'`}${declaresAQuery === true ? ' and give the query when opening it' : ''}`);
  return listedProblem(translate, { heading: 'check.miswrittenPageRoutes', remedy: 'check.miswrittenPageRoutes.remedy', summary: 'check.problem.miswrittenPageRoutes' }, lines);
}

function orphanDomains({ orphanDomains: orphans }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = orphans.map(({ domain, directory }) => `    ${directory}   ${domain}`);
  return listedProblem(translate, { heading: 'check.orphanDomains', remedy: 'check.orphanDomains.remedy', summary: 'check.problem.orphanDomains' }, lines);
}

function scenarioCollisions({ scenarioCollisions: collisions }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = collisions.map(({ key, features }) => `    ${features.join('   ')}   ${key.slice(key.indexOf('|') + 1)}`);
  return listedProblem(translate, { heading: 'check.scenarioCollisions', remedy: 'check.scenarioCollisions.remedy', summary: 'check.problem.scenarioCollisions' }, lines);
}

function routeOverlaps({ routeOverlaps: overlaps }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeRouteOverlaps(overlaps, translate), () => translate('check.problem.routeOverlaps', { count: overlaps.length }));
}

function mountPoints({ mountPointProblems: problems }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeMountPointProblems(problems, translate), () => translate('check.problem.mountPoints', { count: problems.length }));
}

function unknownMountBackends({ unknownMountBackends: found }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeUnknownMountBackends(found, translate), () => translate('check.problem.unknownMountBackends', { count: found.unknown.length }));
}

function useCaseShapes({ shapeProblems }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return (['noEntry', 'routeIncomplete'] as const).flatMap((cause) =>
    listedProblem(
      translate,
      { heading: `check.${cause}`, remedy: `check.${cause}.remedy`, summary: `check.problem.${cause}` },
      shapeProblems.filter((problem) => problem.cause === cause).map(actionLine),
    ),
  );
}

function uiStarts({ uiStartsUnread: unread }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return listedProblem(translate, { heading: 'check.uiStartUnread', remedy: 'check.uiStartUnread.remedy', summary: 'check.problem.uiStartUnread' }, unread.map(actionLine));
}

function uiWider({ uiWiderThanPage: wider }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return listedProblem(translate, { heading: 'check.uiWiderThanPage', remedy: 'check.uiWiderThanPage.remedy', summary: 'check.problem.uiWiderThanPage' }, wider.map(actionLine));
}

function refusalsByRoute({ refusalsByRoute: refusals }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return listedProblem(translate, { heading: 'check.refusalsByRoute', remedy: 'check.refusalsByRoute.remedy', summary: 'check.problem.refusalsByRoute' }, refusals.map(actionLine));
}

function misplaced({ misplacedActs }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return MISPLACED_ACT_CAUSES.flatMap((cause) =>
    listedProblem(
      translate,
      { heading: `check.misplacedAct.${cause}`, remedy: `check.misplacedAct.${cause}.remedy`, summary: `check.problem.misplacedAct.${cause}` },
      misplacedActs.filter((act) => act.cause === cause).map(({ file, line, expression, action }) => `    ${file}:${line}   ${expression}   ${action}`),
    ),
  );
}

function misplacedActors({ misplacedActorsImports }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return INFRA_KINDS.flatMap((shape) =>
    listedProblem(
      translate,
      { heading: `check.misplacedActorsImport.${shape}`, remedy: `check.misplacedActorsImport.${shape}.remedy`, summary: 'check.problem.misplacedActorsImport' },
      misplacedActorsImports.filter((found) => found.shape === shape).map(({ file, line, names }) => `    ${file}:${line}   ${names.join(', ')}`),
    ),
  );
}

function publicIdentity({ publicIdentityMembers }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = publicIdentityMembers.map(({ file, line, actor, member }) => `    ${file}:${line}   ${actor}.${member}`);
  return listedProblem(translate, { heading: 'check.publicIdentity', remedy: 'check.publicIdentity.remedy', summary: 'check.problem.publicIdentity' }, lines);
}

function unreadHelperMocks({ unreadHelperMocks: unread }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = (unread ?? []).map(({ file, line, helper, parameter, argument }) => `    ${file}:${line}   ${helper}(${parameter})${argument === undefined ? '' : `: ${argument}`}`);
  return listedProblem(translate, { heading: 'check.unreadHelperMocks', remedy: 'check.unreadHelperMocks.remedy', summary: 'check.problem.unreadHelperMocks' }, lines);
}

function unresolvedMocks({ unresolvedMocks: unresolved }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = unresolved.map(({ file, line, expression }) => `    ${file}:${line}   ${expression}`);
  return listedProblem(translate, { heading: 'check.unresolvedMocks', remedy: 'check.unresolvedMocks.remedy', summary: 'check.problem.unresolvedMocks' }, lines);
}

function unreadLocators({ unreadLocators: unread }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = (unread ?? []).map(({ file, element, expression }) => `    ${file}   ${element}: ${expression}`);
  return listedProblem(translate, { heading: 'check.unreadLocators', remedy: 'check.unreadLocators.remedy', summary: 'check.problem.unreadLocators' }, lines);
}

const USE_CASE_TAG_CAUSES = ['missing', 'conflict', 'unknown', 'ambiguous', 'notTriggered'] as const;

function useCaseTags({ useCaseTagProblems }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return USE_CASE_TAG_CAUSES.flatMap((cause) =>
    listedProblem(
      translate,
      { heading: `check.useCaseTag.${cause}`, remedy: `check.useCaseTag.${cause}.remedy`, summary: `check.problem.useCaseTag.${cause}` },
      useCaseTagProblems.filter((problem) => problem.cause === cause).map((problem) => useCaseTagLine(problem, translate)),
    ),
  );
}

function useCaseTagLine(problem: UseCaseTagProblem, translate: Translate<MessageKey>): string {
  const written = problem.written.map((name) => `@use-case:${name}`).join(', ');
  const hint =
    problem.candidates.length === 0
      ? undefined
      : problem.cause === 'ambiguous'
        ? translate('check.useCaseTag.write', { choices: problem.candidates.join(translate('check.useCaseTag.or')) })
        : problem.cause === 'conflict'
          ? undefined
          : translate('check.useCaseTag.eventTriggers', { names: problem.candidates.join(', ') });
  return [`    ${problem.file}:${problem.line}`, problem.scenario, ...(written === '' ? [] : [written]), ...(hint === undefined ? [] : [hint])].join('   ');
}

const TRIGGER_CAUSES = ['missing', 'unread', 'unknown'] as const;

function triggers({ triggerProblems }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return TRIGGER_CAUSES.flatMap((cause) =>
    listedProblem(
      translate,
      { heading: `check.trigger.${cause}`, remedy: `check.trigger.${cause}.remedy`, summary: `check.problem.trigger.${cause}` },
      triggerProblems.filter((problem) => problem.cause === cause).map(triggerLine),
    ),
  );
}

function triggerLine(problem: TriggerProblem): string {
  const written = problem.written === undefined ? [] : [problem.cause === 'unread' ? `.by(${problem.written})` : problem.written];
  const known = problem.cause === 'unread' ? [] : [`(${problem.triggers.join(', ')})`];
  return [`    ${problem.file}:${problem.line}`, problem.useCase, ...written, ...known].join('   ');
}

function undeclaredAccess({ accessProblems }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = accessProblems.filter((problem) => problem.cause !== 'unfollowed' && problem.cause !== 'mixed').map(actionLine);
  return listedProblem(translate, { heading: 'check.accessUndeclared', remedy: 'check.accessUndeclared.remedy', summary: 'check.problem.accessUndeclared' }, lines);
}

function unfollowedAccess({ accessProblems }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = accessProblems.filter((problem) => problem.cause === 'unfollowed').map(actionLine);
  return listedProblem(translate, { heading: 'check.accessUnfollowed', remedy: 'check.accessUnfollowed.remedy', summary: 'check.problem.accessUnfollowed' }, lines);
}

function mixedAccess({ accessProblems }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const lines = accessProblems.filter((problem) => problem.cause === 'mixed').map(actionLine);
  return listedProblem(translate, { heading: 'check.accessMixed', remedy: 'check.accessMixed.remedy', summary: 'check.problem.accessMixed' }, lines);
}

function computedValues({ unreadValues }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeComputedValues(unreadValues, translate), () =>
    translate('check.problem.computedValues', { count: unreadValues.filter((value) => value.cause === 'call').length }),
  );
}

function unfollowedValues({ unreadValues }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  return describedProblem(describeUnfollowedValues(unreadValues, translate), () =>
    translate('check.problem.unfollowedValues', { count: unreadValues.filter((value) => value.cause === 'unfollowed').length }),
  );
}

// The run's refusal, in English like every error, said here without running.
function refusedPlaceholders({ placeholders }: CheckResult, translate: Translate<MessageKey>): Problem[] {
  const { unknown, malformed, known } = placeholders;
  const refused = [...(unknown.length > 0 ? [unknownSlotTypesError(unknown, known).message] : []), ...malformed];
  return describedProblem(
    refused.flatMap((message, index) => (index === 0 ? [message] : ['', message])),
    () => translate('check.problem.refused', { count: refused.length }),
  );
}

const PROBLEM_RULES: readonly ProblemRule[] = [
  phraseMismatches,
  unmatchedSteps,
  parameterTypeCoincidences,
  sharedPhraseCollisions,
  unusedLegacyBodies,
  duplicateEvents,
  unknownFactories,
  missingFactories,
  unnamedFactories,
  unreadEventAddresses,
  miswrittenPageRoutes,
  orphanDomains,
  scenarioCollisions,
  mountPoints,
  unknownMountBackends,
  routeOverlaps,
  useCaseShapes,
  uiStarts,
  uiWider,
  refusalsByRoute,
  misplaced,
  misplacedActors,
  publicIdentity,
  unreadLocators,
  unreadHelperMocks,
  unresolvedMocks,
  useCaseTags,
  triggers,
  undeclaredAccess,
  unfollowedAccess,
  mixedAccess,
  computedValues,
  unfollowedValues,
  refusedPlaceholders,
];
