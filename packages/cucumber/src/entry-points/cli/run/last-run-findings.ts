import type { MessageKey, Translate } from '../../../i18n';
import { withWays } from '../../../configuration/project/variant-names';
import { effectsScopeLines } from '../../../report/generation/effects-scope-lines';
import { UNJUDGED_CAUSES } from '../../../report/generation/run-summary';
import type { ScopeFinding } from '../../../model/judgements/project/cases/scope-reading';
import type { LastRunFindings } from '../../../model/judgements/project/run/gaps/last-run-findings';
import type { EffectsScope } from '../../../model/judgements/project/run/effects-scope';
import type { ScenarioGap } from '../../../model/judgements/project/run/gaps/gaps-by-scenario';
import { unverifiedEffectCount, type UnverifiedEffectsByUseCase } from '../../../model/judgements/project/run/gaps/unverified-effects-by-use-case';
import { holeEffectKeyOf, type HoleEffect } from '../../../model/judgements/project/migration/use-case-holes';
import { NAMED_ACTIONS } from '../../../report/generation/action-rows';

// Enough to recognise the scenarios; the report holds them all.
const LISTED_SCENARIOS = 5;
const NAMED_PRODUCERS = 3;

/** The section of `check` on the last run: dated, since the suite may have changed since. */
export function describeLastRun(findings: LastRunFindings, playedAt: string, translate: Translate<MessageKey>, scope: EffectsScope, stepsEscaping: boolean): string[] {
  const blocks = [
    findings.notPassed > 0 ? [translate('check.lastRun.notJudged', { count: findings.notPassed })] : [],
    block('check.lastRun.leaks', 'check.lastRun.leaks.remedy', findings.leaks.map((scenario) => ({ scenario, names: [] })), translate),
    block('check.lastRun.unjudged', 'check.lastRun.unjudged.remedy', findings.unjudgedSuccesses.map((finding) => unjudgedNames(finding, translate)), translate),
    ...unverifiedBlocks(findings, translate),
    block('check.lastRun.uncalled', 'check.lastRun.uncalled.remedy', findings.uncalledStubs, translate),
    block('check.lastRun.missedOutages', 'check.lastRun.missedOutages.remedy', findings.missedOutages, translate),
    block('check.lastRun.unmocked', 'check.lastRun.unmocked.remedy', findings.unmockedQueries, translate),
    block('check.lastRun.earlyEmptiness', 'check.lastRun.earlyEmptiness.remedy', findings.earlyEmptiness, translate),
  ].filter((lines) => lines.length > 0);
  const scenarios = translate('counts.scenarios', { count: findings.scenarios });
  // The reserve on plain steps bears on every finding of the run, the scope of the effects on the first alone.
  const scoped = [...(stepsEscaping ? [translate('check.lastRun.stepsEscaping')] : []), ...effectsScopeLines(scope, findings.unverifiedEffects.length > 0, translate)].map((line) => `  ${line}`);
  // Said even when clean: silence would not tell a run that found nothing from a run never read.
  if (blocks.length === 0) return [translate(scope.judged === scope.executions ? 'check.lastRun.clean' : 'check.lastRun.cleanScoped', { date: playedAt, scenarios }), ...scoped];
  return [translate('check.lastRun.title', { date: playedAt, scenarios }), ...scoped, ...blocks.flatMap((lines) => ['', ...lines])];
}

function unverifiedBlocks(findings: LastRunFindings, translate: Translate<MessageKey>): string[][] {
  const found = findings.unverifiedByUseCase;
  if (found === undefined) return [block('check.lastRun.unverified', 'check.lastRun.unverified.remedy', findings.unverifiedEffects, translate)];
  const blocks = [
    holesBlock(found, translate),
    block('check.lastRun.checkedElsewhere', undefined, found.checkedElsewhere, translate),
    block('check.lastRun.severalUseCases', undefined, found.severalUseCases, translate),
    block('check.lastRun.unverified', undefined, found.unsorted, translate),
  ].filter((lines) => lines.length > 0);
  // One remedy for them all, under the last: repeated under each, it read as many different things to do.
  return blocks.map((lines, index) => (index === blocks.length - 1 ? [...lines, translate('check.lastRun.unverified.remedy')] : lines));
}

function holesBlock(found: UnverifiedEffectsByUseCase, translate: Translate<MessageKey>): string[] {
  const effects = unverifiedEffectCount(found);
  if (effects === 0) return [];
  const listed = found.holes.slice(0, NAMED_ACTIONS);
  const rows = listed.flatMap((holes) => [`    ${holes.action}`, ...effectRows(holes.gaps, translate)]);
  const others = found.holes.length - listed.length;
  return [
    translate('check.lastRun.unverifiedByUseCase', { count: effects, actions: translate('run.summary.useCasesConcerned', { count: found.holes.length }) }),
    ...rows,
    ...(others > 0 ? [`    ${translate('run.summary.moreActions', { count: others })}`] : []),
  ];
}

// One scenario a line: a scenario name may hold the comma a list would separate them with.
function effectRows(gaps: readonly HoleEffect[], translate: Translate<MessageKey>): string[] {
  return gaps.flatMap((gap) => {
    const listed = gap.producers.slice(0, NAMED_PRODUCERS).map((producer) => `        ${producer.scenario}`);
    const others = gap.producers.length - NAMED_PRODUCERS;
    return [`      ${holeEffectKeyOf(gap)}`, ...listed, ...(others > 0 ? [`        ${translate('analysis.others', { count: others })}`] : [])];
  });
}

function unjudgedNames(finding: ScopeFinding, translate: Translate<MessageKey>): ScenarioGap {
  if (finding.resource === undefined || finding.cause === undefined) return { scenario: finding.scenario, names: [] };
  return { scenario: finding.scenario, names: [`"${finding.resource}": ${translate(UNJUDGED_CAUSES[finding.cause])}`] };
}

function block(title: MessageKey, remedy: MessageKey | undefined, found: readonly ScenarioGap[], translate: Translate<MessageKey>): string[] {
  if (found.length === 0) return [];
  const listed = found.slice(0, LISTED_SCENARIOS);
  const named = listed.map((found) => ({ scenario: found.scenario, names: found.names.map((name) => withWays(name, found.waysOfNames?.[name])) }));
  const width = Math.max(...named.map(({ scenario }) => scenario.length));
  const rows = named.map(({ scenario, names }) => (names.length === 0 ? scenario : `${scenario.padEnd(width)}   ${names.join(', ')}`).trimEnd());
  const others = found.length - listed.length;
  return [
    translate(title, { count: found.length }),
    ...rows.map((row) => `    ${row}`),
    ...(others > 0 ? [`    ${translate('analysis.others', { count: others })}`] : []),
    ...(remedy === undefined ? [] : [translate(remedy)]),
  ];
}
