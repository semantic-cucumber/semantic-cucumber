import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import type { WizardStep } from '../../../../../../src/entry-points/lsp/protocol';
import type { WizardAnswers } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { definitionWizardOn, exploredFeature, projectAt, textSamples, type ExploredStart } from './explored-starts';
import { defectsOf } from './path-checks';
import { forgetInitialisedTutorial, initialisedTutorial } from './initialised-tutorial';
import { EXPLORED_PROJECTS } from './starts';
import { explore } from './wizard-paths';
import { ProjectCompiler } from './written-project';

/**
 * What the walk of every path found wrong, each kept as the behaviour the documentation asks for, and the defect they
 * name is in the report of the exploration. A defect left for after the 0.1.0 is held by `it.fails`: corrected, its
 * test passes and `it.fails` fails, so the marker cannot outlive the defect.
 */

const translate = createTranslator(CATALOGS.en, 'en');

beforeAll(async () => {
  await initialisedTutorial();
}, 120_000);
afterAll(forgetInitialisedTutorial);
const projectNamed = (name: string) => EXPLORED_PROJECTS.find((explored) => explored.name === name)!;

function finishedOn(name: string, start: ExploredStart, answers: WizardAnswers) {
  const explored = projectNamed(name);
  const project = projectAt(explored.directory);
  const walk = definitionWizardOn(project, start, translate).walk(answers);
  const defects = defectsOf(project, new ProjectCompiler(path.join(explored.directory, 'tsconfig.json')), exploredFeature(project, start), walk);
  return { walk, defects };
}

const optionIds = (step: WizardStep | undefined) =>
  step?.kind === 'choice' ? [...step.sections.flatMap((section) => section.options), ...step.pinned].map((option) => option.id) : [];
const SIGNED_IN = 'Given I am signed in as "alice@shop.test"';

