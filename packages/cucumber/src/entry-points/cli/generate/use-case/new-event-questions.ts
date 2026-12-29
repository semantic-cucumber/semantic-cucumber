import type { MessageKey, Translate } from '../../../../i18n';
import { shownPath } from '../../../../configuration/project/shown-path';
import { camelCase } from '../../../../authoring/planning/naming';
import { InvalidArgumentError, type Prompter } from '../questions';
import { USE_CASE_NAME } from '../../../../authoring/planning/use-case-name';
import type { NewEvent } from './use-case-plan';
import type { KnownEvent, KnownFactory, UseCaseProject } from './use-case-project';

const NEW_ENTRY = '\u0000new';
const PRODUCER = /^[\w.-]+$/;
const WIRE_NAME = /^\S+$/;

/** An event declared with the use case it triggers: who publishes it, on which topic, under which names. */
export async function askNewEvent(project: UseCaseProject, translate: Translate<MessageKey>, prompter: Prompter): Promise<NewEvent> {
  const producer = await pickedOrTyped(prompter, translate('generate.useCase.ask.producer'), producersOf(project), translate('generate.useCase.producer.new'), {
    message: translate('generate.useCase.ask.newProducer'),
    refusal: (typed) => (PRODUCER.test(typed) ? undefined : translate('generate.useCase.refused.producer')),
  });
  const topic = await pickedOrTyped(prompter, translate('generate.useCase.ask.topic'), topicsOf(project, producer), translate('generate.useCase.topic.new'), {
    message: translate('generate.useCase.ask.newTopic'),
    refusal: (typed) => (WIRE_NAME.test(typed) ? undefined : translate('generate.useCase.refused.topic')),
  });
  const id = (await prompter.input(translate('generate.useCase.ask.eventId'), undefined, { validate: (typed) => addressRefusal(project, topic, typed.trim(), translate) })).trim();
  const name = (
    await prompter.input(translate('generate.useCase.ask.eventConstant'), camelCase(id), { editable: true, validate: (typed) => constantRefusal(project, typed.trim(), translate) })
  ).trim();
  const factory = project.factories.length > 1 ? await askFactory(project, producer, translate, prompter) : undefined;
  return { producer, topic, id, name, ...(factory === undefined ? {} : { factory }) };
}

/** `--new-message inventory:inventory:StockLow`: its constant taken from its name on the wire. */
export function givenNewEvent(given: string, project: UseCaseProject): NewEvent {
  const [producer = '', topic = '', id = '', ...rest] = given.split(':').map((part) => part.trim());
  if (rest.length > 0 || !PRODUCER.test(producer) || !WIRE_NAME.test(topic) || !WIRE_NAME.test(id)) {
    throw new InvalidArgumentError('--new-message', given, ['<producer>:<topic>:<Message>']);
  }
  const name = camelCase(id);
  const declared = eventAt(project, topic, id) ?? project.events.find((event) => event.name === name);
  // night-review:start message-rename
  if (declared !== undefined) throw new InvalidArgumentError('--new-message', given, [`a message other than ${declared.name}, in ${shownPath(declared.file)}`]);
  // night-review:end
  return { producer, topic, id, name };
}

/** Each factory shown as written, with the function it names: its name alone says nothing of what it does. */
function askFactory(project: UseCaseProject, producer: string, translate: Translate<MessageKey>, prompter: Prompter): Promise<string> {
  const recommended = recommendedFactory(project, producer);
  return prompter.select(
    translate('generate.useCase.ask.factory'),
    project.factories.map((factory) => ({
      value: factory.name,
      name: factory.name === recommended ? translate('generate.useCase.factory.recommended', { name: factory.name }) : factory.name,
      description: factoryShown(factory),
    })),
    recommended,
  );
}

/** The factory the producer's events already name, the most named first; else the one named after the producer. */
function recommendedFactory(project: UseCaseProject, producer: string): string | undefined {
  const declared = new Set(project.factories.map((factory) => factory.name));
  const named = project.events.flatMap((event) => (event.producer === producer && event.factory !== undefined && declared.has(event.factory) ? [event.factory] : []));
  const mostNamed = [...new Set(named)].sort((left, right) => countOf(named, right) - countOf(named, left))[0];
  return mostNamed ?? (declared.has(producer) ? producer : undefined);
}

function countOf(values: readonly string[], value: string): number {
  return values.filter((candidate) => candidate === value).length;
}

function factoryShown(factory: KnownFactory): string {
  return [factory.written, ...(factory.code === undefined ? [] : [factory.code]), `${shownPath(factory.file)}:${factory.line}`].join('\n');
}

async function pickedOrTyped(
  prompter: Prompter,
  message: string,
  known: readonly string[],
  another: string,
  typed: { readonly message: string; readonly refusal: (typed: string) => string | undefined },
): Promise<string> {
  const chosen = known.length === 0 ? NEW_ENTRY : await prompter.select(message, [...known.map((value) => ({ value, name: value })), { value: NEW_ENTRY, name: another }]);
  if (chosen !== NEW_ENTRY) return chosen;
  return (await prompter.input(typed.message, undefined, { validate: (answer) => typed.refusal(answer.trim()) })).trim();
}

function producersOf(project: UseCaseProject): string[] {
  return [...new Set(project.events.flatMap((event) => (event.producer === undefined ? [] : [event.producer])))];
}

function topicsOf(project: UseCaseProject, producer: string): string[] {
  return [...new Set(project.events.filter((event) => event.producer === producer).map((event) => event.topic))];
}

function eventAt(project: UseCaseProject, topic: string, id: string): KnownEvent | undefined {
  return project.events.find((event) => event.topic === topic && event.id === id);
}

function addressRefusal(project: UseCaseProject, topic: string, id: string, translate: Translate<MessageKey>): string | undefined {
  if (!WIRE_NAME.test(id)) return translate('generate.useCase.refused.eventId');
  const declared = eventAt(project, topic, id);
  return declared === undefined ? undefined : translate('generate.useCase.refused.eventTaken', { name: declared.name, file: shownPath(declared.file) });
}

function constantRefusal(project: UseCaseProject, name: string, translate: Translate<MessageKey>): string | undefined {
  if (!USE_CASE_NAME.test(name)) return translate('generate.useCase.refused.name');
  const declared = project.events.find((event) => event.name === name);
  return declared === undefined ? undefined : translate('generate.useCase.refused.eventConstantTaken', { name, file: shownPath(declared.file) });
}
