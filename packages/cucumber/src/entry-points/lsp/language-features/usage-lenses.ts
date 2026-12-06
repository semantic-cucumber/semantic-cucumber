import path from 'node:path';
import type { Translator } from '../../../i18n';
import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import type { SystemSite } from '../../../analysis/declarations/system-sites';
import type { EditorProject, FeatureStepAt } from '../workspace/editor-project';
import { capitalizeFirst } from '../../../support/text/capitalize-first';
import { caseChecklistLens } from './case-checklist';
import type { Lens } from './code-lenses';
import type { Shows } from '../workspace/display-settings';
import { lineRange, locationAt, uriOf } from '../workspace/locations';
import type { Location } from '../protocol';
import { readFeatureBlocks } from '../workspace/feature-steps';
import type { RunModels } from '../runs/run-models';
import { siblingSteps } from './sibling-steps';
import { referencesOf } from '../workspace/touched-systems';

/**
 * Above each step definition, use case, system and actor class of a file, the feature steps and scenarios that use
 * it, listed on a click; an unused one says so: code nothing exercises.
 */
export function usageLenses(project: EditorProject, file: string, runs: RunModels, translate: Translator, shows: Shows): Lens[] {
  const declarations = project.declarations.filter((declaration) => path.join(project.root, declaration.file) === file);
  const useCases = project.useCaseSites().filter((site) => site.file === file);
  const actorClasses = project.actorClassSites().filter((site) => site.file === file);
  const usages = shows('code.usageLenses');
  const actorViews = shows('code.actorViewLens');
  return [
    ...(usages ? declarations.map((declaration) => definitionLens(project, declaration, translate)) : []),
    ...(shows('code.siblingLens') ? declarations.flatMap((declaration) => siblingLens(project, declaration, translate)) : []),
    ...(usages ? useCases.map((site) => useCaseLens(project, site.name, site.line, translate)) : []),
    ...(shows('code.caseChecklist') ? useCases.flatMap((site) => caseChecklistLens(project, site, runs, translate)) : []),
    ...(usages ? project.systems.filter((system) => system.file === file).flatMap((system) => systemLenses(project, system, translate)) : []),
    ...(usages ? actorClasses.map((site) => actorLens(project, site.type, site.line, translate)) : []),
    ...(actorViews ? actorClasses.map((site) => actorViewLens(site.line, site.type, translate('editor.lens.actorView'))) : []),
    ...(actorViews ? project.actorRosterSites().filter((site) => site.file === file).map((site) => actorViewLens(site.line, 'all', translate('editor.lens.allActors'))) : []),
    ...(actorViews ? actorEntryLenses(project, file, translate) : []),
  ].sort((left, right) => left.range.start.line - right.range.start.line);
}

function definitionLens(project: EditorProject, declaration: StepDeclaration, translate: Translator): Lens {
  const steps = project.stepsReading(declaration);
  const title =
    steps.length === 0
      ? translate('editor.lens.unused')
      : `${translate('editor.count.steps', { count: steps.length })} · ${translate('editor.count.scenarios', { count: scenarioCount(steps) })}`;
  return showLocations(declaration.line - 1, title, steps.map(stepLocation), translate('editor.lens.noStep'));
}

/** Variants and counterparts on the same part: the rest of the system is too loose a kinship to list. */
function siblingLens(project: EditorProject, declaration: StepDeclaration, translate: Translator): Lens[] {
  const groups = siblingSteps(declaration, project.declarations, project.systems, (other) => project.usesOf(other));
  const siblings = [...new Set(groups.flatMap((group) => [...group.variants, ...group.counterparts].map((sibling) => sibling.declaration)))].sort(
    (left, right) => left.file.localeCompare(right.file) || left.line - right.line,
  );
  if (siblings.length === 0) return [];
  const locations = siblings.map((sibling) => locationAt(path.join(project.root, sibling.file), sibling.line - 1));
  return [showLocations(declaration.line - 1, translate('editor.lens.siblings', { count: siblings.length }), locations, translate('editor.lens.noSibling'))];
}

function useCaseLens(project: EditorProject, name: string, line: number, translate: Translator): Lens {
  const headings = scenariosPlaying(project, name);
  const title = headings.length === 0 ? translate('editor.lens.neverPlayed') : translate('editor.lens.played', { count: headings.length });
  return showLocations(line, title, headings, translate('editor.lens.noScenario'));
}

