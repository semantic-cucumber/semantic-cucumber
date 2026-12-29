import type { MessageKey, Translate } from '../../../../i18n';
import { pascalCase } from '../../../../authoring/planning/naming';
import { routeParameters } from '../../../../authoring/templates/use-case-source';
import type { UseCaseAnswers, UseCaseTrigger } from './use-case-plan';

/** The next step once the use case is declared: the phrase that plays it in a scenario, and for an event the tag of that scenario. */
export interface NextStepsPlaces {
  /** The steps file that already plays the domain, as the console names it. */
  readonly stepsFile?: string;
  /** The file a new event was declared in. */
  readonly eventsFile?: string;
  /** Where the channels are declared, when none declares a message factory: the event cannot be sent yet. */
  readonly missingFactoryIn?: string;
  /** The file the use case was declared in, as the console names it: a use case of the screen has its gestures to write there. */
  readonly useCasesFile?: string;
  /** The project lists no actor: no step can play the use case yet. */
  readonly noActor?: boolean;
  /** The route is not in the project's inventory: the closest routes it has, of the same method. */
  readonly outsideTheInventory?: readonly string[];
}

export function useCaseNextSteps(answers: UseCaseAnswers, translate: Translate<MessageKey>, { stepsFile, eventsFile, missingFactoryIn, useCasesFile, noActor, outsideTheInventory }: NextStepsPlaces = {}): string {
  const { trigger } = answers;
  const phrases = [trigger.kind === 'event' ? deliveringPhrase(answers, trigger.event) : performingPhrase(answers, trigger)];
  return [
    translate(trigger.kind === 'event' ? 'generate.useCase.next.delivers' : 'generate.useCase.next.performs'),
    `  ${placeOfThePhrase(trigger.kind === 'event', stepsFile, translate)}`,
    ...phrases.flatMap(([phrase, callback]) => [`    ${phrase}`, `      ${callback}`]),
    ...(isRestrictedOnANamedResource(trigger) ? [`  ${translate('generate.useCase.next.resourceScope')}`] : []),
    // An actor's performs names the use case it plays; an event triggers every handler, the tag names the one tested.
    ...(trigger.kind === 'event' ? [`  ${translate('generate.useCase.next.tag')}`, `    @use-case:${answers.name}`] : []),
    ...(trigger.kind === 'event' && trigger.newEvent !== undefined && eventsFile !== undefined
      ? [`  ${translate('generate.useCase.next.payload', { type: pascalCase(trigger.newEvent.id), file: eventsFile })}`]
      : []),
    ...(trigger.kind === 'event' && missingFactoryIn !== undefined ? missingFactory(missingFactoryIn, translate) : []),
    ...(trigger.kind === 'ui' ? [`  ${translate('generate.useCase.next.gestures', { page: trigger.page, file: useCasesFile ?? '' })}`] : []),
    // An event plays its use case with no actor.
    ...(trigger.kind !== 'event' && noActor === true ? ['', translate('generate.useCase.next.noActor')] : []),
    ...(trigger.kind === 'http' && outsideTheInventory !== undefined ? ['', outsideTheInventoryNotice(trigger.route, outsideTheInventory, translate)] : []),
  ].join('\n');
}

function outsideTheInventoryNotice(route: string, closest: readonly string[], translate: Translate<MessageKey>): string {
  const notice = translate('generate.useCase.next.outsideInventory', { route });
  return closest.length === 0 ? notice : `${notice} ${translate('generate.useCase.next.closestRoutes', { routes: closest.join(', ') })}`;
}

function placeOfThePhrase(phraseIsWritten: boolean, stepsFile: string | undefined, translate: Translate<MessageKey>): string {
  if (stepsFile === undefined) return translate(phraseIsWritten ? 'generate.useCase.next.inSteps' : 'generate.useCase.next.rewriteInSteps');
  return translate(phraseIsWritten ? 'generate.useCase.next.in' : 'generate.useCase.next.rewriteIn', { file: stepsFile });
}

function missingFactory(file: string, translate: Translate<MessageKey>): string[] {
  return [
    '',
    translate('generate.useCase.next.noFactory'),
    `  ${translate('generate.useCase.next.factoryExplained')}`,
    `  ${translate('generate.useCase.next.factoryIn', { file })}`,
    '    .withBus({ url, messageFactories: { json: (messageName, payload) => ({ type: messageName, payload }) } })',
    `  ${translate('generate.useCase.next.factoryArguments')}`,
  ];
}

// The scenario says what an actor does, and the command reads no scenario: an act drawn from the description looked ready to paste and was wrong.
const ACT_TO_REWRITE = 'does something very important';

type PlayedTrigger = Extract<UseCaseTrigger, { kind: 'http' | 'ui' }>;

// Any actor may try a use case, one the application refuses included: the phrase names no type of actor.
const ANY_ACTOR = 'actor';

function performingPhrase(answers: UseCaseAnswers, trigger: PlayedTrigger): [string, string] {
  const parameters = routeParameters(trigger.route);
  const words = [`(the ){${ANY_ACTOR}}`, ACT_TO_REWRITE, ...namedInThePhrase(parameters)].join(' ');
  const performed = parameters.length === 0 ? answers.name : `${answers.name}, { ${parameters.join(', ')} }`;
  return [`When.ActorPerforms('${words}',`, `({ ${[ANY_ACTOR, ...parameters].join(', ')} }) => ${ANY_ACTOR}.performs(${performed}));`];
}

// A restricted access may come from a role or from the scope of the resource, and only the author knows which: a resource placeholder on a role would flag every success as unjudged.
// The scope judgement reads HTTP statuses only, and a use case of the screen is judged by the page it leads to: advice on scopes would lead nowhere.
function isRestrictedOnANamedResource(trigger: UseCaseTrigger): boolean {
  return trigger.kind === 'http' && trigger.access === 'restricted' && routeParameters(trigger.route).length > 0;
}

function namedInThePhrase(parameters: readonly string[]): string[] {
  return parameters.length === 0 ? [] : ['with', parameters.map((parameter) => `{${parameter}:string}`).join(' and ')];
}

function deliveringPhrase(answers: UseCaseAnswers, event: string): [string, string] {
  return [`When.MessageReceived('${sentenceOf(answers.description)}:',`, `(incoming: MessageDelivery, { docString: payload }) => incoming.deliver(${event}, payload));`];
}

/** The description in the middle of a phrase, in a string literal. */
function sentenceOf(description: string): string {
  return `${description.charAt(0).toLowerCase()}${description.slice(1)}`.replace(/'/g, "\\'");
}
