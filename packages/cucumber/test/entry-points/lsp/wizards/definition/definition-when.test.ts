import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { definitionWizard, type DefinitionKeyword } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardState, WizardStep } from '../../../../../src/entry-points/lsp/protocol';
import type { WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { FEATURES, fixtureProject, SOURCES, type FixtureFile } from '../../fixture-project';
import { CUSTOMERS, inCustomers, openSession } from '../../lsp-session';

const { root, project } = fixtureProject();
const translate = createTranslator(CATALOGS.en, 'en');
const FEATURE = path.join(root, 'features/order/new.feature');
const ORDER_STEPS = path.join(root, 'steps/order.steps.ts');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

/** The step alone in a scenario, after the presentations of the names introduced. */
function featureHolding(keyword: DefinitionKeyword, stepText: string, introduced: ReadonlyMap<string, string>) {
  const lines = ['Feature: New', '', '  Scenario: Composed', ...[...introduced].map(([name, type]) => `    Given ${name} is a ${type}`), `    ${keyword} ${stepText}`, ''];
  return { uri: uriOf(FEATURE), text: lines.join('\n'), line: lines.length - 2 };
}

const wizard = (keyword: DefinitionKeyword, stepText: string, introduced: ReadonlyMap<string, string> = new Map()) =>
  definitionWizard(project, { keyword, stepText, introduced, withDocString: false, feature: featureHolding(keyword, stepText, introduced) }, translate);
const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);
const sectionLabels = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.map((section) => section.label) : []);
const changesOf = (edit: unknown) => (edit as { changes: Record<string, { newText: string }[]> }).changes;

describe('creating a When, from what happens', () => {
  it('asks what happens: an actor does something, or the application receives a message', () => {
    const operation = wizard('When', 'a merchandiser removes the order "42"').walk([]).current;

    expect(operation).toMatchObject({ id: 'operation', question: 'What happens?' });
    expect(operation?.kind === 'choice' && operation.sections.flatMap((section) => section.options.map((option) => [option.id, option.label]))).toEqual([
      ['ActorPerforms', 'An actor does something'],
      ['MessageReceived', 'The application receives a message'],
    ]);
  });

  it('suggests a message when the step says the application receives one', () => {
    const operation = wizard('When', 'the shop receives an order paid message').walk([]).current;

    expect(operation?.kind === 'choice' && operation.sections[0]).toMatchObject({ label: 'Suggested by the step', options: [{ id: 'MessageReceived' }] });
  });

  it('suggests a message when the step says one is published, not when an actor writes one', () => {
    const suggested = (stepText: string) => wizard('When', stepText).walk([]).current;

    expect(suggested('the warehouse message is published for the order "42"')).toMatchObject({ sections: [{ label: 'Suggested by the step', options: [{ id: 'MessageReceived' }] }, {}] });
    expect(suggested('a merchandiser writes a message about the order "42"')).not.toMatchObject({ sections: [{ label: 'Suggested by the step' }, {}] });
  });

  it('receives a message, the files already receiving messages first', () => {
    const walk = wizard('When', 'the shop receives an order paid message').walk([
      ['operation', 'MessageReceived'],
      ['newProducer', 'payments'],
      ['newTopic', 'payments'],
      ['eventId', 'OrderPaid'],
      ['eventConstant', 'orderPaid'],
    ]);

    expect(walk.current).toMatchObject({ id: 'file', question: 'Where does the definition go?', hint: 'In steps' });
    expect(walk.current?.kind === 'choice' && walk.current.sections.flatMap((section) => section.options.map((option) => [option.id, option.label]))).toEqual([
      ['steps/state.steps.ts', 'state.steps.ts'],
      ['steps/order.steps.ts', 'order.steps.ts'],
      ['steps/legacy.steps.ts', 'legacy.steps.ts'],
    ]);
    expect(walk.preview?.code).toBe("When.MessageReceived(\n  'the shop receives an order paid message',\n  (incoming) => incoming.deliver(orderPaid, ),\n);");
  });
});