/** Each scenario that plays it, once: a Background that performs it or delivers its event plays it in every scenario. */
function scenariosPlaying(project: EditorProject, name: string): Location[] {
  return project.features().flatMap(({ file, steps }) => {
    const text = project.textOf(file);
    return readFeatureBlocks(text)
      .filter((block) => block.kind === 'scenario' && project.useCasesPlayedIn(file, text, block.line, steps).includes(name))
      .map((block) => locationAt(file, block.line));
  });
}

/** Set up by Givens, checked by Thens: two lenses, so that each click lists only its own steps. */
function systemLenses(project: EditorProject, system: SystemSite, translate: Translator): Lens[] {
  const touching = (role: string) => project.stepsWhere((step) => (step.played[0]?.matches ?? []).some(({ declaration }) => declaration.role === role && referencesOf(declaration, project.systems).some((reference) => reference.system === system)));
  const setUp = touching('context');
  const checked = touching('outcome');
  if (setUp.length === 0 && checked.length === 0) return [showLocations(system.line, translate('editor.lens.systemUnused'), [], translate('editor.lens.noStep'))];
  return [
    ...(setUp.length === 0 ? [] : [showLocations(system.line, translate('editor.lens.setUpIn', { count: scenarioCount(setUp) }), setUp.map(stepLocation), translate('editor.lens.noStep'))]),
    ...(checked.length === 0 ? [] : [showLocations(system.line, translate('editor.lens.checkedIn', { count: scenarioCount(checked) }), checked.map(stepLocation), translate('editor.lens.noStep'))]),
  ];
}

/** Entries sharing a line, with each other or with the map's own lens, are told apart by name. */
function actorEntryLenses(project: EditorProject, file: string, translate: Translator): Lens[] {
  const entries = project.actorEntrySites().filter((site) => site.file === file);
  const rosterLines = new Set(project.actorRosterSites().filter((site) => site.file === file).map((site) => site.line));
  const shared = (line: number) => rosterLines.has(line) || entries.filter((entry) => entry.line === line).length > 1;
  return entries.map((entry) =>
    actorViewLens(entry.line, entry.name, shared(entry.line) ? translate('editor.lens.actorViewOf', { actor: capitalizeFirst(entry.name) }) : translate('editor.lens.actorView')),
  );
}

function actorViewLens(line: number, target: string, title: string): Lens {
  return { range: lineRange(line), command: { title, command: 'semanticCucumber.openView', arguments: [{ kind: 'actors', target }] } };
}

function actorLens(project: EditorProject, type: string, line: number, translate: Translator): Lens {
  const appearances = stepsNaming(project, type);
  const count = scenarioCount(appearances);
  const title = count === 0 ? translate('editor.lens.appearsNowhere') : translate('editor.lens.appearsIn', { count });
  return showLocations(line, title, appearances.map(stepLocation), translate('editor.lens.noStep'));
}

/** The scenarios where a step names the actor, whatever it does there: the count the actor's class and view both show. */
export function scenariosNaming(project: EditorProject, type: string): number {
  return scenarioCount(stepsNaming(project, type));
}

function stepsNaming(project: EditorProject, type: string): FeatureStepAt[] {
  return project.stepsWhere(() => true).filter(({ step, steps }) => project.mentionsIn(step, steps).some((mention) => mention.type === type));
}

/** A background step plays in every scenario of its feature. */
function scenarioCount(steps: readonly FeatureStepAt[]): number {
  const scenarios = new Set<string>();
  for (const { file, step, steps: ofFeature } of steps) {
    const blocks = step.inBackground ? ofFeature.filter((other) => !other.inBackground).map((other) => other.blockLine) : [step.blockLine];
    for (const block of blocks) scenarios.add(`${file}:${block}`);
  }
  return scenarios.size;
}

const stepLocation = ({ file, step }: FeatureStepAt): Location => ({ uri: uriOf(file), range: lineRange(step.line, step.textStart, step.textEnd) });

function showLocations(line: number, title: string, locations: readonly Location[], empty: string): Lens {
  return { range: lineRange(line), command: { title, command: 'semanticCucumber.showLocations', arguments: [{ locations, empty }] } };
}
