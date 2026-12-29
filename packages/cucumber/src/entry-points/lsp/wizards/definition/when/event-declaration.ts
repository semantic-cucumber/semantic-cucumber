import fs from 'node:fs';
import path from 'node:path';
import type { Translator } from '../../../../../i18n';
import { camelCase } from '../../../../../authoring/planning/naming';
import { USE_CASE_NAME } from '../../../../../authoring/planning/use-case-name';
import { eventsFileOf, withEventDeclared, type NewEvent } from '../../../../../authoring/templates/event-source';
import type { EditorProject } from '../../../workspace/editor-project';
import { uriOf } from '../../../workspace/locations';
import type { FileWritten } from '../../../workspace/workspace-edits';
import type { WizardAnswers, AskedStep, StepGroup } from '../../wizard-walk';
import { semanticsDirOf } from '../systems/system-declaration';

export const NEW_EVENT = 'new';

const PRODUCER = /^[\w.-]+$/;
const WIRE_NAME = /^\S+$/;
const EVENT_STEPS = 4;

type DeclaredEvent = ReturnType<EditorProject['declaredMessages']>[number];

/** The event a step delivers: its constant, the file it is imported from, and what declaring it writes, when new. */
export interface EventPicked {
  readonly name: string;
  readonly file: string;
  readonly declared?: { readonly files: readonly FileWritten[] };
}

/** One the project declares, grouped by the service that publishes it, or a new one: asked at once when none is. */
export function eventPicked(ask: (step: AskedStep) => string, project: EditorProject, translate: Translator): EventPicked {
  const events = project.declaredMessages();
  const chosen = events.length === 0 ? NEW_EVENT : ask(eventStep(events, translate));
  const known = events.find((event) => event.name === chosen);
  if (known !== undefined) return { name: known.name, file: known.file };
  const event = newEventAsked(ask, events, translate);
  const file = eventsFileOf(event.producer, semanticsDirOf(project));
  const before = fs.existsSync(file) ? project.textOf(file) : undefined;
  const why = translate('editor.wizard.files.event', { name: event.name });
  return { name: event.name, file, declared: { files: [{ uri: uriOf(file), ...(before === undefined ? {} : { before }), after: withEventDeclared(before, event), why }] } };
}

function eventStep(events: readonly DeclaredEvent[], translate: Translator): AskedStep {
  const producers = [...new Set(events.map((event) => event.producer ?? ''))].sort();
  return {
    kind: 'choice',
    id: 'event',
    label: translate('editor.wizard.definition.event.label'),
    question: translate('editor.wizard.definition.event.question'),
    sections: producers.map((producer) => ({
      ...(producer === '' ? {} : { label: producer }),
      options: events.filter((event) => (event.producer ?? '') === producer).map((event) => ({ id: event.name, label: event.name, description: `${event.id} · ${event.topic}`, tags: [] })),
    })),
    pinned: [{ id: NEW_EVENT, label: translate('editor.wizard.definition.event.new'), tags: [] }],
    filters: [],
    recall: (_told, answer) => (answer === NEW_EVENT ? translate('editor.wizard.definition.event.newRecall') : translate('editor.wizard.definition.event.recall', { name: answer })),
  };
}

/** Who publishes it, on which topic, under which names: what `generate use-case --new-message` asks. */
function newEventAsked(ask: (step: AskedStep) => string, events: readonly DeclaredEvent[], translate: Translator): NewEvent {
  const producers = [...new Set(events.flatMap((event) => (event.producer === undefined ? [] : [event.producer])))].sort();
  const producer = pickedOrTyped(ask, producers, 'eventProducer', 'newProducer', eventGroup(1, translate), translate);
  const topics = [...new Set(events.filter((event) => event.producer === producer).map((event) => event.topic))].sort();
  const topic = pickedOrTyped(ask, topics, 'eventTopic', 'newTopic', eventGroup(2, translate), translate);
  const id = ask(textStep('eventId', '', eventGroup(3, translate), translate, (told) => translate('editor.wizard.definition.event.eventId.recall', { id: told }))).trim();
  const name = ask(textStep('eventConstant', camelCase(id), eventGroup(4, translate), translate, (told) => translate('editor.wizard.definition.event.eventConstant.recall', { name: told }))).trim();
  return { producer, topic, id, name };
}

