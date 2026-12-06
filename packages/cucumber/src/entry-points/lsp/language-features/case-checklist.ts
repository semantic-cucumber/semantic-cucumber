import path from 'node:path';
import type { MessageKey, Translator } from '../../../i18n';
import type { EditorProject } from '../workspace/editor-project';
import type { DeclarationSite } from '../../../analysis/declarations/declaration-sites';
import type { Lens } from './code-lenses';
import { lineRange, locationAt } from '../workspace/locations';
import type { ClientCommands } from '../protocol';
import type { RunCase, RunModels, RunScenario, UseCaseChecklist } from '../runs/run-models';
import { escapeRegExp } from '../../../support/escape-regexp';
import { localDateTime } from '../../../workspace/registry/local-date-time';
import { unprovenStandingOf } from '../../../model/judgements/project/cases/unproven-standing';

type PickItem = ClientCommands['semanticCucumber.pick']['items'][number];

/**
 * Above a use case, its checklist as the report counts it — `cases 1/2: ✓ nominal  ✗ unauthenticated  (conflict observed)
 * · run of …` — in the order of the model: a case the score counts ticked or crossed, a case a scenario proved or wrote
 * that it does not count in parentheses with what the run saw of it, and the date of the run they are read from: a
 * scenario played alone since may already cover a case said missing. A use case several routes serve has one checklist
 * per route, as the report counts them, above the entry of that route. A click lists them, a case covered or written
 * opens its scenarios.
 */
export function caseChecklistLens(project: EditorProject, site: DeclarationSite, runs: RunModels, translate: Translator): Lens[] {
  const description = project.action(site.name)?.description ?? site.name;
  const checklist = runs.checklistOf(site.name, description);
  if (checklist === undefined) return [];
  const shown = checklist.action.cases.filter((entry) => (entry.expected && entry.applies) || ((entry.covered || entry.written === true) && entry.kind !== 'undetermined'));
  const lines = project.textOf(site.file).split('\n');
  return byRoute(shown).map((cases) => routeLens(project, entryLineOf(lines, site.line, cases[0]?.trigger), site.line, checklist, cases, translate));
}

// A use case reads its routes from the keys of its http entry; a declaration written otherwise keeps every lens on it.
function entryLineOf(lines: readonly string[], declaredAt: number, trigger: string | undefined): number | undefined {
  if (trigger === undefined) return undefined;
  const key = new RegExp(String.raw`^\s+(['"]?)${escapeRegExp(trigger)}\1\s*:\s*\{`, 'u');
  for (let line = declaredAt + 1; line < lines.length && !/^\S/u.test(lines[line] ?? ''); line += 1) {
    if (key.test(lines[line] ?? '')) return line;
  }
  return undefined;
}

function byRoute(cases: readonly RunCase[]): RunCase[][] {
  const groups = new Map<string | undefined, RunCase[]>();
  for (const entry of cases) groups.set(entry.trigger, [...(groups.get(entry.trigger) ?? []), entry]);
  return [...groups.values()];
}

function routeLens(project: EditorProject, entryLine: number | undefined, declaredAt: number, checklist: UseCaseChecklist, cases: readonly RunCase[], translate: Translator): Lens {
  const route = cases[0]?.triggerRoutes?.join(' · ');
  const expected = cases.filter(counted);
  const counts = {
    covered: expected.filter((entry) => entry.covered).length,
    expected: expected.length,
    marks: cases.map((entry) => markedName(entry, translate)).join('  '),
    date: localDateTime(new Date(checklist.modified).toISOString()),
  };
  const title = route === undefined || entryLine !== undefined ? translate('editor.lens.cases', counts) : translate('editor.lens.casesOfRoute', { ...counts, route });
  const listTitle = route === undefined ? translate('editor.cases.title', { description: checklist.action.name }) : translate('editor.cases.titleOfRoute', { description: checklist.action.name, route });
  return {
    range: lineRange(entryLine ?? declaredAt),
    command: {
      title,
      command: 'semanticCucumber.pick',
      arguments: [{ title: listTitle, placeholder: translate('editor.cases.placeholder'), items: cases.map((entry) => caseItem(project, checklist, entry, translate)) }],
    },
  };
}

function caseItem(project: EditorProject, checklist: UseCaseChecklist, entry: RunCase, translate: Translator): PickItem {
  const label = markedName(entry, translate);
  const writtenUnproven = !entry.covered && entry.written === true && entry.proof !== undefined;
  if (!entry.covered && !writtenUnproven) return { label, description: translate('editor.cases.notTested'), intention: 'uncovered' };
  const locations = checklist.scenarios
    .filter((scenario) => covers(scenario, checklist.action.name, entry))
    .map((scenario) => locationAt(path.join(project.root, scenario.feature), scenario.line - 1));
  return {
    label,
    description: writtenUnproven ? unprovenSaid(entry, translate) : translate('editor.count.scenarios', { count: entry.scenarios }),
    intention: writtenUnproven ? 'uncovered' : 'covered',
    then: { title: caseName(entry.kind, translate), command: 'semanticCucumber.showLocations', arguments: [{ locations, empty: translate('editor.cases.noScenario') }] },
  };
}

function unprovenSaid(entry: RunCase, translate: Translator): string {
  const unproven = unprovenStandingOf(entry);
  const count = entry.scenarios;
  if (unproven.standing === 'failed') return translate('editor.cases.writtenFailed', { count });
  if (unproven.standing === 'notPlayedThrough') return translate('editor.cases.writtenNotPlayedThrough', { count, ways: unproven.ways.join(', ') });
  return translate('editor.cases.writtenNotPlayed', { count });
}

function covers(scenario: RunScenario, action: string, entry: RunCase): boolean {
  const playsTheRoute = entry.trigger === undefined || (scenario.triggerChoices ?? []).some((played) => played.action === action && played.trigger === entry.trigger);
  return (scenario.actions ?? []).includes(action) && playsTheRoute && (scenario.cases ?? []).includes(entry.kind);
}

const counted = (entry: RunCase): boolean => entry.expected && entry.applies;

// Out of the score, a tick would pass for a counted case and a cross for a missing one: such a case says what the run saw.
function markedName(entry: RunCase, translate: Translator): string {
  const name = caseName(entry.kind, translate);
  if (counted(entry)) return `${entry.covered ? '✓' : '✗'} ${name}`;
  return translate(uncountedMarkOf(entry), { case: name });
}

function uncountedMarkOf(entry: RunCase): MessageKey {
  if (entry.covered) return 'editor.cases.uncountedObserved';
  return unprovenStandingOf(entry).standing === 'failed' ? 'editor.cases.uncountedFailed' : 'editor.cases.uncountedNotPlayed';
}

function caseName(kind: string, translate: Translator): string {
  try {
    return translate(`case.${kind}` as MessageKey);
  } catch {
    return kind;
  }
}
