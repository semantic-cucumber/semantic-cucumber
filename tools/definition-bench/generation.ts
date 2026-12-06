import { CATALOGS, createTranslator } from '../../packages/cucumber/src/i18n';
import { fileURLToPath } from 'node:url';

import type { WizardStart, WizardStep } from '../../packages/cucumber/src/entry-points/lsp/protocol';
import { wizardAt } from '../../packages/cucumber/src/entry-points/lsp/wizards/wizard-start';
import type { Wizard, WizardAnswers } from '../../packages/cucumber/src/entry-points/lsp/wizards/wizard-walk';
import type { EditorProject } from '../../packages/cucumber/src/entry-points/lsp/workspace/editor-project';
import { definitionWizardOn, projectAt, type ExploredStart } from '../../packages/cucumber/test/entry-points/lsp/wizards/definition/paths/explored-starts';
import { writtenTexts } from '../../packages/cucumber/test/entry-points/lsp/wizards/definition/paths/written-project';

export type Generated =
  | { readonly kind: 'written'; readonly files: ReadonlyMap<string, string> }
  | { readonly kind: 'notOffered'; readonly question: string; readonly answer: string; readonly offered: readonly string[] }
  | { readonly kind: 'unanswered'; readonly question: string }
  | { readonly kind: 'blocked'; readonly question: string; readonly message: string };

const translate = createTranslator(CATALOGS.en, 'en');
const EXPLORED_FEATURE = 'explored.feature';

/**
 * The definition the assistant writes for a step of the project, its questions answered one by one as the case says:
 * an answer the assistant does not offer, a question the case does not answer, or a question that stops the walk is
 * told rather than worked around. A definition that performs a new use case leads to the assistant that declares it,
 * answered from `chained`, and the files of both are written. The feature the assistant also edits is left out: the
 * bench writes its own.
 */
export function generatedDefinition(projectDirectory: string, start: ExploredStart, answers: WizardAnswers, chained: WizardAnswers = []): Generated {
  const project = projectAt(projectDirectory);
  const definition = walked(definitionWizardOn(project, start, translate), answers);
  if (definition.kind !== 'finished') return definition;
  const written = withoutFeature(writtenTexts(definition.files));
  if (definition.next === undefined) return { kind: 'written', files: written };
  const declaration = walked(chainedWizard(project, definition.next, written), chained);
  if (declaration.kind !== 'finished') return declaration;
  return { kind: 'written', files: new Map([...written, ...writtenTexts(declaration.files)]) };
}

type Walked = Exclude<Generated, { kind: 'written' }> | { readonly kind: 'finished'; readonly files: Parameters<typeof writtenTexts>[0]; readonly next?: WizardStart };

function walked(wizard: Wizard, answers: WizardAnswers): Walked {
  const given: [string, string][] = [];
  for (;;) {
    const walk = wizard.walk(given);
    const step = walk.current;
    if (step === undefined) return { kind: 'finished', files: walk.files ?? [], ...(walk.result?.next === undefined ? {} : { next: walk.result.next }) };
    if (step.kind === 'blocked') return { kind: 'blocked', question: step.id, message: blockedMessageOf(step) };
    const answer = answers.find(([question]) => question === step.id)?.[1];
    if (answer === undefined) return { kind: 'unanswered', question: step.id };
    const offered = optionsOf(step);
    if (offered !== undefined && !offered.includes(answer)) return { kind: 'notOffered', question: step.id, answer, offered };
    given.push([step.id, answer]);
  }
}

/** The assistant the definition leads to, on the steps file as the definition left it, which the editor holds unsaved. */
function chainedWizard(project: EditorProject, next: WizardStart, written: ReadonlyMap<string, string>): Wizard {
  const documents = {
    featureOf: () => undefined,
    textOf: (uri: string) => written.get(fileURLToPath(uri)) ?? project.textOf(fileURLToPath(uri)),
  };
  return wizardAt(next, project, documents, translate);
}

function withoutFeature(files: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
  return new Map([...files].filter(([file]) => !file.endsWith(EXPLORED_FEATURE)));
}

/** The ids a choice offers; a text or a checks question takes what the case gives. */
function optionsOf(step: WizardStep): readonly string[] | undefined {
  if (step.kind !== 'choice') return undefined;
  return [...step.sections.flatMap((section) => section.options), ...step.pinned].map((option) => option.id);
}

function blockedMessageOf(step: Extract<WizardStep, { kind: 'blocked' }>): string {
  return [step.question, step.hint].filter((part) => part !== undefined && part !== '').join(' — ');
}