function eventGroup(position: number, translate: Translator): StepGroup {
  return { key: NEW_EVENT, title: translate('editor.wizard.definition.event.heading'), position, count: EVENT_STEPS };
}

function pickedOrTyped(ask: (step: AskedStep) => string, known: readonly string[], choiceId: 'eventProducer' | 'eventTopic', typedId: 'newProducer' | 'newTopic', group: StepGroup, translate: Translator): string {
  const recall = (told: string) => translate(`editor.wizard.definition.event.${choiceId}.recall`, { value: told });
  const chosen =
    known.length === 0
      ? NEW_EVENT
      : ask({
          kind: 'choice',
          id: choiceId,
          label: translate(`editor.wizard.definition.event.${choiceId}.label`),
          question: translate(`editor.wizard.definition.event.${choiceId}.question`),
          sections: [{ options: known.map((value) => ({ id: value, label: value, tags: [] })) }],
          pinned: [{ id: NEW_EVENT, label: translate(`editor.wizard.definition.event.${typedId}.label`), tags: [] }],
          filters: [],
          group,
          recall: (told, answer) => (answer === NEW_EVENT ? '' : recall(told)),
        });
  return chosen !== NEW_EVENT ? chosen : ask(textStep(typedId, '', group, translate, recall)).trim();
}

function textStep(id: 'eventId' | 'eventConstant' | 'newProducer' | 'newTopic', value: string, group: StepGroup, translate: Translator, recall: (told: string) => string): AskedStep {
  return {
    kind: 'text',
    id,
    label: translate(`editor.wizard.definition.event.${id}.label`),
    question: translate(`editor.wizard.definition.event.${id}.question`),
    hint: translate(`editor.wizard.definition.event.${id}.hint`),
    value,
    chips: [],
    multiline: false,
    group,
    recall: (told) => recall(told.trim()),
  };
}

/** What is typed for a new event, refused as `generate use-case` refuses it; the topic is the one the walk last chose. */
export function eventDeclaredCheck(project: EditorProject, step: string, value: string, answers: WizardAnswers, translate: Translator): { ok: boolean; message?: string } | undefined {
  const typed = value.trim();
  const shown = (file: string) => path.relative(project.displayRoot, file);
  switch (step) {
    case 'newProducer':
      return PRODUCER.test(typed) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.event.newProducer.invalid') };
    case 'newTopic':
      return WIRE_NAME.test(typed) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.event.newTopic.invalid') };
    case 'eventId': {
      if (!WIRE_NAME.test(typed)) return { ok: false, message: translate('editor.wizard.definition.event.eventId.invalid') };
      const topic = topicAnswered(answers);
      const carried = project.declaredMessages().find((event) => event.topic === topic && event.id === typed);
      return carried === undefined ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.event.eventId.taken', { topic: carried.topic, id: typed, name: carried.name, file: shown(carried.file) }) };
    }
    case 'eventConstant': {
      if (!USE_CASE_NAME.test(typed)) return { ok: false, message: translate('editor.wizard.definition.event.eventConstant.invalid') };
      const declared = project.declaredMessages().find((event) => event.name === typed);
      return declared === undefined ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.event.eventConstant.taken', { name: typed, file: shown(declared.file) }) };
    }
    default:
      return undefined;
  }
}

function topicAnswered(answers: WizardAnswers): string | undefined {
  const given = new Map(answers);
  const chosen = given.get('eventTopic');
  return chosen === undefined || chosen === NEW_EVENT ? given.get('newTopic') : chosen;
}
