import type { Translator } from '../../../../i18n';
import { actorTypeDeclared, type ActorTypeDraft } from './actor-declaration';
import { playedOf, type DefinitionContext } from './definition-context';
import type { EditorProject } from '../../workspace/editor-project';
import { actorsNamedInStep, speaksInFirstPerson, unpresentedName, type StepActor } from '../../workspace/step-actors';
import { actorIntention, actorTypeOption } from '../../views/view-texts';
import { Pending, type AskedStep } from '../wizard-walk';

const REWRITE = 'rewrite';

/** Who acts, in the step as it will read. */
export interface Acting {
  readonly text: string;
  readonly acting: StepActor;
  readonly rewrittenStep?: string;
  readonly introduces?: { readonly name: string; readonly typeName: string };
  readonly declaresActor?: ActorTypeDraft;
}

/**
 * Who acts — the actor the step names, by its type or by a name its scenario introduced; several, the author says which;
 * a name never presented, the author says who it is and the scenario presents it; none, the author rewrites the step
 * with one, names never guessed.
 */
export function actingAsked(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Acting {
  let text = context.stepText;
  let rewritten: string | undefined;
  let actors = actorsNamedInStep(text, project.actorTypes, context.introduced);
  if (actors.length === 0) {
    const name = unpresentedName(text, project.actorTypes, context.introduced);
    const typeName = name === undefined ? REWRITE : ask(introduceStep(project, name, translate));
    if (name !== undefined && typeName !== REWRITE) {
      const start = text.indexOf(name);
      return { text, acting: { word: name, typeName, kind: 'named', start, end: start + name.length }, introduces: { name, typeName } };
    }
    const declared = name === undefined ? newActorType(ask, project, text, true, translate) : undefined;
    if (declared !== undefined) return declared;
    rewritten = ask(actorStep(project, context, context.outline?.written ?? context.stepText, translate)).trim();
    text = playedOf(context, rewritten);
    actors = actorsNamedInStep(text, project.actorTypes, context.introduced);
    if (actors.length === 0) {
      const declaredInRewrite = newActorType(ask, project, text, false, translate);
      if (declaredInRewrite !== undefined) return { ...declaredInRewrite, rewrittenStep: rewritten };
      throw new Pending(actorStep(project, context, rewritten, translate));
    }
  }
  const acting = actors.length === 1 ? actors[0]! : actors[Number(ask(actingStep(project, actors, translate)))]!;
  return { text, acting, ...(rewritten === undefined || text === context.stepText ? {} : { rewrittenStep: rewritten }) };
}

/**
 * The step's subject, a type the project does not declare yet: declared in passing, if the author says so. Once the
 * author has rewritten the step, rewriting it again is Back, never an answer the walk would hand back to the same text.
 */
function newActorType(ask: (step: AskedStep) => string, project: EditorProject, text: string, offersRewrite: boolean, translate: Translator): Acting | undefined {
  const subject = undeclaredSubject(project, text);
  if (subject === undefined) return undefined;
  const typeName = ask({
    kind: 'choice',
    // Asked twice in one walk, before and after a rewrite: one id would hand the first answer to the second.
    id: offersRewrite ? 'newActorType' : 'rewrittenActorType',
    label: translate('editor.wizard.definition.actorStep.label'),
    question: translate(project.actorTypes.length === 0 ? 'editor.wizard.definition.newActorType.questionNone' : 'editor.wizard.definition.newActorType.questionUnknown'),
    hint: translate('editor.wizard.definition.newActorType.hint'),
    sections: [{ options: [{ id: subject, label: subject, tags: [] }] }],
    pinned: offersRewrite ? [{ id: REWRITE, label: translate('editor.wizard.definition.rewrite'), tags: [] }] : [],
    filters: [],
    recall: (told, answer) => (answer === REWRITE ? '' : translate('editor.wizard.definition.newActorType.recall', { type: told })),
  });
  if (typeName === REWRITE) return undefined;
  const declaresActor = actorTypeDeclared(ask, project, typeName, translate);
  const start = new RegExp(`\\b${typeName}\\b`).exec(text)?.index ?? text.indexOf(typeName);
  return { text, acting: { word: typeName, typeName, kind: 'type', start, end: start + typeName.length }, declaresActor };
}

// The subject only: « the order » further on is what the actor acts upon, never who acts. A word with an accent is
// left to a rewrite: the declaration of a type names its class and file from ASCII words, and would cut it short.
const SUBJECT = /^(?:(?:an?|the|les?|la|une?)\s+|l['’])([a-z][\w-]*)(?![\p{L}\p{N}])/iu;

/** The word after the article the step opens with, when it is no type the project declares: who acts, maybe. */
function undeclaredSubject(project: EditorProject, text: string): string | undefined {
  const subject = SUBJECT.exec(text)?.[1];
  return subject === undefined || project.actorTypes.includes(subject) ? undefined : subject;
}

/** What the step typed says of who acts, as it is typed. */
export function actingCheck(project: EditorProject, context: DefinitionContext, value: string, translate: Translator): { ok: boolean; message: string } {
  const actors = actorsNamedInStep(value, project.actorTypes, context.introduced);
  const subject = actors.length === 0 ? undeclaredSubject(project, value.trim()) : undefined;
  if (subject !== undefined) return { ok: true, message: translate('editor.wizard.definition.actorStep.newType', { type: subject }) };
  if (actors.length === 0) return { ok: false, message: translate('editor.wizard.definition.actorStep.none') };
  return { ok: true, message: actors.length === 1 ? translate('editor.wizard.definition.actorStep.one', { actor: actors[0]!.word }) : translate('editor.wizard.definition.actorStep.several') };
}

function introduceStep(project: EditorProject, name: string, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: 'introduce',
    label: translate('editor.wizard.presentation.label'),
    question: translate('editor.wizard.definition.introduce.question', { name }),
    hint: translate('editor.wizard.presentation.hint', { name }),
    sections: [{ options: project.actorTypes.map((type) => actorTypeOption(project, type, translate)) }],
    pinned: [{ id: REWRITE, label: translate('editor.wizard.definition.rewrite'), tags: [] }],
    filters: [],
    recall: (told, answer) => (answer === REWRITE ? '' : translate('editor.wizard.presentation.recall', { name, type: told })),
  };
}

function actorStep(project: EditorProject, context: DefinitionContext, value: string, translate: Translator): AskedStep {
  return {
    kind: 'text',
    id: 'actorStep',
    label: translate('editor.wizard.definition.actorStep.stepLabel'),
    question: translate('editor.wizard.definition.actorStep.question'),
    hint: translate(speaksInFirstPerson(context.stepText) ? 'editor.wizard.definition.actorStep.firstPerson' : 'editor.wizard.definition.actorStep.hint'),
    value,
    chips: [
      { label: translate('editor.wizard.definition.actorStep.roles'), chips: project.actorTypes.map((type) => ({ label: type, title: translate('editor.wizard.definition.actorStep.role', { type }) })) },
      ...(context.introduced.size === 0
        ? []
        : [{ label: translate('editor.wizard.definition.actorStep.names'), chips: [...context.introduced].map(([name, type]) => ({ label: name, title: translate('editor.wizard.definition.actorStep.name', { name, type }) })) }]),
    ],
    multiline: false,
    checkedOnAnswer: true,
    recall: (told) => translate('editor.wizard.definition.actorStep.recall', { step: told.trim() }),
  };
}

function actingStep(project: EditorProject, actors: readonly StepActor[], translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: 'acting',
    label: translate('editor.wizard.definition.acting.label'),
    question: translate('editor.wizard.definition.acting.question'),
    sections: [
      {
        options: actors.map((actor, index) => ({
          id: String(index),
          label: actor.word,
          description: actor.kind === 'named' ? translate('editor.wizard.definition.acting.named', { type: actor.typeName }) : translate('editor.wizard.definition.acting.role'),
          intention: actorIntention(project.kindOf(actor.typeName)),
          tags: [],
        })),
      },
    ],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.acting.recall', { actor: told }),
  };
}
