import type { Translator } from '../../../i18n';
import { phraseSlots } from '../../../analysis/phrases/matcher';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { presentationEdits, presentationOf } from '../workspace/feature-edits';
import type { WizardOption, WizardResult } from '../protocol';
import { actorTypeOption } from '../views/view-texts';
import { walkUntilPending, type Wizard } from './wizard-walk';

export interface FeatureAt {
  readonly uri: string;
  readonly text: string;
  readonly steps: readonly ResolvedStep[];
}

export interface NameToPresent {
  readonly name: string;
  /** The types its placeholders demand; none, any actor type will do. */
  readonly demanded: readonly string[];
}

const ACTOR_IS_EXAMPLE = "Given.Actor('{actorName} is a {actorType}', …)";

/** A step names someone no step presented: the presentation to add at the top of its scenario. */
export function presentationWizard(project: EditorProject, feature: FeatureAt, step: ResolvedStep, translate: Translator): Wizard {
  const toPresent = nameToPresent(project, step, feature.steps);
  const presenting = project.declarations.find((declaration) => declaration.operation === 'ActorIs' && typeof declaration.pattern === 'string');
  const label = translate('editor.wizard.presentation.label');
  return {
    title: translate('editor.wizard.presentation.title'),
    subject: `${step.keyword} ${step.text}`,
    check: () => ({ ok: true }),
    walk: (answers) =>
      walkUntilPending(answers, (ask) => {
        if (toPresent === undefined) {
          return { current: { kind: 'blocked', id: 'who', label, question: translate('editor.wizard.presentation.nothing'), hint: translate('editor.wizard.presentation.nothingHint') } };
        }
        if (presenting === undefined) {
          return {
            current: { kind: 'blocked', id: 'who', label, question: translate('editor.wizard.presentation.noActorIs'), hint: translate('editor.wizard.presentation.noActorIsHint', { example: ACTOR_IS_EXAMPLE }) },
          };
        }
        const { name } = toPresent;
        const type = ask({
          kind: 'choice',
          id: 'who',
          label,
          question: translate('editor.wizard.presentation.question', { name }),
          hint: translate('editor.wizard.presentation.hint', { name }),
          sections: [{ options: typeOptions(project, toPresent, translate) }],
          pinned: [],
          filters: [],
          recall: (told) => translate('editor.wizard.presentation.recall', { name, type: told }),
        });
        const presentation = presentationOf(project, feature.text, name, type);
        return { summary: [translate('editor.wizard.presentation.summary', { name, step: presentation })], result: presentationEdit(feature, step, presentation) };
      }),
  };
}

/** The first name an actor placeholder of the step holds that neither its scenario nor its Background presents. */
export function nameToPresent(project: EditorProject, step: ResolvedStep, steps: readonly ResolvedStep[]): NameToPresent | undefined {
  const presented = project.presentedNames(step, steps);
  const demandedByName = new Map<string, string[]>();
  for (const match of step.played[0]?.matches ?? []) {
    if (typeof match.declaration.pattern !== 'string') continue;
    phraseSlots(match.declaration.pattern).forEach((slot, index) => {
      const value = match.values[index];
      if (value === undefined || !project.isActorType(slot.typeName) || project.actorTypes.includes(value) || presented.has(value)) return;
      const demanded = demandedByName.get(value) ?? [];
      if (slot.typeName !== undefined && project.actorTypes.includes(slot.typeName)) demanded.push(slot.typeName);
      demandedByName.set(value, demanded);
    });
  }
  const [first] = demandedByName;
  return first === undefined ? undefined : { name: first[0], demanded: first[1] };
}

function typeOptions(project: EditorProject, toPresent: NameToPresent, translate: Translator): WizardOption[] {
  const types = toPresent.demanded.length === 0 ? project.actorTypes : project.actorTypes.filter((type) => toPresent.demanded.includes(type));
  return types.map((type) => actorTypeOption(project, type, translate));
}

function presentationEdit(feature: FeatureAt, step: ResolvedStep, presentation: string): WizardResult {
  const { edits, at } = presentationEdits(feature.text, feature.steps, step, presentation);
  return { edit: { changes: { [feature.uri]: edits } }, reveal: { uri: feature.uri, range: at } };
}
