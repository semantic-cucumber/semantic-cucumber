import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { definitionWizard, type DefinitionKeyword } from '../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../src/entry-points/lsp/protocol';
import { FEATURES, fixtureProject, SOURCES, type FixtureFile } from './fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function wizardOn(keyword: DefinitionKeyword, stepText: string, options: { sources?: readonly FixtureFile[]; features?: readonly FixtureFile[]; introduced?: ReadonlyMap<string, string> } = {}) {
  const { root, project } = fixtureProject(options.sources ?? SOURCES, options.features ?? FEATURES);
  roots.push(root);
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    ${keyword} ${stepText}\n`, line: 3 };
  return { root, wizard: definitionWizard(project, { keyword, stepText, introduced: options.introduced ?? new Map(), withDocString: false, feature }, translate) };
}

const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);
const pinnedLabels = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.pinned.map((option) => option.label) : []);

interface Written {
  readonly uri: string;
  readonly text: string;
  readonly created: boolean;
}

/** Each file the edit writes, with its text once written, whether it changes or creates it. */
function filesOf(edit: unknown): Written[] {
  const { changes, documentChanges } = edit as { changes?: Record<string, { newText: string }[]>; documentChanges?: ({ kind: 'create'; uri: string } | { textDocument: { uri: string }; edits: { newText: string }[] })[] };
  if (changes !== undefined) return Object.entries(changes).map(([uri, edits]) => ({ uri, text: edits[0]?.newText ?? '', created: false }));
  const created = new Set((documentChanges ?? []).flatMap((change) => ('kind' in change ? [change.uri] : [])));
  return (documentChanges ?? []).flatMap((change) => ('textDocument' in change ? [{ uri: change.textDocument.uri, text: change.edits[0]?.newText ?? '', created: created.has(change.textDocument.uri) }] : []));
}

const fileIn = (edit: unknown, root: string, relative: string) => filesOf(edit).find((file) => file.uri === uriOf(path.join(root, relative)));

const PRESENTING: FixtureFile = {
  path: 'steps/actor.steps.ts',
  text: "import { Given, Actors } from '@semantic-cucumber/cucumber';\nGiven.Actor('{actorName} is a(n) {actorType}', ({ actorName, actorType }) => Actors.create(actorName, actorType));",
};

describe('presenting an actor', () => {
  it('presents an actor of a known type by the definition every presentation shares', () => {
    const { root, wizard: given } = wizardOn('Given', 'Carol is a customer');
    const walk = given.walk([['intent', 'declareActor'], ['file', 'steps/state.steps.ts']]);

    expect(optionIds(given.walk([]).current)[0]).toBe('declareActor');
    expect(given.walk([['intent', 'declareActor']]).current).toMatchObject({ id: 'file' });
    expect(given.walk([['intent', 'declareActor']]).preview?.code).toBe("Given.Actor(\n  '{actorName} is a(n) {actorType}',\n  ({ actorName, actorType }) => Actors.create(actorName, actorType),\n);");
    expect(filesOf(walk.result?.edit).map((file) => file.uri)).toEqual([uriOf(path.join(root, 'steps/state.steps.ts'))]);
    expect(fileIn(walk.result?.edit, root, 'steps/state.steps.ts')?.text).toContain("import { Actors, Given, Then } from '@semantic-cucumber/cucumber';");
  });

  it('declares a type the project does not know yet: its nature asked, its class written among the actors, registered in initSemantics', () => {
    const { root, wizard: given } = wizardOn('Given', 'Carol is a partner');
    const nature = given.walk([['intent', 'declareActor']]).current;
    const walk = given.walk([['intent', 'declareActor'], ['nature', 'Human'], ['file', 'steps/state.steps.ts']]);
    const declared = fileIn(walk.result?.edit, root, 'semantics/actors/partner.actor.ts');
    const init = fileIn(walk.result?.edit, root, 'semantics/init.ts');

    expect(nature).toMatchObject({ id: 'nature', question: 'What is a partner?' });
    expect(optionIds(nature)).toEqual(['Human', 'Anonymous', 'Service', 'Consumer', 'Cron', 'Webhook', 'System']);
    expect(declared).toEqual({ uri: uriOf(path.join(root, 'semantics/actors/partner.actor.ts')), text: "import { Actors } from '@semantic-cucumber/cucumber';\n\nexport class Partner extends Actors.Human {}\n", created: true });
    expect(init?.text).toContain('partner: Partner');
    expect(init?.text).toContain("import { Partner } from './actors/partner.actor';");
    expect(walk.files?.map((file) => [file.path, file.why])).toEqual(expect.arrayContaining([
      ['semantics/actors/partner.actor.ts', 'Declares the type partner: class Partner.'],
      ['semantics/init.ts', 'Registers partner among the actors, so that scenarios can name it.'],
    ]));
  });

  it('declares only the type when the project already presents actors, and an anonymous one with no class', () => {
    const { root, wizard: given } = wizardOn('Given', 'Carol is a visitor', { sources: [...SOURCES, PRESENTING] });
    const walk = given.walk([['intent', 'declareActor'], ['nature', 'Anonymous']]);
    const init = fileIn(walk.result?.edit, root, 'semantics/init.ts');

    expect(walk.current).toBeUndefined();
    expect(walk.preview).toEqual({ title: 'Actor preview', file: 'semantics/init.ts', code: 'visitor: Actors.Anonymous' });
    expect(filesOf(walk.result?.edit).map((file) => file.uri)).toEqual([uriOf(path.join(root, 'semantics/init.ts')), uriOf(path.join(root, 'semantics/semantic-types.generated.ts'))]);
    expect(init?.text).toContain('visitor: Actors.Anonymous');
    expect(init?.text).toContain("import { Actors, initSemantics } from '@semantic-cucumber/cucumber';");
    expect(walk.files?.map((file) => [file.path, file.why])).toEqual([
      ['semantics/init.ts', 'Declares the type visitor among the actors, as Actors.Anonymous.'],
      ['semantics/semantic-types.generated.ts', 'Types visitor in the callbacks, as run and check would.'],
    ]);
  });

  it('says how a presentation reads when the step is not one', () => {
    expect(wizardOn('Given', 'Carol joins the team').wizard.walk([['intent', 'declareActor']]).current).toMatchObject({ kind: 'blocked', question: 'A presentation reads: Carol is a merchandiser.' });
  });

  it('offers a front the natures of a person only, and imports the actors of the front wherever it writes them', () => {
    const front = SOURCES.map((source) => ({ ...source, text: source.text.replace('initSemantics({ ', "initSemantics({ infra: front({ baseUrl: '' }), ").replace("Actors } from '@semantic-cucumber/cucumber'", "Actors } from '@semantic-cucumber/cucumber/front'") }));
    const { root, wizard: given } = wizardOn('Given', 'Carol is a partner', { sources: front });
    const human = given.walk([['intent', 'declareActor'], ['nature', 'Human'], ['file', 'steps/state.steps.ts']]).result?.edit;
    const anonymous = given.walk([['intent', 'declareActor'], ['nature', 'Anonymous'], ['file', 'steps/state.steps.ts']]).result?.edit;
    const fromTheFront = "import { Actors } from '@semantic-cucumber/cucumber/front';";

    expect(optionIds(given.walk([['intent', 'declareActor']]).current)).toEqual(['Human', 'Anonymous']);
    expect(fileIn(human, root, 'semantics/actors/partner.actor.ts')?.text).toContain(fromTheFront);
    expect(fileIn(human, root, 'steps/state.steps.ts')?.text).toContain(fromTheFront);
    expect(fileIn(anonymous, root, 'semantics/init.ts')?.text).toContain(fromTheFront);
  });

  it('says that a type is written as for a back when the infra does not tell what the suite is', () => {
    const { wizard: given } = wizardOn('Given', 'Carol is a partner');

    expect(given.walk([['intent', 'declareActor']]).current).toMatchObject({ id: 'nature', hint: expect.stringContaining("The infra of init.ts does not tell whether the suite is a front or a back. The type is written as for a back.") });
  });
});

describe('saying something of an actor', () => {
  it('gives the actor the roles the author names', () => {
    const { wizard: given } = wizardOn('Given', 'the customer is allowed to archive');

    expect(given.walk([['intent', 'actorRole']]).current).toMatchObject({ id: 'roles', kind: 'text', question: 'Which roles?' });
    expect(given.check('roles', ' , ')).toEqual({ ok: false, message: 'Name at least one role' });
    expect(given.check('roles', 'archive, read')).toEqual({ ok: true, message: 'archive · read' });
    expect(given.walk([['intent', 'actorRole'], ['roles', 'archive, read']]).preview?.code).toContain("'the {customer} is allowed to archive',\n  ['archive', 'read'],");
  });

  it('names a property, and the reason credentials are spoiled', () => {
    expect(wizardOn('Given', 'the customer is unknown to the CRM').wizard.walk([['intent', 'actorProperty'], ['propertyName', 'unknown to the CRM']]).preview?.code).toContain("name: 'unknown to the CRM',");
    expect(wizardOn('Given', "the customer's token has expired").wizard.walk([['intent', 'invalidCredentials'], ['motif', 'expired token']]).preview?.code).toContain("'expired token',");
  });

  it('says the actor signed out with nothing more to ask, an actor named by its name too', () => {
    expect(wizardOn('Given', 'the customer is not signed in').wizard.walk([['intent', 'signedOut']]).current).toMatchObject({ id: 'file' });
    expect(wizardOn('Given', 'Alice is signed out', { introduced: new Map([['Alice', 'customer']]) }).wizard.walk([['intent', 'signedOut']]).preview?.code).toContain("'{customer} is signed out'");
  });

  it('asks for the step rewritten with an actor when it names none', () => {
    expect(wizardOn('Given', 'nobody is signed out').wizard.walk([['intent', 'signedOut']]).current).toMatchObject({ id: 'actorStep', kind: 'text' });
  });
});

describe('giving an actor access to a scope', () => {
  const { wizard: given } = wizardOn('Given', 'a customer with access to order "o-1"');

  it("grants a scope where it lives: a system the application reads, or the actor's credentials", () => {
    const scope = given.walk([['intent', 'scope']]).current;
    const where = given.walk([['intent', 'scope'], ['scope', '1']]).current;
    const target = given.walk([['intent', 'scope'], ['scope', '1'], ['access', 'system']]).current;

    expect(scope).toMatchObject({ id: 'scope', question: 'Which value is the scope?' });
    expect(optionIds(scope)).toEqual(['1']);
    expect(where).toMatchObject({ id: 'access', question: 'Where is this access recorded?' });
    expect(optionIds(where)).toEqual(['system', 'credentials', 'identity']);
    expect(target).toMatchObject({ id: 'accessTarget' });
    expect(optionIds(target)).toEqual(['customers.addAddress', 'liveOrders', 'orderDb.tables.order']);
    expect(given.walk([['intent', 'scope'], ['scope', '1'], ['access', 'system'], ['accessTarget', 'customers.addAddress']]).preview?.code).toContain('({ customer, value }) => customers.addAddress.succeedsWith(200, {}),');
    expect(given.walk([['intent', 'scope'], ['scope', '1'], ['access', 'credentials']]).preview?.code).toContain('({ customer, value }) => {');
  });

  it('says no Given is needed for a scope that comes with who the actor is, and where to write it', () => {
    expect(given.walk([['intent', 'scope'], ['scope', '1'], ['access', 'identity']]).current).toMatchObject({
      kind: 'blocked',
      question: "No Given is needed: this scope is defined in the actor's class, and so holds for every scenario.",
      hint: 'Return it from scopes() in Customer (semantics/actors.ts): the library compares it with the scope of each resource.',
    });
  });
});

describe('saying whose a resource is', () => {
  it('places the value the author points at in a system, in a scope named in clear', () => {
    const { wizard: given } = wizardOn('Given', 'a session "s-9" placed for another account');
    const answers = [
      ['intent', 'resource'],
      ['system', 'orderDb'],
      ['resource', '0'],
      ['scope', 'clear'],
      ['scopeLabel', 'another account'],
    ] as const;

    expect(given.walk(answers.slice(0, 1)).current).toMatchObject({ id: 'system', question: 'Which system does it set up?' });
    expect(given.walk(answers.slice(0, 2)).current).toMatchObject({ id: 'resource', question: 'Which value of the step is the resource?' });
    expect(pinnedLabels(given.walk(answers.slice(0, 3)).current)).toEqual(['Name the scope in clear…']);
    expect(given.walk(answers).preview?.code).toContain("Given.ResourceInScope(\n  'a session {value:resource} placed for another account',\n  'another account',\n).applyIn(\n  orderDb,");
  });

  it('reads as the actor a name its scenario presented, beside the resource', () => {
    const { wizard: given } = wizardOn('Given', 'a session "s-9" of Alice placed for another account', { introduced: new Map([['Alice', 'customer']]) });
    const answers = [['intent', 'resource'], ['system', 'orderDb'], ['resource', '0'], ['scope', 'clear'], ['scopeLabel', 'another account']] as const;

    expect(given.walk(answers).preview?.code).toContain("'a session {value:resource} of {customer} placed for another account'");
  });

  it('says when the step quotes no value to take as the resource', () => {
    expect(wizardOn('Given', 'the orders belong to another account').wizard.walk([['intent', 'resource'], ['system', 'orderDb']]).current).toMatchObject({
      kind: 'blocked',
      question: 'This step quotes no value to take as the resource.',
    });
  });
});

describe('creating a When in a project that declares no actor yet', () => {
  const bare: FixtureFile[] = [
    { path: 'semantics/init.ts', text: "import { initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({\n  infra,\n});\n" },
    { path: 'steps/order.steps.ts', text: "import { When } from '@cucumber/cucumber';\nWhen(/^a customer calls (GET|POST) (\\S+)$/, async () => {});\n" },
  ];
  const { root, wizard: when } = wizardOn('When', 'a customer gets the order "1"', { sources: bare, features: [] });

  it('offers to declare the subject of the step as a type of actor', () => {
    const who = when.walk([['operation', 'ActorPerforms']]).current;

    expect(who).toMatchObject({ id: 'newActorType', question: 'Who performs it? No type of actor is declared yet' });
    expect(optionIds(who)).toEqual(['customer']);
    expect(pinnedLabels(who)).toEqual(['Rewrite the step…']);
  });

  it('declares the type chosen, its class among the actors, then goes on with it acting', () => {
    const walk = when.walk([['operation', 'ActorPerforms'], ['newActorType', 'customer'], ['nature', 'Human'], ['action', 'new'], ['file', 'steps/order.steps.ts']]);

    expect(when.walk([['operation', 'ActorPerforms'], ['newActorType', 'customer']]).current).toMatchObject({ id: 'nature' });
    expect(when.walk([['operation', 'ActorPerforms'], ['newActorType', 'customer'], ['nature', 'Human']]).current).toMatchObject({ id: 'action', question: 'Which use case does the customer play?' });
    expect(walk.preview?.code).toContain("'a {actor} gets the order {value:string}'");
    expect(fileIn(walk.result?.edit, root, 'semantics/actors/customer.actor.ts')?.created).toBe(true);
    expect(fileIn(walk.result?.edit, root, 'semantics/init.ts')?.text).toContain('customer: Customer');
  });

  it('types the new actor in the generated file at once, so that the {customer} it writes compiles before any run', () => {
    const walk = when.walk([['operation', 'ActorPerforms'], ['newActorType', 'customer'], ['nature', 'Human'], ['action', 'new'], ['file', 'steps/order.steps.ts']]);
    const generated = fileIn(walk.result?.edit, root, 'semantics/semantic-types.generated.ts');

    expect(generated?.text).toContain("import type { Customer } from './actors/customer.actor';");
    expect(generated?.text).toContain('customer: InstanceType<typeof Customer>;');
    expect(walk.files?.map((file) => [file.path, file.why])).toContainEqual(['semantics/semantic-types.generated.ts', 'Types customer in the callbacks, as run and check would.']);
  });
});
