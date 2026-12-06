import { readGherkinLines, type GherkinLine } from '../../../analysis/sources/gherkin-lines';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { readScenarioRunLines } from '../workspace/feature-steps';
import { playedScenarioOf, scenarioStatusIn } from '../runs/run-models';
import { lineRange } from '../workspace/locations';
import { badgeOf } from '../runs/case-badges';
import type { ScenarioItem, ViewBadge } from '../protocol';
import { type FindingKind, scenarioFindings } from '../runs/run-findings';
import type { RunModels } from '../runs/run-models';
import { scenarioTree } from './scenario-tree';
import { referencesOf } from '../workspace/touched-systems';
import { systemOwner } from '../workspace/system-owner';
import type { RunExecution } from '../runs/run-models';
import type { NarrativeRole } from '../../../vocabulary/steps/narrative-role';
import { measuredEffectsOf } from '../../../model/facts/run/measured-effects';

export interface IndexedSystem {
  readonly name: string;
  readonly kind: string;
  readonly lines: readonly number[];
}

/** One played scenario — a scenario, or an example row of an outline — and what it holds, as a search reads it. */
export interface IndexedScenario {
  readonly file: string;
  /** From the folder the editor opened. */
  readonly relative: string;
  readonly name: string;
  /** 0-based, the line a run keys it by. */
  readonly line: number;
  readonly steps: number;
  /** The 0-based line of each step it plays, its background's first, with the role its keyword gives. */
  readonly stepLines: readonly { readonly line: number; readonly role: NarrativeRole | undefined }[];
  readonly tableRows: number;
  /** Each with the 0-based lines of the steps that touch it, its background's among them. */
  readonly systems: readonly IndexedSystem[];
  readonly actors: readonly string[];
  /** The descriptions of the use cases it plays. */
  readonly actions: readonly string[];
  readonly semanticSteps: number;
  readonly plainSteps: number;
  readonly undefinedSteps: number;
  readonly run?: {
    readonly status?: string;
    readonly durationMs?: number;
    readonly cases: readonly string[];
    readonly findings: readonly FindingKind[];
    readonly badge?: ViewBadge;
    /** The kinds of the systems its When changed, checked or not. */
    readonly effects: readonly string[];
  };
  /** Its name and steps, lowered: what the words typed are looked for in. */
  readonly text: string;
}

export function indexScenarios(project: EditorProject, files: readonly string[], runs: RunModels, translate: Translate<MessageKey>): IndexedScenario[] {
  return files.flatMap((file) => indexFeature(project, file, runs, translate));
}

function indexFeature(project: EditorProject, file: string, runs: RunModels, translate: Translate<MessageKey>): IndexedScenario[] {
  const text = project.textOf(file);
  const lines = text.split('\n');
  const read = readGherkinLines(text);
  const steps = project.stepsOf(file, text);
  const names = playedNames(scenarioTree(file, text, project.displayRoot, translate));
  const feature = path.relative(project.root, file);
  return readScenarioRunLines(text).map((run) => {
    const { line, blockLine } = run;
    const played = steps.filter((step) => step.inBackground || step.blockLine === blockLine);
    const found = runs.find(playedScenarioOf(feature, run));
    const status = found === undefined ? undefined : scenarioStatusIn(found);
    const name = names.get(line) ?? '';
    return {
      file,
      relative: path.relative(project.displayRoot, file),
      name,
      line,
      steps: played.length,
      stepLines: played.map((step) => ({ line: step.line, role: step.role })),
      tableRows: tableRowsOf(lines, read, blockLine),
      systems: systemsOf(project, played),
      actors: [...new Set(played.flatMap((step) => project.mentionsIn(step, steps).map((mention) => mention.type)))],
      actions: project.useCasesPlayedIn(file, text, blockLine, steps).map((name) => project.action(name)?.description ?? name),
      semanticSteps: played.filter((step) => step.status === 'semantic').length,
      plainSteps: played.filter((step) => step.status === 'plain').length,
      undefinedSteps: played.filter((step) => step.status === 'undefined' || step.status === 'ambiguous').length,
      ...(found?.execution === undefined
        ? {}
        : {
            run: {
              ...(status === undefined ? {} : { status }),
              ...(found.execution.durationMs === undefined ? {} : { durationMs: found.execution.durationMs }),
              cases: found.scenario.cases ?? [],
              findings: scenarioFindings(project, found, played, lineRange(line), translate).map((finding) => finding.kind),
              effects: effectsOf(project, found.execution),
              ...badgeIn(found.scenario, translate, status),
            },
          }),
      text: [name, ...played.map((step) => step.text)].join('\n').toLowerCase(),
    };
  });
}

function badgeIn(scenario: Parameters<typeof badgeOf>[0], translate: Translate<MessageKey>, status: string | undefined): { badge?: ViewBadge } {
  const badge = badgeOf(scenario, translate, status);
  return badge === undefined ? {} : { badge: { text: badge.label, intention: badge.intention } };
}

/** The name of each played scenario by its run line: an outline's rows named with their values. */
function playedNames(feature: ScenarioItem): Map<number, string> {
  const names = new Map<number, string>();
  for (const scenario of feature.children) {
    if (scenario.children.length === 0) names.set(scenario.range.start.line, scenario.label);
    for (const row of scenario.children) names.set(row.range.start.line, row.label);
  }
  return names;
}

function systemsOf(project: EditorProject, played: readonly ResolvedStep[]): IndexedSystem[] {
  const systems = new Map<string, { kind: string; lines: number[] }>();
  for (const step of played) {
    for (const { declaration } of step.played[0]?.matches ?? []) {
      for (const { system } of referencesOf(declaration, project.systems)) {
        if (system === undefined) continue;
        const touched = systems.get(system.variable) ?? { kind: system.kind, lines: [] };
        if (!touched.lines.includes(step.line)) touched.lines.push(step.line);
        systems.set(system.variable, touched);
      }
    }
  }
  return [...systems].map(([name, { kind, lines }]) => ({ name, kind, lines: [...lines].sort((left, right) => left - right) }));
}

/** What the run measured its When change: the effects a step checks and those nothing checks alike. */
function effectsOf(project: EditorProject, execution: RunExecution): string[] {
  const changed = measuredEffectsOf(execution);
  return [...new Set(changed.flatMap((measured) => systemOwner(measured.systemKey ?? measured.system, project.systems)?.kind ?? []))];
}

/** The rows of the data tables its steps carry, an outline's examples left out. */
function tableRowsOf(lines: readonly string[], read: readonly GherkinLine[], blockLine: number): number {
  let rows = 0;
  for (let line = blockLine + 1; line < lines.length; line++) {
    if (read[line]?.kind === 'heading') break;
    if (/^\s*\|/.test(lines[line] ?? '')) rows++;
  }
  return rows;
}
