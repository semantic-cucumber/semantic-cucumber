import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
import { walkRecap, type AskedStep, type WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { absenceSubjectOf, budgetAsked } from '../../../../../src/entry-points/lsp/wizards/definition/then/absence-budget';
import { fixtureProject, type FixtureFile } from '../../fixture-project';

const FRONT: FixtureFile[] = [
  {
    path: 'semantics/actors.ts',
    text: `
      import { Actors } from '@semantic-cucumber/cucumber';
      export class Customer extends Actors.Human {}
    `,
  },
  {
    path: 'semantics/pages/layout.page.ts',
    text: `
      import { UI } from '@semantic-cucumber/cucumber';
      export const Layout = UI.layout({
        description: 'Every page',
        elements: { toasts: UI.components.toaster(UI.by.css('.toast')) },
      });
    `,
  },
  {
    path: 'semantics/pages/order.page.ts',
    text: `
      import { UI } from '@semantic-cucumber/cucumber';
      export const OrderPage = UI.page({
        route: '/orders/:orderId',
        access: 'authenticated',
        description: 'An order',
        elements: { lines: UI.components.list(UI.by.css('.line'), { fields: { name: 'span' } }), cancel: UI.components.button('Cancel') },
      });
    `,
  },
  {
    path: 'semantics/pages/payment.page.ts',
    text: `
      import { UI } from '@semantic-cucumber/cucumber';
      export const PaymentPage = UI.page({
        route: '/payment',
        access: 'authenticated',
        description: 'The payment',
        elements: { confirm: UI.components.dialog({ heading: 'Pay now?' }), notices: UI.components.alert(UI.by.css('.notice'), { read: 'journal' }) },
      });
    `,
  },
  {
    path: 'semantics/systems/customers.ts',
    text: `
      import { Systems } from '@semantic-cucumber/system';
      export const customers = Systems.ExternalApi.create({ backend: 'customers', name: 'profiles', operations: { addAddress } });
    `,
  },
  {
    path: 'semantics/domains/order/views/order.db.ts',
    text: `
      import { Systems, table } from '@semantic-cucumber/system';
      class BaseOrderDb extends Systems.SqlDatabase.with({ name: 'db:order', tables: { order: table('order', { key: 'id' }) } }) {}
      export class OrderDb extends BaseOrderDb {}
      export const orderDb = OrderDb.create();
    `,
  },
  {
    path: 'semantics/init.ts',
    text: `
      import { initSemantics } from '@semantic-cucumber/cucumber';
      import { front } from '@semantic-cucumber/system';
      import { Customer } from './actors';
      import { Layout } from './pages/layout.page';
      import { OrderPage } from './pages/order.page';
      import { PaymentPage } from './pages/payment.page';
      import { customers } from './systems/customers';
      initSemantics({ actors: { customer: Customer }, pages: [Layout, OrderPage, PaymentPage], infra: front({ baseUrl }).withExternalApis(customers) });
    `,
  },
  {
    path: 'steps/order.steps.ts',
    text: `
      import { Then } from '@semantic-cucumber/cucumber';
      Then.Result('the order is answered', () => {});
    `,
  },
];

const { root, project } = fixtureProject(FRONT, []);
const translate = createTranslator(CATALOGS.en, 'en');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const thenOn = (stepText: string, using = translate) =>
  definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map(), withDocString: false, feature: { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: S\n    Then ${stepText}\n`, line: 3 } }, using);
const sections = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.map((section) => [section.label, section.options.map((option) => option.id)]) : []);
const labels = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.label)) : []);
const suggested = (stepText: string) => {
  const step = thenOn(stepText).walk([]).current;
  return step?.kind === 'choice' ? step.sections.flatMap((section) => section.options).find((option) => option.suggested === true)?.id : undefined;
};
const written = (answers: WizardAnswers) => thenOn('it is checked').walk([...answers, ['more1', 'done'], ['file', 'steps/order.steps.ts']]).preview?.code ?? '';

describe('a Then on a front, chosen by what the user notices', () => {
  // The question speaks of the application, which the author knows; the verb of the library follows from the answer.
  it('asks what the user notices, on the screen or outside it, the check of the library under each answer', () => {
    const notice = thenOn('it is checked').walk([]).current;

    expect(notice).toMatchObject({ id: 'operation', question: 'What does the user notice after the use case?' });
    expect(sections(notice)).toEqual([
      ['On the screen', ['appears', 'goneAway', 'pageShows', 'refused', 'browser']],
      ['Outside the screen', ['serviceCalled', 'messageSent', 'dataChanged', 'dataState']],
    ]);
    expect(notice?.kind === 'choice' && notice.sections[0]?.options[1]).toMatchObject({ label: 'Something disappears', detail: 'Then.Fact(…).disappears · .not.disappears' });
    expect(notice?.kind === 'choice' && notice.pinned.map((option) => [option.id, option.label])).toEqual([['technical', 'I know the check I want']]);
  });

  it('offers the answer the actor got where the phrase names the actor who reads it, each check outside the screen in the form it writes', () => {
    const notice = thenOn('the customer is checked').walk([]).current;
    const details = Object.fromEntries(notice?.kind === 'choice' ? notice.sections.flatMap((section) => section.options.map((option) => [option.id, option.detail])) : []);

    expect(details['answer']).toBe('Then.Result(…).of');
    expect(details['dataState']).toBe('Then.Fact(…).holdsIn(…)');
  });

  it('puts first the answer the step points to', () => {
    expect(suggested('the customer sees a notification')).toBe('appears');
    expect(suggested('the customer is not notified')).toBe('appears');
    expect(suggested('the cancel button is not there')).toBe('pageShows');
    expect(suggested('the customer cannot cancel the order')).toBe('refused');
    expect(suggested('the order still shows its lines')).toBe('pageShows');
    expect(suggested('the toast disappears after 3 seconds')).toBe('goneAway');
    expect(suggested('the banner is no longer shown')).toBe('goneAway');
  });

  // An absence is chosen after what is noticed, on the screen as outside it: the first list holds only what happens.
  it('asks on the screen too whether it happened, in the words of what is seen', () => {
    const occurrence = (notice: string, stepText = 'it is checked') => thenOn(stepText).walk([['operation', notice]]).current;

    expect(occurrence('appears')).toMatchObject({ id: 'occurrence', question: 'Did it happen?' });
    expect(labels(occurrence('appears'))).toEqual(['Something appears', 'Nothing appears']);
    expect(occurrence('goneAway')).toMatchObject({ id: 'occurrence', question: 'Did it happen?' });
    expect(labels(occurrence('goneAway'))).toEqual(['Something shown is no longer there', 'Something shown is still there']);
    expect(occurrence('pageShows')).toMatchObject({ id: 'occurrence', question: 'Is it there?' });
    expect(labels(occurrence('pageShows'))).toEqual(['The page shows a value, a list, a state', 'Something is not on the page']);
    expect(thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'present']]).current).toMatchObject({ id: 'message' });
    expect(thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts']]).current).toMatchObject({ id: 'content' });
    expect(thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any']]).current).toMatchObject({ id: 'budget' });
  });

  it('keeps under the absence of a message what a toast gone again means', () => {
    const occurrence = thenOn('it is checked').walk([['operation', 'appears']]).current;

    expect(occurrence?.kind === 'choice' && occurrence.sections[0]?.options[1]?.description).toBe('No error toast, no notification. A toast shown, then gone, did appear.');
  });

  it('puts the absence first when the step denies, and no longer denies nothing', () => {
    const first = (stepText: string, notice: string) => labels(thenOn(stepText).walk([['operation', notice]]).current)[0];

    expect(first('the customer is not notified', 'appears')).toBe('Nothing appears');
    expect(first('the cancel button is not there', 'pageShows')).toBe('Something is not on the page');
    expect(first('the banner is no longer shown', 'goneAway')).toBe('Something shown is no longer there');
    expect(first('the banner does not go away', 'goneAway')).toBe('Something shown is still there');
  });

  it('writes the check the answer stands for', () => {
    expect(written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'says'], ['appear', 'immediately']])).toContain(').appears(\n  Layout.toasts,');
    expect(written([['operation', 'appears'], ['occurrence', 'absent'], ['budget', 'immediately'], ['message', 'Layout.toasts'], ['content', 'any']])).toContain(').not.appears(\n  Layout.toasts,\n  immediately(),\n)');
    expect(written([['operation', 'pageShows'], ['occurrence', 'absent'], ['budget', 'immediately'], ['page', 'OrderPage'], ['element', 'lines']])).toContain(').not.shown(\n  OrderPage.lines,\n  immediately(),\n);');
  });

  it('reads the browser at once for the browser, and offers it no longer among the pages', () => {
    const browser = thenOn('it is checked').walk([['operation', 'browser']]).current;
    const page = thenOn('it is checked').walk([['operation', 'pageShows'], ['occurrence', 'present']]).current;

    expect(browser).toMatchObject({ id: 'element' });
    expect(browser?.kind === 'choice' && browser.sections[0]?.options.map((option) => option.id)).toEqual(['route', 'localStorage', 'sessionStorage', 'cookies']);
    expect(sections(page).flatMap(([, ids]) => ids)).not.toContain('Browser');
  });

  it('asks outside the screen whether it happened, in the words of the effect', () => {
    const call = thenOn('it is checked').walk([['operation', 'serviceCalled']]).current;
    const change = thenOn('it is checked').walk([['operation', 'dataChanged']]).current;
    const removed = thenOn('it is checked').walk([['operation', 'dataChanged'], ['dataChange', 'removedFrom']]).current;

    expect(call).toMatchObject({ id: 'occurrence', question: 'Did it happen?' });
    expect(labels(call)).toEqual(['The call was made', 'No call was made']);
    expect(change).toMatchObject({ id: 'dataChange', question: 'What happened to the data?' });
    expect(labels(change)).toEqual(['It was saved', 'It was changed', 'It was removed']);
    expect(labels(removed)).toEqual(['The data was removed', 'No data was removed']);
  });

  it('reads a database, not the screen, for data in a state', () => {
    expect(thenOn('it is checked').walk([['operation', 'dataState'], ['occurrence', 'present']]).current).toMatchObject({ id: 'system' });
  });

  it('opens the checks of the library by name for who knows them', () => {
    const technical = thenOn('it is checked').walk([['operation', 'technical']]).current;

    expect(technical).toMatchObject({ id: 'check', question: 'What do you want to check?' });
    expect(thenOn('it is checked').walk([['operation', 'technical'], ['check', 'shown']]).current).toMatchObject({ id: 'occurrence' });
  });

  it('asks the next effect the same way, the answer and the refusal aside', () => {
    const next = thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'says'], ['appear', 'immediately'], ['more1', 'more']]).current;

    expect(next).toMatchObject({ id: 'operation2', question: 'What else does the user notice?' });
    expect(sections(next).flatMap(([, ids]) => ids)).not.toContain('answer');
    expect(sections(next).flatMap(([, ids]) => ids)).not.toContain('refused');
  });
});

describe('how long an absence is watched, asked as a behaviour', () => {
  const budgetOf = (answers: WizardAnswers) => thenOn('it is checked').walk(answers).current;
  const ordered = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => [option.id, option.suggested === true])) : []);

  const described = (step: WizardStep | undefined) => (step?.kind === 'choice' ? (step.sections[0]?.options ?? []).map((option) => [option.label, option.description]) : []);

  it('asks whether to allow a safety margin, each answer saying what the message not shown by then means', () => {
    const budget = budgetOf([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any']]);

    expect(budget).toMatchObject({ id: 'budget', question: 'Allow a safety margin?' });
    expect(budget).not.toHaveProperty('hint');
    expect(described(budget)).toEqual([
      ['Yes, wait for a while', 'If the message does not show up during that time, we assume it never will'],
      ['No, not needed', 'A message shows up by the end of the When: if it is not there then, we assume it never will'],
    ]);
  });

  it('speaks of what the check reads: an element of the page, a call, a message sent, data', () => {
    // No system of the fixture receives a message: the question is asked as a sent message's check asks it.
    const sentAtEnd = () => {
      let asked: AskedStep | undefined;
      budgetAsked((step) => { asked = step; return 'immediately'; }, '', absenceSubjectOf('sent', undefined, false), translate);
      return described(asked as WizardStep).find(([label]) => label === 'No, not needed')?.[1];
    };
    const atEnd = (answers: WizardAnswers) => described(budgetOf(answers)).find(([label]) => label === 'No, not needed')?.[1];

    expect(atEnd([['operation', 'pageShows'], ['occurrence', 'absent'], ['page', 'OrderPage'], ['element', 'lines']])).toBe('The element shows up by the end of the When: if it is not there then, we assume it never will');
    expect(atEnd([['operation', 'serviceCalled'], ['occurrence', 'absent'], ['system', 'customers'], ['part', 'addAddress']])).toBe('The call is made by the end of the When: if it has not been made then, we assume it never will be');
    expect(sentAtEnd()).toBe('The message is sent by the end of the When: if it has not been sent then, we assume it never will be');
    expect(atEnd([['operation', 'dataChanged'], ['dataChange', 'createdIn'], ['occurrence', 'absent'], ['system', 'orderDb'], ['part', 'tables.order']])).toBe('The data changes by the end of the When: if it has not changed then, we assume it never will');
  });

  it('says it in French too', () => {
    const french = thenOn('it is checked', createTranslator(CATALOGS.fr, 'fr'));

    expect(described(french.walk([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any']]).current)).toEqual([
      ['Oui, attendre un délai', "Si le message n'apparaît pas pendant ce délai, on considère qu'il n'apparaîtra pas"],
      ['Non, pas nécessaire', "Un message apparaît dès la fin du When : s'il n'y est pas à ce moment-là, on considère qu'il n'apparaîtra pas"],
    ]);
  });

  // The screen, a bus, a push, a call made by the browser come late; a row is written before the use case answers.
  it('suggests watching for a while on the screen, reading once in a database', () => {
    expect(ordered(budgetOf([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any']]))).toEqual([['throughout', true], ['immediately', false]]);
    expect(ordered(budgetOf([['operation', 'serviceCalled'], ['occurrence', 'absent'], ['system', 'customers'], ['part', 'addAddress']]))).toEqual([['throughout', true], ['immediately', false]]);
    expect(ordered(budgetOf([['operation', 'dataChanged'], ['dataChange', 'createdIn'], ['occurrence', 'absent'], ['system', 'orderDb'], ['part', 'tables.order']]))).toEqual([['immediately', true], ['throughout', false]]);
  });

  it('asks for how long when it is watched, and refuses what is no duration', () => {
    const asked = thenOn('it is checked');
    const duration = asked.walk([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any'], ['budget', 'throughout']]).current;

    expect(duration).toMatchObject({ kind: 'text', id: 'duration', question: 'How long to wait?', value: '3s' });
    expect(asked.check('duration', '3 seconds')).toEqual({ ok: false, message: 'A duration, as 3s, 500ms or 1m' });
    expect(asked.check('duration', '500ms')).toEqual({ ok: true });
  });

  it('watches for the duration given', () => {
    expect(written([['operation', 'appears'], ['occurrence', 'absent'], ['budget', 'throughout'], ['duration', '5s'], ['message', 'Layout.toasts'], ['content', 'any']])).toContain(").not.appears(\n  Layout.toasts,\n  throughout('5s'),\n)");
  });

  it('asks it too for what is not on the page, read once as before or watched for a while', () => {
    const once = written([['operation', 'pageShows'], ['occurrence', 'absent'], ['budget', 'immediately'], ['page', 'OrderPage'], ['element', 'lines']]);
    const watched = thenOn('it is checked').walk([['operation', 'pageShows'], ['occurrence', 'absent'], ['budget', 'throughout'], ['duration', '3s'], ['page', 'OrderPage'], ['element', 'lines'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(budgetOf([['operation', 'pageShows'], ['occurrence', 'absent'], ['page', 'OrderPage'], ['element', 'lines']])).toMatchObject({ id: 'budget' });
    expect(once).toContain(').not.shown(\n  OrderPage.lines,\n  immediately(),\n);');
    expect(watched.preview?.code).toContain(").not.shown(\n  OrderPage.lines,\n  throughout('3s'),\n);");
  });
});

describe('a message, and what was shown going away', () => {
  it('asks what appears, the toasters, dialogs and alerts of every page first, then their other elements, the page and the element in one question', () => {
    const message = thenOn('the customer sees a notification').walk([['operation', 'appears'], ['occurrence', 'present']]).current;

    expect(message).toMatchObject({ id: 'message', question: 'What appears?' });
    expect(sections(message)).toEqual([
      ['Messages', ['Layout.toasts', 'PaymentPage.confirm', 'PaymentPage.notices']],
      ['Other elements', ['OrderPage.lines']],
    ]);
    expect(message?.kind === 'choice' && message.pinned.map((option) => [option.id, option.label])).toEqual([['elsewhere', 'Another place, not declared yet…']]);
    expect(thenOn('the customer sees a notification').walk([['operation', 'appears'], ['occurrence', 'present'], ['message', 'elsewhere']]).current).toMatchObject({ id: 'page' });
  });

  it('offers every element of the chosen page when what appears is elsewhere', () => {
    const element = thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'present'], ['message', 'elsewhere'], ['page', 'OrderPage']]).current;

    expect(element?.kind === 'choice' && element.sections.flatMap((section) => section.options.map((option) => option.id))).toEqual(['lines']);
  });

  // What went away is the toaster itself: .disappears reads what it shows, not what it noted.
  it('asks the page, then the element that went away, a toaster among them', () => {
    const element = thenOn('the toast disappears after 3 seconds').walk([['operation', 'goneAway'], ['occurrence', 'present'], ['page', 'Layout']]).current;

    expect(element?.kind === 'choice' && element.sections.flatMap((section) => section.options.map((option) => [option.id, option.description]))).toEqual([['toasts', 'TOASTER']]);
  });

  it('asks how long it may take to go away, then reads it again until it is gone', () => {
    const asked = thenOn('the toast disappears after 3 seconds');
    const delay = asked.walk([['operation', 'goneAway'], ['occurrence', 'present'], ['page', 'Layout'], ['element', 'toasts']]).current;
    const walk = thenOn('the toast disappears after 3 seconds').walk([['operation', 'goneAway'], ['occurrence', 'present'], ['page', 'Layout'], ['element', 'toasts'], ['goneWithin', '5s'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(delay).toMatchObject({ kind: 'text', id: 'goneWithin', question: 'How long may it take to go away?', value: '5s' });
    expect(asked.check('goneWithin', 'soon')).toEqual({ ok: false, message: 'A duration, as 3s, 500ms or 1m' });
    expect(walk.preview?.code).toContain(").disappears(\n  Layout.toasts,\n  within('5s'),\n);");
  });

  it('checks that what was shown is still there, watched for a while or read at the end, with no delay to go away', () => {
    const still: WizardAnswers = [['operation', 'goneAway'], ['occurrence', 'absent'], ['page', 'Layout'], ['element', 'toasts']];
    const budget = thenOn('it is checked').walk(still).current;
    const described = budget?.kind === 'choice' ? budget.sections[0]?.options.map((option) => [option.id, option.description, option.suggested === true]) : [];
    const recap = (answers: WizardAnswers) => {
      const walk = thenOn('it is checked').walk(answers);
      return walkRecap(walk.trail, walk.current).lines.map((line) => line.text);
    };

    expect(budget).toMatchObject({ id: 'budget', question: 'Allow a safety margin?' });
    expect(described).toEqual([
      ['throughout', 'The element must stay shown for that whole time', true],
      ['immediately', 'The element is read once, at the end of the When: if it is still shown then, it stayed', false],
    ]);
    expect(written([...still, ['budget', 'throughout'], ['duration', '3s']])).toContain(").not.disappears(\n  Layout.toasts,\n  throughout('3s'),\n);");
    expect(written([...still, ['budget', 'immediately']])).toContain(').not.disappears(\n  Layout.toasts,\n  immediately(),\n);');
    expect(recap([...still, ['budget', 'throughout'], ['duration', '3s']])).toEqual(['Something shown is still there…', '…on Layout', '…in toasts', '…for 3s after the When']);
  });

  it('says it in French too', () => {
    const french = createTranslator(CATALOGS.fr, 'fr');
    const occurrence = thenOn('it is checked', french).walk([['operation', 'goneAway']]).current;
    const budget = thenOn('it is checked', french).walk([['operation', 'goneAway'], ['occurrence', 'absent'], ['page', 'Layout'], ['element', 'toasts']]).current;

    expect(labels(thenOn('it is checked', french).walk([]).current)).toContain('Quelque chose disparaît');
    expect(labels(occurrence)).toEqual(["Ce qui était affiché n'est plus là", 'Ce qui était affiché est toujours là']);
    expect(budget?.kind === 'choice' && budget.sections[0]?.options.map((option) => option.description)).toEqual([
      "L'élément doit rester affiché pendant tout ce délai",
      "L'élément est lu une fois, à la fin du When : s'il est encore affiché à ce moment-là, il est resté",
    ]);
  });
});

describe('a value of the step the check does not use, said before its code', () => {
  const finished = (stepText: string, answers: WizardAnswers) => thenOn(stepText).walk([...answers, ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

  // An absence has no body to write: a value the step gives goes nowhere, and the step promises what the check ignores.
  it('warns of a value the step gives that the check does not use, never of the actor', () => {
    const ignored = finished('the toast disappears after 3 seconds', [['operation', 'goneAway'], ['occurrence', 'present'], ['page', 'Layout'], ['element', 'toasts'], ['goneWithin', '5s']]);
    const used = finished('the customer sees the message "Saved"', [['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'says'], ['appear', 'immediately']]);
    const actor = finished('the customer is not notified', [['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any'], ['budget', 'immediately']]);

    expect(ignored.warnings).toEqual(['The step gives {value}, which this check does not use: rewrite the step, or check what it says.']);
    expect(used.warnings).toBeUndefined();
    expect(actor.warnings).toBeUndefined();
  });

  it('warns while the file is chosen, before anything is written', () => {
    const choosing = thenOn('the toast disappears after 3 seconds').walk([['operation', 'goneAway'], ['occurrence', 'present'], ['page', 'Layout'], ['element', 'toasts'], ['goneWithin', '5s'], ['more1', 'done']]);

    expect(choosing.current).toMatchObject({ id: 'file' });
    expect(choosing.warnings).toHaveLength(1);
  });

  // The recap reads as one sentence: a second one under it would say the same, in other words.
  it('says nothing more of what the check reads than the recap', () => {
    expect(finished('it is checked', [['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'says'], ['appear', 'immediately']])).not.toHaveProperty('meaning');
  });
});

describe('the recap of a check, read as one sentence', () => {
  const recapOf = (answers: WizardAnswers, using = translate) => {
    const walk = thenOn('it is checked', using).walk(answers);
    return walkRecap(walk.trail, walk.current).lines.map((line) => line.text);
  };

  it('says what is noticed, where, then for how long it is waited for', () => {
    expect(recapOf([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any'], ['budget', 'throughout'], ['duration', '3s']])).toEqual([
      'Nothing appears…',
      '…in the toasts (Layout · toasts)',
      '…for 3s after the When',
    ]);
    expect(recapOf([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any'], ['budget', 'immediately']])).toEqual(['Nothing appears…', '…in the toasts (Layout · toasts)', '…at the end of the When']);
  });

  it('asks where before the safety margin', () => {
    expect(thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'absent']]).current).toMatchObject({ id: 'message' });
    expect(thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts']]).current).toMatchObject({ id: 'content' });
    expect(thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any']]).current).toMatchObject({ id: 'budget' });
  });

  it('chains the page and the element read the same way', () => {
    expect(recapOf([['operation', 'pageShows'], ['occurrence', 'absent'], ['page', 'OrderPage'], ['element', 'lines'], ['budget', 'immediately']])).toEqual([
      'Something is not on the page…',
      '…on OrderPage',
      '…in lines',
      '…at the end of the When',
    ]);
  });

  it('joins a further effect by And, its sentence starting again', () => {
    const answers: WizardAnswers = [['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any'], ['budget', 'immediately'], ['more1', 'more'], ['operation2', 'pageShows'], ['occurrence2', 'present'], ['page2', 'OrderPage'], ['element2', 'lines']];

    expect(recapOf(answers).slice(3)).toEqual(['And the page shows a value, a list, a state…', '…on OrderPage', '…in lines']);
    expect(recapOf(answers, createTranslator(CATALOGS.fr, 'fr'))[3]).toBe('Et la page montre une valeur, une liste, un état…');
  });

  it('says it in French too', () => {
    expect(recapOf([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'any'], ['budget', 'throughout'], ['duration', '3s']], createTranslator(CATALOGS.fr, 'fr'))).toEqual([
      "Rien n'apparaît…",
      '…dans les toasts (Layout · toasts)',
      '…pendant 3s après le When',
    ]);
  });
});

describe('what is checked of a message, and when it may show up', () => {
  const asked = (answers: WizardAnswers, stepText = 'it is checked') => thenOn(stepText).walk(answers).current;
  const described = (step: WizardStep | undefined) => (step?.kind === 'choice' ? (step.sections[0]?.options ?? []).map((option) => [option.id, option.label, option.description]) : []);
  const recapOf = (answers: WizardAnswers) => {
    const walk = thenOn('it is checked').walk(answers);
    return walkRecap(walk.trail, walk.current).lines.map((line) => line.text);
  };

  it('asks whether only its appearing is checked, or what it says too, the check of what it says written by the author', () => {
    expect(asked([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts']])).toMatchObject({ id: 'content', question: 'What do you check about it?' });
    expect(described(asked([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts']]))).toEqual([
      ['appears', 'Only that it appears', 'Any message there passes the check'],
      ['says', 'What it says too', 'You write the check of what it shows'],
    ]);
    expect(described(asked([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts']]))).toEqual([
      ['any', 'No message at all', 'Any message there fails the check'],
      ['says', 'No message saying something', 'You write which messages count'],
    ]);
  });

  it('asks whether it may take a moment to show up, then how long it may take', () => {
    const appear = asked([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'appears']]);

    expect(appear).toMatchObject({ id: 'appear', question: 'May it take a moment to show up?' });
    expect(appear?.kind === 'choice' && appear.sections.flatMap((section) => section.options.map((option) => [option.id, option.suggested === true]))).toEqual([
      ['within', true],
      ['immediately', false],
    ]);
    expect(asked([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'appears'], ['appear', 'within']])).toMatchObject({ id: 'appearWithin', question: 'How long may it take to show up?', value: '5s' });
  });

  it('writes the appearing alone without a callback, waited for as long as it may take', () => {
    expect(written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'appears'], ['appear', 'within'], ['appearWithin', '5s']])).toContain(").appears(\n  Layout.toasts,\n  within('5s'),\n)");
    expect(written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'appears'], ['appear', 'immediately']])).toContain(').appears(\n  Layout.toasts,\n)');
  });

  it('leaves the check of what it says to write, in a callback after the time it may take', () => {
    expect(written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'says'], ['appear', 'within'], ['appearWithin', '5s']])).toContain(").appears(\n  Layout.toasts,\n  within('5s'),\n  (shown) => {\n    // shown.should.contain({ … }) passes when one of them has these values.\n    \n  },\n)");
  });

  it('leaves to write which messages an absence counts, as a filter after its margin', () => {
    expect(written([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'Layout.toasts'], ['content', 'says'], ['budget', 'throughout'], ['duration', '3s']])).toContain(").not.appears(\n  Layout.toasts,\n  throughout('3s'),\n  (shown) => {\n    // Return those that count: shown.filter((entry) => …).\n    \n  },\n)");
  });

  it('warns of a value of the step when only the appearing is checked', () => {
    const walk = thenOn('the customer sees the message "Saved"').walk([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'appears'], ['appear', 'immediately'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(walk.warnings).toEqual(['The step gives {value}, which this check does not use: rewrite the step, or check what it says.']);
  });

  // A row of a list is no message: what it shows is checked, in the words of an element.
  it('asks of an element that is no message what it shows, in the words of an element', () => {
    const lines: WizardAnswers = [['operation', 'appears'], ['occurrence', 'present'], ['message', 'OrderPage.lines']];
    const none: WizardAnswers = [['operation', 'appears'], ['occurrence', 'absent'], ['message', 'OrderPage.lines']];

    expect(described(asked(lines))).toEqual([
      ['appears', 'Only that it appears', 'Anything new there passes the check'],
      ['says', 'What it shows too', 'You write the check of what it shows'],
    ]);
    expect(described(asked(none))).toEqual([
      ['any', 'Nothing new at all', 'Anything new there fails the check'],
      ['says', 'Nothing new showing something', 'You write which ones count'],
    ]);
    expect(recapOf([...lines, ['content', 'says'], ['appear', 'immediately']])).toEqual(['Something appears…', '…in OrderPage · lines', '…and what it shows', '…by the end of the When']);
  });

  it('writes the appearing of an element, and asks of its absence a margin in the words of an element', () => {
    const budget = asked([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'OrderPage.lines'], ['content', 'any']]);

    expect(written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'OrderPage.lines'], ['content', 'appears'], ['appear', 'within'], ['appearWithin', '5s']])).toContain(").appears(\n  OrderPage.lines,\n  within('5s'),\n)");
    expect(budget?.kind === 'choice' && budget.sections[0]?.options.map((option) => option.description)).toEqual([
      'If the element does not show up during that time, we assume it never will',
      'The element shows up by the end of the When: if it is not there then, we assume it never will',
    ]);
  });

  it('says it in French too', () => {
    const french = createTranslator(CATALOGS.fr, 'fr');
    const choice = thenOn('it is checked', french).walk([['operation', 'appears'], ['occurrence', 'present']]).current;

    expect(labels(thenOn('it is checked', french).walk([]).current)).toContain('Quelque chose apparaît');
    expect(choice).toMatchObject({ question: "Qu'est-ce qui apparaît ?" });
    expect(sections(choice).map(([label]) => label)).toEqual(['Messages', 'Autres éléments']);
  });

  it('says in the recap what is checked and how long it may take', () => {
    expect(recapOf([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'says'], ['appear', 'within'], ['appearWithin', '5s']])).toEqual([
      'Something appears…',
      '…in the toasts (Layout · toasts)',
      '…and what it says',
      '…within 5s after the When',
    ]);
    expect(recapOf([['operation', 'appears'], ['occurrence', 'present'], ['message', 'Layout.toasts'], ['content', 'appears'], ['appear', 'immediately']]).slice(2)).toEqual(['…by the end of the When']);
  });
});

describe('a message the page shows otherwise than as a toast', () => {
  const messages = () => {
    const step = thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'present']]).current;
    return step?.kind === 'choice' ? (step.sections[0]?.options ?? []).map((option) => [option.id, option.label]) : [];
  };

  it('offers the dialogs and alerts of every page among the messages, each with its kind', () => {
    expect(messages()).toEqual([
      ['Layout.toasts', 'Layout · toasts'],
      ['PaymentPage.confirm', 'PaymentPage · confirm (dialog)'],
      ['PaymentPage.notices', 'PaymentPage · notices (alert)'],
    ]);
  });

  it('says of a message read as it stands that one gone before the check is not seen', () => {
    const step = thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'present']]).current;
    const options = step?.kind === 'choice' ? step.sections.flatMap((section) => section.options) : [];

    expect(options.find((option) => option.id === 'PaymentPage.confirm')?.description).toBe('Read as it stands when checked: one gone by then is not seen');
    expect(options.find((option) => option.id === 'PaymentPage.notices')?.description).not.toBe('Read as it stands when checked: one gone by then is not seen');
  });

  it('checks a dialog read as it stands as shown, waited for as long as it may take to show up', () => {
    const code = written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'PaymentPage.confirm'], ['content', 'appears'], ['appear', 'within'], ['appearWithin', '5s']]);

    expect(code).toContain(").appears(\n  PaymentPage.confirm,\n  within('5s'),\n)");
  });

  it('leaves what a dialog says to check in a callback, the check said where it is written', () => {
    const code = written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'PaymentPage.confirm'], ['content', 'says'], ['appear', 'immediately']]);

    expect(code).toContain(').appears(\n  PaymentPage.confirm,\n  (shown) => {\n    // shown.should.contain({ … }) passes when one of them has these values.\n');
  });

  it('checks no dialog shown as hidden, read once or watched for a while', () => {
    expect(written([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'PaymentPage.confirm'], ['content', 'any'], ['budget', 'immediately']])).toContain(').not.appears(\n  PaymentPage.confirm,\n  immediately(),\n)');
    expect(written([['operation', 'appears'], ['occurrence', 'absent'], ['message', 'PaymentPage.confirm'], ['content', 'any'], ['budget', 'throughout'], ['duration', '3s']])).toContain(").not.appears(\n  PaymentPage.confirm,\n  throughout('3s'),\n)");
  });

  it('checks an alert declared as a journal as shown, like a toast', () => {
    expect(written([['operation', 'appears'], ['occurrence', 'present'], ['message', 'PaymentPage.notices'], ['content', 'appears'], ['appear', 'immediately']])).toContain(').appears(\n  PaymentPage.notices,\n)');
  });

  it('imports what the check of a dialog writes', () => {
    const file = thenOn('it is checked').walk([['operation', 'appears'], ['occurrence', 'present'], ['message', 'PaymentPage.confirm'], ['content', 'appears'], ['appear', 'within'], ['appearWithin', '5s'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]).files?.find((written) => written.path.endsWith('order.steps.ts'))?.after ?? '';

    expect(file).toMatch(/import \{[^}]*\bwithin\b[^}]*\} from '@semantic-cucumber\/cucumber';/);
    expect(file).not.toMatch(/\bAsserts\b/);
  });
});