describe('creating a When where a name is not presented yet', () => {
  const when = wizard('When', 'Carol lists the orders');

  it('asks who the name is', () => {
    const who = when.walk([['operation', 'ActorPerforms']]).current;

    expect(who).toMatchObject({ id: 'introduce', question: 'Carol is not presented in this scenario: who is Carol?' });
    expect(optionIds(who)).toEqual(['customer', 'merchandiser', 'guest customer']);
  });

  it('presents the name in the scenario, then goes on with Carol acting', () => {
    expect(when.walk([['operation', 'ActorPerforms'], ['introduce', 'customer']]).current).toMatchObject({ id: 'action', question: 'Which use case does Carol play?' });
    const walk = when.walk([['operation', 'ActorPerforms'], ['introduce', 'customer'], ['action', 'listOrders'], ['file', 'steps/order.steps.ts']]);

    expect(walk.preview?.code).toContain("'{actor} lists the orders',\n  ({ actor }) => actor.performs(listOrders),");
    expect(walk.files?.at(-1)?.why).toContain('The scenario first presents Carol: "Given Carol is a customer".');
    expect(changesOf(walk.result?.edit)[uriOf(FEATURE)]?.[0]?.newText).toContain('    Given Carol is a customer\n    When Carol lists the orders');
  });

  it('rewrites the step instead when asked', () => {
    expect(when.walk([['operation', 'ActorPerforms'], ['introduce', 'rewrite']]).current).toMatchObject({ id: 'actorStep' });
  });
});

