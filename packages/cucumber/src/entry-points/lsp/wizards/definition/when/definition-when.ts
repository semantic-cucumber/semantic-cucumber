import type { Translator } from '../../../../../i18n';
import type { ActionDeclaration } from '../../../../../analysis/declarations/actions';
import { execParametersOf } from '../../../../../analysis/declarations/exec-parameters';
import { inferPhrase, openToAnyActor, phrasePattern } from '../../../../../authoring/planning/phrase-inference';
import { specifierFrom } from '../../../../../authoring/source/registration';
import { actingAsked } from '../definition-acting';
import { LIBRARY, type DefinitionContext, type Shaped } from '../definition-context';
import { performingUseCasesBeside, withOperation } from '../definition-files';
import { whenOperationStep } from '../definition-operations';
import type { EditorProject } from '../../../workspace/editor-project';
import { playedUseCases, repertoireOf } from '../../../views/use-case-repertoire';
import { sketching, type AskedStep } from '../../wizard-walk';
import { routesDetail, useCaseOption } from '../use-case-option';
import { definitionSource } from '../../../../../authoring/templates/definition-source';
import { sourceStyleOf } from '../../../../../authoring/source/source-style';
import { eventPicked } from './event-declaration';

export const NEW_USE_CASE = 'new';

/** What happens: an actor plays a use case or only acts on the screen, or the application receives a message. */
export function whenShaped(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const operation = ask(whenOperationStep(project, context.stepText, translate));
  if (operation === 'MessageReceived') return eventReceived(ask, project, context, translate);
  return operation === 'ActorInteractsWithUI' ? actorInteracts(ask, project, context, translate) : actorPerforms(ask, project, context, translate);
}

/** The event delivered: one the project declares, or a new one declared on the way, imported where the step is. */
function eventReceived(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const phrase = inferPhrase(context.stepText, []);
  const spec = { keyword: 'When', operation: 'MessageReceived', pattern: phrasePattern(phrase), slots: phrase.slots, withDocString: context.withDocString } as const;
  const event = eventPicked(sketching(ask, () => ({ preview: { title: translate('editor.wizard.preview.definition'), file: '', code: definitionSource(spec, sourceStyleOf('')).text } })), project, translate);
  return {
    spec: { ...spec, event: event.name },
    ...(event.declared === undefined ? {} : { declaresEvent: event.declared }),
    relation: {
      isRelated: withOperation('action', 'MessageReceived'),
      section: translate('editor.wizard.definition.relation.receiving'),
      count: (related) => translate('editor.wizard.definition.relation.received', { count: related }),
    },
    imports: (file, source) => [{ name: 'When', specifier: LIBRARY }, { name: event.name, specifier: specifierFrom(file, event.file, source) }],
  };
}

/** Who acts, and nothing else: the gestures are the author's to write. */
function actorInteracts(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const { phrase, outcome } = actedPhrase(ask, project, context, translate);
  return {
    spec: { keyword: 'When', operation: 'ActorInteractsWithUI', pattern: phrasePattern(phrase), slots: phrase.slots },
    relation: {
      isRelated: withOperation('action', 'ActorInteractsWithUI'),
      section: translate('editor.wizard.definition.relation.interacting'),
      count: (related) => translate('editor.wizard.definition.relation.interacted', { count: related }),
    },
    ...outcome,
    imports: () => [{ name: 'When', specifier: LIBRARY }],
  };
}

/** Who acts, and the phrase it acts in, with what saying so changes in the suite. */
function actedPhrase(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator) {
  const { text, acting, rewrittenStep, introduces, declaresActor } = actingAsked(ask, project, context, translate);
  const outcome = {
    ...(rewrittenStep === undefined ? {} : { rewrittenStep }),
    ...(introduces === undefined ? {} : { introduces }),
    ...(declaresActor === undefined ? {} : { declaresActor }),
  };
  return { acting, phrase: openToAnyActor(inferPhrase(text, [], acting)), outcome };
}

