import path from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { SCREEN_GESTURES } from '../../packages/cucumber/src/vocabulary/steps/screen-gestures';

const SUITE = path.join(import.meta.dirname, 'suite-of-actors.ts');

/** Who the actor is for the application: its class writes it, the library reads it. */
const IDENTITY: readonly string[] = ['assignRoles', 'authenticate', 'credentials', 'roles', 'scopes', 'signOut', 'unnamed'];

/** What a step may give the actor, or must keep from it. Any other name is a member of its class, `email` here. */
const GIVEN_BY_THE_STEP: readonly string[] = ['performs', 'resultOf', ...IDENTITY, ...SCREEN_GESTURES];

const GESTURES: readonly string[] = [...SCREEN_GESTURES].sort();

interface Place {
  readonly place: string;
  readonly code: string;
  readonly given: readonly string[];
  /** A member the actor has there: the exec of a screen is given no class of the project. */
  readonly member?: string;
}

const PLACES: readonly Place[] = [
  { place: 'When.ActorPerforms', code: "When.ActorPerforms('the {customer} pays', ({ customer }) => { customer.| });", given: ['performs'] },
  { place: 'another way of When.ActorPerforms', code: "When.ActorPerforms('the {customer} pays', 'cash', () => undefined).via('card', ({ customer }) => { customer.| });", given: ['performs'] },
  { place: 'When.ActorPerforms, whoever the actor is', code: "When.ActorPerforms('the {actor} pays', ({ actor }) => { actor.| });", given: ['performs'] },
  { place: 'When.ActorInteractsWithUI', code: "When.ActorInteractsWithUI('the {customer} opens the menu', ({ customer }) => { customer.| });", given: [] },
  { place: 'Given.ActorHasRoles', code: "Given.ActorHasRoles('the {customer} is a seller', ['seller'], ({ customer }) => { customer.| });", given: ['assignRoles'] },
  { place: 'Given.ActorHasAccessToScope', code: "Given.ActorHasAccessToScope('the {customer} has the order {order:scope}', ({ customer }) => { customer.| });", given: [] },
  { place: 'Given.ActorHasInvalidCredentials', code: "Given.ActorHasInvalidCredentials('the {customer} is late', 'expired', ({ customer }) => { customer.| });", given: [] },
  { place: 'the establish of a property of the actor', code: "new ActorProperty<Customer>('late', { establish: (customer) => { customer.| } });", given: [] },
  { place: 'the actor Given.Actor creates', code: "Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => { const created = Actors.create(actorName, actorType); created.| return created; });", given: [], member: 'name' },
  { place: 'Given.Fact', code: "Given.Fact('an order of {customer}').applyIn(shelf, (_shelf, { customer }) => { customer.| });", given: [] },
  { place: 'When.MessageReceived', code: "When.MessageReceived('a parcel of {customer} left', (_incoming, { customer }) => { customer.| });", given: [] },
  { place: 'Then.Result', code: "Then.Result('the {customer} is answered').of(pay, (_result, { customer }) => { customer.| });", given: [] },
  { place: 'a check of Then.Fact', code: "Then.Fact('the {customer} is known').holdsIn(shelf, () => 1, (_read, { customer }) => { customer.| });", given: ['resultOf'] },
  { place: 'the reading of a check of Then.Fact', code: "Then.Fact('the {customer} is known').holdsIn(shelf, (_shelf, { customer }) => { customer.| }, () => undefined);", given: ['resultOf'] },
  { place: 'the class of the actor', code: 'class Clerk extends Actors.Human { email = ""; greet() { this.| } }', given: IDENTITY },
  { place: 'the exec of a screen use case', code: "UseCases.create({ description: 'Open the menu', ui: { access: 'public', exec: async (customer) => { customer.| } } });", given: GESTURES, member: 'name' },
  { place: 'a function of the project', code: 'const read = (customer: Customer) => { customer.| };', given: [] },
];

/** Where a front differs: an actor of a back is given no gesture at these places. */
const PLACES_OF_A_FRONT: readonly Place[] = [
  ...PLACES.map((place) => (place.place === 'When.ActorInteractsWithUI' || place.place === 'the class of the actor' ? { ...place, given: [...place.given, ...GESTURES].sort() } : place)),
  { place: 'When.ActorInteractsWithUI, whoever the actor is', code: "When.ActorInteractsWithUI('the {actor} opens the menu', ({ actor }) => { actor.| });", given: GESTURES },
  { place: 'another way of When.ActorInteractsWithUI', code: "When.ActorInteractsWithUI('the {customer} opens the menu', 'click', () => undefined).via('key', ({ customer }) => { customer.| });", given: GESTURES },
];

const SUITE_HEAD = (actorsFrom: string): string => `
import { ActorProperty, Given, Then, UseCases, When } from '@semantic-cucumber/cucumber';
import { cacheKeys, Systems } from '@semantic-cucumber/system';
import { Actors } from '${actorsFrom}';
class Customer extends Actors.Human { email = ''; }
class Seller extends Actors.Human { email = ''; shop = ''; }
declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors { customer: Customer; seller: Seller }
  interface SemanticTypesLoaded { loaded: true }
}
const shelf = Systems.Cache.create({ name: 'shelf', keys: { orders: cacheKeys<string>('order:{id}') } });
const pay = UseCases.create({ description: 'Pay', http: { route: { method: 'POST', path: '/payments' }, access: 'authenticated', exec: (http) => http.call() } });
`;

/** The members suggested after each dot, and the errors of what surrounds them: read in the packages as built. */
function suggestionsAfterEachDot(actorsFrom: string, places: readonly Place[]): readonly (readonly string[])[] {
  const source = SUITE_HEAD(actorsFrom) + places.map(({ code, member = 'email' }, index) => `{ ${code.replace('|', `/*${index}*/${member};`)} }`).join('\n');
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: ['node'],
  };
  const read = (file: string): string | undefined => (file === SUITE ? source : ts.sys.readFile(file));
  const service = ts.createLanguageService({
    getScriptFileNames: () => [SUITE],
    getScriptVersion: () => '1',
    getScriptSnapshot: (file) => {
      const content = read(file);
      return content === undefined ? undefined : ts.ScriptSnapshot.fromString(content);
    },
    getCurrentDirectory: () => import.meta.dirname,
    getCompilationSettings: () => options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: (file) => file === SUITE || ts.sys.fileExists(file),
    readFile: read,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  });
  const errors = service.getSemanticDiagnostics(SUITE).map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '));
  expect(errors).toEqual([]);
  return places.map((_place, index) => {
    const dot = source.indexOf(`/*${index}*/`);
    return service.getCompletionsAtPosition(SUITE, dot, {})?.entries.map(({ name }) => name) ?? [];
  });
}

describe.each([
  { suite: 'a back', actorsFrom: '@semantic-cucumber/cucumber', places: PLACES },
  { suite: 'a front', actorsFrom: '@semantic-cucumber/cucumber/front', places: PLACES_OF_A_FRONT },
])('what an editor suggests on an actor of $suite', ({ actorsFrom, places }) => {
  let suggested: readonly (readonly string[])[];

  beforeAll(() => {
    suggested = suggestionsAfterEachDot(actorsFrom, places);
  }, 60_000);

  it.each(places.map(({ place, given, member = 'email' }, index) => [place, given, member, index] as const))('is what the step gives it: %s', (_place, given, member, index) => {
    expect(suggested[index]).toContain(member);
    expect(suggested[index]!.filter((name) => GIVEN_BY_THE_STEP.includes(name)).sort()).toEqual(given);
  });
});