describe('creating a When where an actor performs', () => {
  it('asks no actor when the step names one, and offers its repertoire first', () => {
    const action = wizard('When', 'a merchandiser removes the order "42"').walk([['operation', 'ActorPerforms']]).current;

    expect(action).toMatchObject({ id: 'action', question: 'Which use case does the merchandiser play?' });
    expect(sectionLabels(action)).toEqual(["In the merchandiser's repertoire", 'Other use cases']);
    expect(optionIds(action)).toEqual(['closeEveryOngoing', 'listOrders', 'archiveOrder', 'deleteOrder']);
    expect(action?.kind === 'choice' && action.pinned.map((option) => option.label)).toEqual(['New use case…']);
  });

  it('writes the definition among the When of its file, the use case imported', () => {
    const walk = wizard('When', 'a merchandiser removes the order "42"').walk([['operation', 'ActorPerforms'], ['action', 'deleteOrder'], ['file', 'steps/order.steps.ts']]);
    const written = changesOf(walk.result?.edit)[uriOf(ORDER_STEPS)]?.[0]?.newText ?? '';

    expect(written).toContain("import { deleteOrder } from '../semantics/domains/order/use-cases';");
    expect(written).toContain(
      ".via('cron');\n\nWhen.ActorPerforms(\n  'a {actor} removes the order {value:string}',\n  ({ actor, value }) => actor.performs(deleteOrder, {}),\n);\nThen.HttpStatus(",
    );
    expect(walk.files?.[0]).toMatchObject({ path: 'steps/order.steps.ts', why: 'The definition of "When a {actor} removes the order {value:string}", imports included.' });
  });

  it('declares a new use case right after the definition when the author asks for one', () => {
    const walk = wizard('When', 'a merchandiser removes the order "42"').walk([['operation', 'ActorPerforms'], ['action', 'new'], ['file', 'steps/order.steps.ts']]);
    const next = walk.result?.next;
    const written = changesOf(walk.result?.edit)[uriOf(ORDER_STEPS)]?.[0]?.newText ?? '';
    const line = next !== undefined && 'at' in next ? (written.split('\n')[next.at.range.start.line] ?? '').slice(0, next.at.range.start.character) : '';

    expect(walk.preview?.code).toContain("'a {actor} removes the order {value:string}',\n  ({ actor, value }) => actor.performs(),");
    expect(walk.summary?.at(-1)).toBe('Then the new use case is declared, by the assistant that follows.');
    expect(next).toMatchObject({ kind: 'useCase', at: { uri: uriOf(ORDER_STEPS) } });
    expect(line.endsWith('actor.performs(')).toBe(true);
  });

  it('asks who performs it when the step names several', () => {
    const acting = wizard('When', 'Alice removes the order of a merchandiser', new Map([['Alice', 'customer']])).walk([['operation', 'ActorPerforms']]).current;

    expect(acting).toMatchObject({ id: 'acting' });
    expect(acting?.kind === 'choice' && acting.sections[0]!.options.map((option) => [option.label, option.description])).toEqual([
      ['Alice', 'introduced as customer'],
      ['merchandiser', 'role'],
    ]);
  });

  it('asks for the step rewritten with an actor when it names none, with a chip per role and introduced name', () => {
    const when = wizard('When', 'removes the order "42"', new Map([['Alice', 'customer']]));
    const actorStep = when.walk([['operation', 'ActorPerforms']]).current;
    const walk = when.walk([['operation', 'ActorPerforms'], ['actorStep', 'Alice removes the order "42"'], ['action', 'deleteOrder'], ['file', 'steps/order.steps.ts']]);

    expect(actorStep).toMatchObject({ id: 'actorStep', kind: 'text', value: 'removes the order "42"' });
    expect(actorStep?.kind === 'text' && actorStep.chips.map((group) => [group.label, group.chips.map((chip) => chip.label)])).toEqual([
      ['Roles', ['customer', 'merchandiser', 'guest customer']],
      ['Names', ['Alice']],
    ]);
    expect(walk.preview?.code).toContain("'{actor} removes the order {value:string}',\n  ({ actor, value }) => actor.performs(deleteOrder, {}),");
    expect(walk.files?.at(-1)?.why).toContain('The step is rewritten: Alice removes the order "42".');
    expect(changesOf(walk.result?.edit)[uriOf(FEATURE)]?.[0]?.newText).toContain('    When Alice removes the order "42"\n');
  });

  it('asks the whole step rewritten, checked once answered, with no example of another step', () => {
    const actorStep = wizard('When', 'removes the order "42"').walk([['operation', 'ActorPerforms']]).current;

    expect(actorStep).toMatchObject({ label: 'Step', question: 'Rewrite the step so that it names who acts', value: 'removes the order "42"', checkedOnAnswer: true });
    expect(actorStep?.kind === 'text' && actorStep.example).toBeUndefined();
  });

  it('says whether the rewritten step names an actor, and how to name one when it does not', () => {
    const when = wizard('When', 'removes the order');

    expect(when.check('actorStep', 'removes the order')).toEqual({ ok: false, message: 'The step names no actor. Name who acts by its type (the customer…), or by its name if a Given presented it earlier in the scenario.' });
    expect(when.check('actorStep', 'a customer removes the order')).toEqual({ ok: true, message: 'customer performs it' });
    expect(when.check('fileName', 'notes.txt').ok).toBe(false);
  });

  it('puts first the files performing use cases of the domain of the one picked', () => {
    const file = wizard('When', 'a merchandiser removes the order "42"').walk([['operation', 'ActorPerforms'], ['action', 'deleteOrder']]).current;

    expect(sectionLabels(file)).toEqual(['Already performing use cases of its domain', 'Other steps files']);
    expect(optionIds(file)[0]).toBe('steps/order.steps.ts');
    expect(file?.kind === 'choice' && file.pinned.map((option) => option.label)).toEqual(['New file…']);
  });
});

describe('writing a new definition into a new steps file', () => {
  const answers: WizardAnswers = [['operation', 'ActorPerforms'], ['action', 'deleteOrder'], ['file', 'new']];

  it('asks the name of a new file, in the folder of the likeliest one', () => {
    expect(wizard('When', 'a merchandiser removes the order "42"').walk(answers).current).toMatchObject({ id: 'fileName', kind: 'text', hint: 'In steps' });
  });

  it('creates it with its imports', () => {
    const walk = wizard('When', 'a merchandiser removes the order "42"').walk([...answers, ['fileName', 'archive.steps.ts']]);
    const created = uriOf(path.join(root, 'steps/archive.steps.ts'));

    expect((walk.result?.edit as { documentChanges: unknown[] }).documentChanges.slice(0, 2)).toEqual([
      { kind: 'create', uri: created },
      {
        textDocument: { uri: created, version: null },
        edits: [
          {
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
            newText: `import { When } from '@semantic-cucumber/cucumber';

import { deleteOrder } from '../semantics/domains/order/use-cases';

When.ActorPerforms(
  'a {actor} removes the order {value:string}',
  ({ actor, value }) => actor.performs(deleteOrder, {}),
);
`,
          },
        ],
      },
    ]);
  });
});