/** Who acts, then the use case it plays: one of the project's, the actor's repertoire first, or a new one declared next. */
function actorPerforms(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const { acting, phrase, outcome } = actedPhrase(ask, project, context, translate);
  const name = ask(useCaseStep(project, acting.kind === 'named' ? acting.word : undefined, acting.typeName, translate));
  const action = project.action(name);
  const base = { keyword: 'When', operation: 'ActorPerforms', pattern: phrasePattern(phrase), slots: phrase.slots } as const;
  if (action === undefined) {
    return {
      spec: base,
      relation: {
        isRelated: withOperation('action', 'ActorPerforms'),
        section: translate('editor.wizard.definition.relation.performing'),
        count: (related) => translate('editor.wizard.definition.relation.performed', { count: related }),
      },
      ...outcome,
      createsUseCase: true,
      imports: () => [{ name: 'When', specifier: LIBRARY }],
    };
  }
  const site = project.useCaseSite(action.name);
  const through = triggerAsked(ask, action, translate);
  const needs = site === undefined ? undefined : execParametersOf(project.textOf(site.file), action.name);
  const needed = through === undefined ? needs?.own : needs?.byTrigger.get(through);
  return {
    spec: { ...base, action: action.name, ...(through === undefined ? {} : { actionTrigger: through }), ...(needed?.taken === true ? { actionTakesInput: true } : {}) },
    relation: {
      isRelated: performingUseCasesBeside(project, action),
      section: translate('editor.wizard.definition.relation.domain'),
      count: (related) => translate('editor.wizard.definition.relation.ofDomain', { count: related }),
    },
    ...outcome,
    imports: (file, source) => [{ name: 'When', specifier: LIBRARY }, ...(site === undefined ? [] : [{ name: action.name, specifier: specifierFrom(file, site.file, source) }])],
  };
}

/** The trigger a use case several endpoints serve is performed through: the library refuses it performed by itself. */
function triggerAsked(ask: (step: AskedStep) => string, action: ActionDeclaration, translate: Translator): string | undefined {
  const triggers = action.triggers?.map((trigger) => trigger.name) ?? action.ui?.triggers ?? [];
  if (triggers.length < 2) return triggers[0];
  return ask({
    kind: 'choice',
    id: 'trigger',
    label: translate('editor.wizard.definition.trigger.label'),
    question: translate('editor.wizard.definition.trigger.question'),
    hint: translate('editor.wizard.definition.trigger.hint', { useCase: action.name }),
    sections: [{ options: triggers.map((trigger) => ({ id: trigger, label: trigger, ...routesDetail(action.triggers?.find((declared) => declared.name === trigger)?.routes ?? []), tags: [] })) }],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.trigger.recall', { trigger: told }),
  });
}

function useCaseStep(project: EditorProject, name: string | undefined, type: string, translate: Translator): AskedStep {
  const repertoire = repertoireOf(project, type, playedUseCases(project))
    .map((entry) => entry.action)
    .sort(byName);
  const others = project.analysis.actions.filter((action) => !repertoire.includes(action)).sort(byName);
  return {
    kind: 'choice',
    id: 'action',
    label: translate('editor.wizard.definition.useCase.label'),
    question: name === undefined ? translate('editor.wizard.definition.useCase.questionOfType', { type }) : translate('editor.wizard.definition.useCase.questionOfName', { name }),
    sections: [
      ...(repertoire.length === 0 ? [] : [{ label: translate('editor.wizard.definition.useCase.repertoire', { type }), options: repertoire.map(useCaseOption) }]),
      ...(others.length === 0 ? [] : [{ label: translate(repertoire.length === 0 ? 'editor.wizard.definition.useCase.all' : 'editor.wizard.definition.useCase.others'), options: others.map(useCaseOption) }]),
    ],
    pinned: [{ id: NEW_USE_CASE, label: translate('editor.wizard.definition.useCase.new'), description: translate('editor.wizard.definition.useCase.newDescription'), tags: [] }],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.useCase.recall', { useCase: told }),
  };
}

function byName(left: ActionDeclaration, right: ActionDeclaration): number {
  return left.name.localeCompare(right.name);
}