describe('the definitions the assistant writes', () => {
  it('check a change of row only in a table whose rows can change: a table without a key has rows created or removed', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('orders').directory);
    const wizard = definitionWizardOn(project, { before: ['Given Alice is a customer'], step: 'Then the order "o-1" is now archived' }, translate);

    expect(
      optionIds(
        wizard.walk([
          ['operation', 'updatedIn'],
          ['occurrence', 'present'],
          ['system', 'orderAuditDb'],
        ]).current,
      ),
    ).not.toContain('tables.events');
  });

  it('check a table declared on the way by the name its view gives it, a table name in snake case included', { timeout: 60_000 }, () => {
    const { defects } = finishedOn('orders', { before: ['Given Alice is a customer'], step: 'Then the order "o-1" is now archived' }, [
      ['operation', 'createdIn'],
      ['occurrence', 'present'],
      ['system', 'newSystem'],
      ['systemKind1', 'SqlDatabase'],
      ['systemName1', 'archive'],
      ['table1', 'archived_orders'],
      ['key1', 'id'],
      ['more1', 'done'],
      ['file', 'test/integration/steps/ordering.steps.ts'],
    ]);

    expect(defects.compileErrors).toEqual([]);
  });

  it('ask a key of a table declared on the way for a change of row, and of none for a row created', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('orders').directory);
    const declaring = (operation: string) => {
      const wizard = definitionWizardOn(project, { before: ['Given Alice is a customer'], step: 'Then the order "o-1" is now archived' }, translate);
      wizard.walk([
        ['operation', operation],
        ['occurrence', 'present'],
        ['system', 'newSystem'],
        ['systemKind1', 'SqlDatabase'],
        ['systemName1', 'archive'],
        ['table1', 'archived'],
      ]);
      return wizard;
    };

    expect(declaring('updatedIn').check('key1', '').ok).toBe(false);
    expect(declaring('createdIn').check('key1', '').ok).toBe(true);
  });

  it('offer for a change of row no system whose tables all lack a key, a system with a keyed one still offered', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('orders').directory);
    const wizard = definitionWizardOn(project, { before: ['Given Alice is a customer'], step: 'Then the order "o-1" is now archived' }, translate);

    expect(
      optionIds(
        wizard.walk([
          ['operation', 'updatedIn'],
          ['occurrence', 'present'],
        ]).current,
      ),
    ).toEqual(['ordersDb', 'newSystem']);
  });

  // D5, after the 0.1.0.
  it.fails('rewrite a step only into one no other definition reads already', { timeout: 60_000 }, () => {
    const { defects } = finishedOn('orders', { before: [], step: 'Given Dave is a cashier' }, [
      ['intent', 'actorRole'],
      ['introduce', 'rewrite'],
      ['actorStep', 'the customer cancels the order "42"'],
      ['roles', 'refund, read-orders'],
      ['file', 'test/integration/steps/ordering.steps.ts'],
    ]);

    expect(defects.stepRead).toBe('semantic');
  });

  it.each([
    ['migrating a plain step, the one it migrates', 'Then the orders table contains 2 "mug-blue" with status "CONFIRMED"', 'test/integration/steps/orders.steps.ts'],
    ['writing a new definition, the last one of the file', 'Then the order is cancelled', 'test/integration/steps/inventory.steps.ts'],
  ])('%s: leave the steps file readable whatever its regular expression quotes', { timeout: 60_000 }, (_, step, file) => {
    const { defects } = finishedOn('to-migrate', { before: [SIGNED_IN], step }, [
      ['operation', 'Result'],
      ['file', file],
    ]);

    expect(defects.compileErrors.filter((error) => /expected|Unterminated/.test(error))).toEqual([]);
  });

  it.each(['test/integration/steps/authentication.steps.ts', 'test/integration/steps/orders.steps.ts'])(
    'migrating a plain step that scenarios still legacy play, keep its former body for them, the definition written in %s',
    { timeout: 60_000 },
    (file) => {
      const { walk } = finishedOn('initialised', { before: [], step: 'Given I am signed in as "alice@shop.test"' }, [
        ['intent', 'mock'],
        ['target1', 'newSystem'],
        ['systemName1', 'orders'],
        ['operationName1', 'readOrderItems'],
        ['route1', 'GET /orders/:orderId/items'],
        ['reads1', 'query'],
        ['payload1', "{ items: [{ id: 'i-1' }] }"],
        ['file', file],
      ]);
      const written = (walk.files ?? []).map((written) => written.after).join('\n');

      expect(written).toMatch(/'I am signed in as \{value:string\}',\s*\)[^;]*\.forLegacyScenarios\([^;]*customerToken\(/);
    },
  );

  it('offer to declare on the way the system a state is read in, in a project init has set up without any system yet', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('initialised').directory);
    const wizard = definitionWizardOn(project, { before: [SIGNED_IN], step: 'Then the order is recorded' }, translate);

    expect(
      optionIds(
        wizard.walk([
          ['operation', 'holdsIn'],
          ['occurrence', 'present'],
        ]).current,
      ),
    ).toContain('newSystem');
  });

  it('read a state in a system declared on the way, in a project init has set up without any system yet', { timeout: 60_000 }, () => {
    const { walk, defects } = finishedOn('initialised', { before: [SIGNED_IN], step: 'Then the order is recorded' }, [
      ['operation', 'holdsIn'],
      ['occurrence', 'present'],
      ['system', 'newSystem'],
      ['systemKind1', 'SqlDatabase'],
      ['systemName1', 'shop'],
      ['table1', 'orders'],
      ['key1', 'id'],
      ['more1', 'done'],
      ['file', 'new'],
      ['fileName', 'orders-recorded.steps.ts'],
    ]);

    expect(walk.current).toBeUndefined();
    expect(defects.compileErrors).toEqual([]);
    expect(defects.stepRead).toBe('semantic');
  });

  it('migrating a plain step in a suite not plugged yet, never write a semantic operation the file cannot call', { timeout: 60_000 }, () => {
    const { walk, defects } = finishedOn('to-migrate', { before: [SIGNED_IN], step: 'Then the response status is 201' }, [
      ['operation', 'requested'],
      ['occurrence', 'present'],
      ['system', 'newSystem'],
      ['systemName1', 'orders'],
      ['operationName1', 'readOrderItems'],
      ['route1', 'GET /orders/:orderId/items'],
      ['reads1', 'query'],
    ]);

    expect(walk.current?.kind === 'blocked' || defects.compileErrors.length === 0).toBe(true);
  });

  it('give a check of what a page shows the time the page takes to render', { timeout: 60_000 }, () => {
    const { walk } = finishedOn(
      'storefront',
      { before: ['When a visitor opens the catalog', 'And the visitor chooses the category "Chairs"'], step: 'Then the catalog now offers "Office chair"' },
      [
        ['operation', 'pageShows'],
        ['occurrence', 'present'],
        ['page', 'CatalogPage'],
        ['element', 'products'],
        ['more1', 'done'],
        ['file', 'test/integration/steps/catalog.steps.ts'],
      ],
    );
    const written = (walk.files ?? []).map((file) => file.after).join('\n');

    expect(written).toMatch(/'the catalog now offers \{value:string\}',\s*\)\.shown\(\s*CatalogPage\.products,\s*within\(/);
  });

  it('give a check of a message on a topic the time the bus takes to deliver it', { timeout: 60_000 }, () => {
    const { walk } = finishedOn('orders', { before: ['Given Alice is a customer'], step: 'Then the order "o-1" is announced to the shop' }, [
      ['operation', 'sent'],
      ['occurrence', 'present'],
      ['system', 'orderEvents'],
      ['part', 'topics.orders'],
      ['more1', 'done'],
      ['file', 'test/integration/steps/ordering.steps.ts'],
    ]);
    const written = (walk.files ?? []).map((file) => file.after).join('\n');

    expect(written).toMatch(/'the order \{value:string\} is announced to the shop',\s*\)\.sent\(\s*orderEvents\.topics\.orders,\s*within\(/);
  });

  // D6, after the 0.1.0.
  it.fails('never check the same effect of a page twice in one fact, which the library refuses on loading', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('storefront').directory);
    const wizard = definitionWizardOn(project, { before: [], step: 'Then the visitor sees the basket total "24.00"' }, translate);
    const second = wizard.walk([
      ['operation', 'pageShows'],
      ['occurrence', 'present'],
      ['page', 'AccountPage'],
      ['element', 'signedIn'],
      ['more1', 'more'],
      ['operation2', 'pageShows'],
      ['occurrence2', 'present'],
      ['page2', 'AccountPage'],
    ]).current;

    expect(optionIds(second)).not.toContain('signedIn');
  });
  // D20, after the 0.1.0.
  it.fails('warn when a Given poses literal content and leaves unused the values its phrase gives, as for a Then', { timeout: 60_000 }, () => {
    const bench = projectAt(path.resolve(__dirname, '../../../../../../../../examples/definition-bench'));
    const walk = definitionWizardOn(bench, { before: ['Given Olga is an operator'], step: 'Given the item "i-1" named "Lamp" is on the shelf' }, translate).walk([
      ['intent', 'entity'],
      ['target1', 'benchDb.tables.items'],
      ['rows1', "{ id: 'i-1', name: 'Lamp' }"],
      ['more1', 'done'],
      ['file', 'new'],
      ['fileName', 'passage/shelf.steps.ts'],
    ]);

    expect(walk.warnings ?? []).toContainEqual(expect.stringContaining('{value}, {value2}'));
  });
});

