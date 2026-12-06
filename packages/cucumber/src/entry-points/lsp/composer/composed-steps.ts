import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Translator } from '../../../i18n';
import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import { KEYWORD_OF } from '../../../vocabulary/steps/narrative-role';
import type { ComposedFeature } from './composed-feature';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { lineRange } from '../workspace/locations';
import { nameToPresent } from '../wizards/presentation-wizard';
import type { Command, ComposedMark, ComposedState, ComposedStep, ComposedStepRef, WizardStart } from '../protocol';
import { purposeOf } from '../workspace/step-purpose';
import { facetOf, referencesOf } from '../workspace/touched-systems';
import { revealLink, translateOr } from '../views/view-texts';

/** A step of the composer, with the one definition that reads it, when only one does. */
export interface ReadComposedStep {
  readonly view: ComposedStep;
  readonly declaration?: StepDeclaration;
}

const PLACEHOLDER = /<[^>]+>/;
const NEGATED_CHECK = /^(not[A-Z]|unchangedIn$)/;

/** The feature's Background, then the steps of the scenario composed, each read as the analysis reads it. */
export function composedSteps(project: EditorProject, feature: ComposedFeature, translate: Translator): ReadComposedStep[] {
  const steps = project.stepsOf(fileURLToPath(feature.uri), feature.text);
  const read = steps.filter((step) => step.inBackground || step.blockLine === feature.start);
  return read.flatMap((step) => {
    const keyword = step.role === undefined ? undefined : KEYWORD_OF[step.role];
    if (keyword === undefined) return [];
    const before = read.filter((other) => other.inBackground === step.inBackground ? other.line < step.line : other.inBackground);
    return [composedStep(project, feature, step, keyword, before, translate)];
  });
}

function composedStep(project: EditorProject, feature: ComposedFeature, step: ResolvedStep, keyword: ComposedStep['keyword'], before: readonly ResolvedStep[], translate: Translator): ReadComposedStep {
  const state: ComposedState = PLACEHOLDER.test(step.text) ? 'unjudged' : step.status;
  const matches = step.played[0]?.matches ?? [];
  const declaration = state !== 'unjudged' && matches.length === 1 ? matches[0]?.declaration : undefined;
  const fromBackground = step.inBackground;
  const line = fromBackground ? step.line : step.line - feature.start;
  const unpresented = state === 'semantic' ? nameToPresent(project, step, [...before, step])?.name : undefined;
  const fill = fillOf(feature, step, state, line, translate);
  const mark = fromBackground ? undefined : markOf(state, declaration);
  const view: ComposedStep = {
    line,
    keyword,
    text: step.text,
    fromBackground,
    state,
    absence: declaration === undefined ? false : isAbsence(declaration),
    ...(mark === undefined ? {} : { mark }),
    type: typeOf(project, state, declaration, translate),
    systems: declaration === undefined ? [] : systemsOf(project, declaration, translate),
    ...(declaration === undefined ? {} : useCaseOf(project, declaration)),
    ...(declaration === undefined ? {} : { definition: definitionOf(project, declaration) }),
    ...(unpresented === undefined ? {} : { warning: translate('editor.composer.unpresented', { name: unpresented }) }),
    ...(fill === undefined ? {} : { fill }),
    ...(unpresented === undefined || fromBackground ? {} : { present: startWizard(translate('editor.composer.present', { name: unpresented }), { kind: 'presentation', composed: composedRef(feature, line) }) }),
  };
  return declaration === undefined ? { view } : { view, declaration };
}

/** A step none reads is created from the composer; a plain one migrated, where the feature holds it for its Background. */
function fillOf(feature: ComposedFeature, step: ResolvedStep, state: ComposedState, line: number, translate: Translator): Command<'semanticCucumber.startWizard'> | undefined {
  if (state === 'undefined' && !step.inBackground) return startWizard(translate('editor.composer.fill'), { kind: 'definition', composed: composedRef(feature, line) });
  if (state !== 'plain') return undefined;
  const start: WizardStart = step.inBackground ? { kind: 'definition', at: { uri: feature.uri, range: lineRange(step.line) } } : { kind: 'definition', composed: composedRef(feature, line) };
  return startWizard(translate('editor.composer.migrate'), start);
}

function composedRef(feature: ComposedFeature, step: number): ComposedStepRef {
  return { ...feature.scenario, step };
}

function startWizard(title: string, start: WizardStart): Command<'semanticCucumber.startWizard'> {
  return { title, command: 'semanticCucumber.startWizard', arguments: [start] };
}

function markOf(state: ComposedState, declaration: StepDeclaration | undefined): ComposedMark | undefined {
  if (state === 'undefined') return 'fill';
  if (state === 'plain') return 'migrate';
  if (state !== 'semantic') return undefined;
  return (declaration?.leftToWrite ?? []).length === 0 ? 'done' : 'partial';
}

function typeOf(project: EditorProject, state: ComposedState, declaration: StepDeclaration | undefined, translate: Translator): string {
  if (state === 'semantic' && declaration?.operation !== undefined) return purposeOf(declaration.role, declaration.operation, referencesOf(declaration, project.systems), translate);
  return translate(`editor.composer.type.${state === 'semantic' ? 'ambiguous' : state}`);
}

function isAbsence(declaration: StepDeclaration): boolean {
  const checks = declaration.checks ?? [];
  return declaration.absent === true || (checks.length > 0 && checks.every((check) => NEGATED_CHECK.test(check.verb)));
}

function systemsOf(project: EditorProject, declaration: StepDeclaration, translate: Translator): ComposedStep['systems'] {
  return referencesOf(declaration, project.systems).flatMap(({ path: reference, system }) => {
    if (system === undefined) return [];
    const part = facetOf(reference);
    return [{ name: { text: system.variable, link: revealLink(system.file, system.line) }, kind: system.kind, kindLabel: translateOr(translate, `editor.systemKind.${system.kind}`, system.kind), ...(part === undefined ? {} : { part }) }];
  });
}

function useCaseOf(project: EditorProject, declaration: StepDeclaration): Pick<ComposedStep, 'useCase'> {
  const action = declaration.performs === undefined ? undefined : project.action(declaration.performs);
  if (action === undefined) return {};
  const site = project.useCaseSite(action.name);
  return { useCase: { name: { text: action.description, ...(site === undefined ? {} : { link: revealLink(site.file, site.line) }) }, routes: action.routes.map((route) => `${route.method} ${route.path}`) } };
}

function definitionOf(project: EditorProject, declaration: StepDeclaration): ComposedStep['definition'] {
  const file = path.join(project.root, declaration.file);
  return { text: `${path.relative(project.displayRoot, file)}:${declaration.line}`, link: revealLink(file, declaration.line - 1) };
}