describe('starting the assistant from a step of a feature, over the protocol', () => {
  it('reads the keyword, the names presented before the step and its DocString', async () => {
    const session = await openSession(CUSTOMERS);
    const uri = inCustomers('test/integration/features/accounts/close.feature');
    session.open(uri, 'Feature: Close\n\n  Scenario: Alice closes the account\n    Given Alice is a customer\n    When Alice signs in\n    And Alice closes the account\n      """\n      {}\n      """\n');
    const start = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', at: { uri, range: { start: { line: 5, character: 0 }, end: { line: 5, character: 0 } } } });
    const move = (value: string) => session.request<WizardState>('semanticCucumber/wizard/move', { session: start.session, move: { kind: 'answer', step: 'operation', value } });
    const event = await move('MessageReceived');
    const performs = await move('ActorPerforms');
    await session.shutdown();

    expect(start.subject).toBe('When Alice closes the account');
    expect(event.preview?.code).toContain('(incoming, { docString }) => incoming.deliver(, docString),');
    expect(performs.step).toMatchObject({ id: 'action', question: 'Which use case does Alice play?' });
  });
});

describe('what a When passes the use case it performs', () => {
  const performing = (stepText: string, useCase: string) => wizard('When', stepText).walk([['operation', 'ActorPerforms'], ['action', useCase]]);

  it('opens the object of a use case that needs keys, and places no value of the step under any of them', () => {
    expect(performing('a merchandiser removes the order "42"', 'deleteOrder').preview?.code).toContain('({ actor, value }) => actor.performs(deleteOrder, {}),');
    expect(performing('a merchandiser closes the shipments of "c-1"', 'closeEveryOngoing').preview?.code).toContain('({ actor, value }) => actor.performs(closeEveryOngoing, {}),');
  });

  it('passes nothing to a use case that receives nothing', () => {
    expect(performing('a customer lists the orders', 'listOrders').preview?.code).toContain('actor.performs(listOrders)');
    expect(performing('a customer archives the order', 'archiveOrder').preview?.code).toContain('actor.performs(archiveOrder)');
  });
});

describe('a When on a use case several endpoints serve', () => {
  const served: FixtureFile = {
    path: 'semantics/domains/order/placing.ts',
    text: `
      import { UseCases } from '@semantic-cucumber/cucumber';
      export const placeOrder = UseCases.create({
        description: 'Place an order',
        http: {
          current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, { sku, quantity }: { sku: string; quantity: number; giftWrap?: boolean; key?: string }) => http.call({ body: { sku, quantity } }) },
          legacy: { route: { method: 'POST', path: '/v1/orders' }, access: 'authenticated', exec: (http) => http.call() },
        },
      });
    `,
  };
  const { root: servedRoot, project: servedProject } = fixtureProject([...SOURCES, served], FEATURES);
  afterAll(() => fs.rmSync(servedRoot, { recursive: true, force: true }));
  const placing = (answers: WizardAnswers) =>
    definitionWizard(servedProject, { keyword: 'When', stepText: 'a customer orders 2 units of "mug"', introduced: new Map(), withDocString: false, feature: featureHolding('When', 'a customer orders 2 units of "mug"', new Map()) }, translate).walk([['operation', 'ActorPerforms'], ['action', 'placeOrder'], ...answers]);

  it('asks through which one, each by its name', () => {
    const trigger = placing([]).current;

    expect(trigger).toMatchObject({ id: 'trigger', question: 'Through which trigger?' });
    expect(optionIds(trigger)).toEqual(['current', 'legacy']);
  });

  it('says under each the route it calls, so that the author picks the endpoint without opening the use case', () => {
    const trigger = placing([]).current;
    const options = trigger?.kind === 'choice' ? trigger.sections.flatMap((section) => section.options) : [];

    expect(options.map((option) => [option.label, option.detail])).toEqual([
      ['current', 'POST /orders'],
      ['legacy', 'POST /v1/orders'],
    ]);
  });

  it('performs the use case by the trigger picked, its object opened only where that trigger needs keys', () => {
    expect(placing([['trigger', 'current']]).preview?.code).toContain("actor.performs(placeOrder.by('current'), {})");
    expect(placing([['trigger', 'legacy']]).preview?.code).toContain("actor.performs(placeOrder.by('legacy'))");
  });
});