describe('the questions the assistant asks', () => {
  // D9, after the 0.1.0.
  it.fails('offer the check of the status of the answer, which Then.HttpStatus writes', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('orders').directory);

    expect(
      optionIds(
        definitionWizardOn(project, { before: ['Given Alice is a customer'], step: 'Then Alice is told the order "o-1" is archived' }, translate).walk([])
          .current,
      ),
    ).toContain('HttpStatus');
  });

  it('offer to check what the actor got back only where the phrase names the actor who reads it', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('orders').directory);
    const wizard = definitionWizardOn(project, { before: ['Given Alice is a customer'], step: 'Then the order "o-1" is now archived' }, translate);
    const offered = optionIds(wizard.walk([]).current);
    const written = offered.includes('Result') ? (wizard.walk([['operation', 'Result'], ['file', 'test/integration/steps/ordering.steps.ts']]).files ?? []).map((file) => file.after).join('\n') : '';

    const phrase = /Then\.Result\(\s*'([^']*is now archived)'/.exec(written)?.[1];

    expect(offered.includes('Result') ? phrase !== undefined && /\{(customer|actor)\}/.test(phrase) : true).toBe(true);
  });

  it('refuse for a new external API a route another API of the project answers on the same mock server, which the run refuses', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('orders').directory);
    const wizard = definitionWizardOn(project, { before: ['Given Alice is a customer'], step: 'Then the payment provider is asked for a refund' }, translate);
    wizard.walk([
      ['operation', 'requested'],
      ['occurrence', 'present'],
      ['system', 'newSystem'],
      ['systemName1', 'refunds'],
      ['operationName1', 'refund'],
    ]);

    expect(wizard.check('route1', 'POST /refunds').ok).toBe(false);
  });

  it('take a step written in the first person for one to rewrite, never for the name of an actor to present', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('initialised').directory);
    const current = definitionWizardOn(project, { before: [], step: SIGNED_IN }, translate).walk([['intent', 'signedIn']]).current;

    expect(current).toMatchObject({ id: 'actorStep', hint: expect.stringContaining('first person') });
  });

  it('declare on the way the type of actor a rewritten step names, when the project declares none yet', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('initialised').directory);
    const wizard = definitionWizardOn(project, { before: [], step: SIGNED_IN }, translate);
    const rewritten = 'the customer is signed in as "alice@shop.test"';

    expect(wizard.check('actorStep', rewritten).ok).toBe(true);
    expect(optionIds(wizard.walk([['intent', 'signedIn'], ['actorStep', rewritten]]).current)).toEqual(['customer']);
  });

  it('write, for a step rewritten with a type of actor declared on the way, a definition that reads it and compiles, asking its phrase only once', { timeout: 60_000 }, () => {
    const { walk, defects } = finishedOn('initialised', { before: [], step: SIGNED_IN }, [
      ['intent', 'signedIn'],
      ['actorStep', 'the customer is signed in as "alice@shop.test"'],
      ['rewrittenActorType', 'customer'],
      ['nature', 'Human'],
      ['file', 'test/integration/steps/signed-in.steps.ts'],
    ]);

    expect(walk.current).toBeUndefined();
    expect(defects.compileErrors).toEqual([]);
    expect(defects.stepRead).toBe('semantic');
  });

  it('read the subject of a step written in French, to declare its type of actor on the way', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('initialised').directory);
    const wizard = definitionWizardOn(project, { before: [], step: 'Given le client est connecté' }, translate);

    expect(optionIds(wizard.walk([['intent', 'signedIn']]).current)).toEqual(['client', 'rewrite']);
  });

  it('never offer to declare a type of actor whose name it would not write whole', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('initialised').directory);
    const wizard = definitionWizardOn(project, { before: [], step: "Given l'employé est connecté" }, translate);

    expect(wizard.walk([['intent', 'signedIn']]).current).toMatchObject({ id: 'actorStep' });
  });

  it('declare the type a step rewritten names, once the author chose to rewrite the step its first subject named', { timeout: 60_000 }, () => {
    const project = projectAt(projectNamed('initialised').directory);
    const wizard = definitionWizardOn(project, { before: [], step: 'Given le client est connecté' }, translate);

    expect(optionIds(wizard.walk([['intent', 'signedIn'], ['newActorType', 'rewrite'], ['actorStep', 'the customer is connected']]).current)).toEqual(['customer']);
  });

  it('never leave the author on a question nothing answers, in a project init has set up without any actor or system yet', { timeout: 120_000 }, () => {
    const explored = projectNamed('initialised');
    const project = projectAt(explored.directory);
    const deadEnds = explored.starts.flatMap((start) =>
      explore(definitionWizardOn(project, start, translate), textSamples)
        .paths.filter((found) => found.end.kind === 'deadEnd')
        .map((found) => `${start.step} → ${found.answers.map(([id, value]) => `${id}=${value}`).join(' ')}`),
    );

    expect(deadEnds).toEqual([]);
  });
});