describe('a When on a use case played on the screen', () => {
  const screen: FixtureFile[] = [
    { path: 'semantics/actors.ts', text: "import { Actors } from '@semantic-cucumber/cucumber';\nexport class Customer extends Actors.Human {}\n" },
    {
      path: 'semantics/pages/order.page.ts',
      text: "import { UI } from '@semantic-cucumber/cucumber';\nexport const OrderPage = UI.page({ route: '/orders/:orderId', access: 'authenticated', description: 'An order', elements: { cancel: UI.components.button('Cancel') } });\n",
    },
    {
      path: 'semantics/init.ts',
      text: "import { initSemantics } from '@semantic-cucumber/cucumber';\nimport { front } from '@semantic-cucumber/system';\nimport { Customer } from './actors';\nimport { OrderPage } from './pages/order.page';\ninitSemantics({ actors: { customer: Customer }, pages: [OrderPage], infra: front({ baseUrl }) });\n",
    },
    {
      path: 'semantics/domains/order/use-cases.ts',
      text: `
        import { UseCases } from '@semantic-cucumber/cucumber';
        import { OrderPage } from '../../pages/order.page';
        export const cancelOrder = UseCases.create({
          description: 'Cancel an order',
          ui: {
            access: 'authenticated',
            exec: async (actor, { orderId }: { orderId: string }) => {
              await actor.open(OrderPage, { orderId });
              await actor.click(OrderPage.cancel);
            },
          },
        });
      `,
    },
  ];
  const { root: screenRoot, project: screenProject } = fixtureProject(screen, []);
  afterAll(() => fs.rmSync(screenRoot, { recursive: true, force: true }));
  const playing = (stepText: string, useCase: string) =>
    definitionWizard(screenProject, { keyword: 'When', stepText, introduced: new Map(), withDocString: false, feature: featureHolding('When', stepText, new Map()) }, translate).walk([['operation', 'ActorPerforms'], ['action', useCase]]);

  const gestures = (stepText: string, answers: WizardAnswers = []) =>
    definitionWizard(screenProject, { keyword: 'When', stepText, introduced: new Map(), withDocString: false, feature: featureHolding('When', stepText, new Map()) }, translate).walk([['operation', 'ActorInteractsWithUI'], ...answers]);

  it('offers on a front a When of gestures, that plays no use case', () => {
    const operation = definitionWizard(screenProject, { keyword: 'When', stepText: 'a customer opens the menu', introduced: new Map(), withDocString: false, feature: featureHolding('When', 'a customer opens the menu', new Map()) }, translate).walk([]).current;

    expect(operation?.kind === 'choice' && operation.sections.flatMap((section) => section.options.map((option) => [option.id, option.label]))).toContainEqual([
      'ActorInteractsWithUI',
      'An actor acts on the screen',
    ]);
  });

  it('asks no use case, and leaves the gesture to complete', () => {
    const walk = gestures('a customer opens the menu');

    expect(walk.current).toMatchObject({ id: 'file' });
    expect(walk.preview?.code).toBe("When.ActorInteractsWithUI(\n  'a {actor} opens the menu',\n  ({ actor }) => actor.click(),\n);");
  });

  // A visitor trying a screen kept for a customer is a case the scenario plays: the application refuses, never the type.
  it('opens the slot to any actor, as for a route', () => {
    expect(playing('a customer cancels the order "o-1"', 'cancelOrder').preview?.code).toContain("'a {actor} cancels the order {value:string}',\n  ({ actor, value }) => actor.performs(cancelOrder, {}),");
  });

  it('opens it too for a use case to declare next', () => {
    expect(playing('a customer cancels the order "o-1"', 'new').preview?.code).toContain("'a {actor} cancels the order {value:string}',\n  ({ actor, value }) => actor.performs(),");
  });
});
