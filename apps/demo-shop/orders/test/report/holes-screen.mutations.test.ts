import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { checkNamesUnchecked, holeEffectsShown, holeProducersShown, holesCountedOnTheHome, holesScreenShown, holesSheetShown, showsEffect } from '../../../../../tools/report-mutations/holes-screen';
import { runOf, showsSystem, type ScenarioInReport } from '../../../../../tools/report-mutations/expectations';
import { runConsoleNamesUnverifiedEffectsOf, unverifiedEffectsInCheck, unverifiedEffectsInRunConsole } from '../../../../../tools/report-mutations/printed-outputs';
import { reportMutations, type EditedSuite } from '../../../../../tools/report-mutations/report-suite';

const orders = reportMutations('apps/demo-shop/orders', { stack: 'mysql,kafka' });

const CANCEL = 'features/ordering/cancel-order.feature';
const PLACE = 'features/ordering/place-order.feature';
const HIDE = 'features/ordering/hide-order.feature';
const REFUND = 'features/ordering/refund-order.feature';
const LIST = 'features/ordering/list-orders.feature';
const STEPS = 'steps/ordering.steps.ts';

const RELEASE_STOCK = 'inventory:reservations:releaseStock';
const REFUND_PAYMENT = 'payments:refunds:refundPayment';
const ORDERS_TABLE = 'db:orders.orders';
const AUDIT_TABLE = 'db:audit.events';

const releaseAsked = (orderId: string) => `    And inventory is asked to release 1 "mug-blue" of the order "${orderId}"\n`;
const auditCancelled = '    And the audit trail records the order as "CANCELLED"\n';
const HIDDEN_CHECKED = '    And the order "o-1" is now hidden\n';

const hidingUnchecked = orders.mutate('The customer hides their order').without('the order "o-1" is now hidden').alone();
const supportLeavesTheAudit = orders.mutate('Support cancels the order of a customer').without('the audit trail records the order as "CANCELLED"').alone();
const refusedRefundUnchecked = orders.mutate('A refund the payment provider cannot make leaves the order cancelled').without('the payment provider is asked to refund the order "o-5"').alone();
const hidingFailsBeforeItsChecks = orders.mutate('The customer hides their order').replacing('Alice receives 204', 'Then Alice receives 200').failing().alone();

const releaseNeverChecked: EditedSuite = orders.edited(CANCEL, [
  [`    Then Alice receives 200\n${releaseAsked('o-1')}`, '    Then Alice receives 200\n'],
  [`    Then Sam receives 200\n${releaseAsked('o-1')}`, '    Then Sam receives 200\n'],
  [`    Then Alice receives 502\n${releaseAsked('o-1')}`, '    Then Alice receives 502\n'],
]);
const auditCheckedByAFailedScenario: EditedSuite = orders.edited(CANCEL, [
  [`    And the order "o-1" is now "CANCELLED"\n${auditCancelled}    And orders announces that the order "o-1" is cancelled\n\n  Scenario: An order awaiting stock`, '    And the order "o-1" is now "CANCELLED"\n    And orders announces that the order "o-1" is cancelled\n\n  Scenario: An order awaiting stock'],
  ['    When Alice cancels the order "o-1"\n    Then Alice receives 200\n', '    When Alice cancels the order "o-1"\n    Then Alice receives 201\n'],
]);
const releaseCheckedByARefusalThatFailed: EditedSuite = orders.edited(CANCEL, [
  [`    Then Alice receives 200\n${releaseAsked('o-1')}`, '    Then Alice receives 200\n'],
  [`    Then Sam receives 200\n${releaseAsked('o-1')}`, '    Then Sam receives 200\n'],
  ['    Then Alice receives 502\n', '    Then Alice receives 503\n'],
]);
const refundNeverChecked: EditedSuite = orders.edited(REFUND, [
  ['    And the payment provider is asked to refund the order "o-5"\n', ''],
  ['    And the order "o-2" is refunded\n', ''],
]);
const twoUseCasesWithHoles: EditedSuite = orders.editedTogether([
  { file: HIDE, replacements: [[HIDDEN_CHECKED, '']] },
  { file: REFUND, replacements: [['    And the payment provider is asked to refund the order "o-5"\n', ''], ['    And the order "o-2" is refunded\n', '']] },
]);
const hiddenReadAsAState: EditedSuite = orders.edited(STEPS, [
  [
    "Then.Fact('the order {orderId:string} is now hidden')\n  .updatedIn(\n    ordersDb.tables.orders,\n    (updated, { orderId }) =>\n      updated.should.contain({ after: { id: orderId, visibility: 'HIDDEN' } }),\n  );",
    "Then.Fact('the order {orderId:string} is now hidden').holdsIn(ordersDb, (_database, { orderId }) => [{ id: orderId }], (rows) => rows.should.haveAtLeast(1));",
  ],
]);
const hidingThenListing: EditedSuite = orders.edited(HIDE, [
  ['    When Alice hides the order "o-1"\n    Then Alice receives 204\n    And the order "o-1" is now hidden\n', '    When Alice hides the order "o-1"\n    And Alice lists their orders\n    Then Alice receives 204\n'],
]);
const CLASSIC_THEN = "import { Then as ClassicThen } from '@cucumber/cucumber';\nClassicThen('the audit trail is checked by hand', () => undefined);\n";
const auditCheckedByAClassicStep: EditedSuite = orders.editedTogether([
  { file: STEPS, replacements: [["import assert from 'node:assert/strict';\n", `import assert from 'node:assert/strict';\n${CLASSIC_THEN}`]] },
  {
    file: CANCEL,
    replacements: [
      [`    Then Alice receives 200\n${releaseAsked('o-1')}    And the order "o-1" is now "CANCELLED"\n${auditCancelled}`, `    Then Alice receives 200\n${releaseAsked('o-1')}    And the order "o-1" is now "CANCELLED"\n`],
      [`    Then Sam receives 200\n${releaseAsked('o-1')}    And the order "o-1" is now "CANCELLED"\n${auditCancelled}`, `    Then Sam receives 200\n${releaseAsked('o-1')}    And the order "o-1" is now "CANCELLED"\n    And the audit trail is checked by hand\n`],
    ],
  },
]);
const holeBesideAnUncalledMock: EditedSuite = orders.editedTogether([
  { file: HIDE, replacements: [[HIDDEN_CHECKED, '']] },
  { file: LIST, replacements: [['  Scenario: The customer reads their orders, the latest first\n', '  Scenario: The customer reads their orders, the latest first\n    Given inventory can reserve the stock\n']] },
]);
const AWAITING_STOCK = `  Scenario: An order awaiting stock is cancelled without asking inventory
    Given Alice has an order "o-2" that is "AWAITING_STOCK"
    When Alice cancels the order "o-2"
    Then Alice receives 200
    And the order "o-2" is now "CANCELLED"
    And inventory is never called
    And orders announces that the order "o-2" is cancelled

`;
const VISITOR = `  Scenario: A visitor cannot cancel an order
    When the visitor cancels the order "o-1"
    Then the visitor receives 401
    And no order is changed

`;
const stoppedBeforeTheAuditors: EditedSuite = orders.editedTogether([
  { file: '../../cucumber.mjs', replacements: [["  format: ['summary'],", "  format: ['summary'],\n  failFast: true,"]] },
  {
    file: CANCEL,
    replacements: [
      [AWAITING_STOCK, ''],
      [VISITOR, ''],
      ['  Scenario: The customer cancels their order', `${AWAITING_STOCK}${VISITOR.replace('receives 401', 'receives 403')}  Scenario: The customer cancels their order`],
    ],
  },
]);

const CONFIRMED_ORDER = 'The stock is reserved, the order is confirmed';
const AUDIT_PHRASE = "Then.Fact('the audit trail records the order as {event:string}')\n  .createdIn(\n    orderAuditDb.tables.events,\n    (events, { event }) => events.should.contain({ event }),\n  );";
const PLACED_CHECKED = '    And the order is recorded at 12.90 per unit\n    And the audit trail records the order as "PLACED"\n';
const PLACED_UNCHECKED = '    And the order is recorded at 12.90 per unit\n';

const placedLeftUnchecked = orders.mutate(CONFIRMED_ORDER).without('the audit trail records the order as "PLACED"').alone();
const auditSelectedByWhere: EditedSuite = orders.editedTogether([
  { file: STEPS, replacements: [[AUDIT_PHRASE, "Then.Fact('the audit trail records the order as {event:string}')\n  .createdIn(orderAuditDb.tables.events, (events, { event }) => events.where({ event }).should.haveCount(1));"]] },
  { file: PLACE, replacements: [[PLACED_CHECKED, PLACED_UNCHECKED]] },
]);
const placedNeverChecked: EditedSuite = orders.edited(PLACE, [
  [PLACED_CHECKED, PLACED_UNCHECKED],
  ['    And the order is recorded gift wrapped\n    And the audit trail records the order as "PLACED"\n', '    And the order is recorded gift wrapped\n'],
  ['    And the audit trail records the order as "PLACED"\n    And the audit trail records the order as "AWAITING_STOCK"\n', '    And the audit trail records the order as "AWAITING_STOCK"\n'],
  ['      | mug-blue | 1        | PLACED |\n    And the audit trail records the order as "PLACED"\n', '      | mug-blue | 1        | PLACED |\n'],
]);
const auditCheckedWithoutCallback: EditedSuite = orders.edited(STEPS, [
  [AUDIT_PHRASE, "Then.Fact('the audit trail records the order as {event:string}').createdIn(orderAuditDb.tables.events);"],
]);

/** The events of the audit rows an effect of the scenario carries, unchecked or checked. */
function auditEventsIn(effects: readonly { readonly system: string; readonly systemName?: string; readonly samples?: readonly string[] }[] | undefined): string[] {
  return (effects ?? []).filter((effect) => showsSystem(AUDIT_TABLE, effect.systemName ?? effect.system)).flatMap((effect) => effect.samples ?? []).map((sample) => (JSON.parse(sample) as { event: string }).event);
}

const auditEventsLeftUnchecked = (subject: ScenarioInReport): string[] => auditEventsIn(runOf(subject).run.silentEffects);
const auditEventsChecked = (subject: ScenarioInReport): string[] => auditEventsIn(runOf(subject).run.observedEffects);

beforeAll(() => orders.play(), 60 * 60_000);
afterAll(() => orders.cleanUp());

describe('the holes screen of a suite whose every effect a scenario of its use case checks', () => {
  it('shows no hole, counts none on the home, while check still names a scenario that left an effect another one checks', () => {
    const { check } = orders.printedBy('as-written-1');

    expect(holesScreenShown(orders.report)).toEqual([]);
    expect(holesCountedOnTheHome(orders.report)).toBe(0);
    expect(checkNamesUnchecked(check, 'An order awaiting stock is cancelled without asking inventory', AUDIT_TABLE)).toBe(true);
  });
});

describe('an effect the only scenario that produces it does not check', () => {
  it('is a hole of its use case, that the absence other scenarios assert does not fill', () => {
    const model = hidingUnchecked.firstAloneRun.model;

    expect(holeEffectsShown(model, 'Hide an order from the history')).toHaveLength(1);
    expect(showsEffect(holeEffectsShown(model, 'Hide an order from the history'), ORDERS_TABLE)).toBe(true);
  });

  it('marks only the scenario that produces it among the scenarios of the use case', () => {
    expect(holeProducersShown(hidingUnchecked.firstAloneRun.model, 'Hide an order from the history')).toEqual([hidingUnchecked.name]);
  });

  it('adds one effect to the home, and the sheet lists the same use cases and effects as the screen', () => {
    const model = hidingUnchecked.firstAloneRun.model;

    expect(hidingUnchecked.change(holesCountedOnTheHome)).toBe(1);
    expect(holesSheetShown(model)).toEqual(holesScreenShown(model));
  });

  it('is named with the same effect by the end of the run and by check', () => {
    const printed = hidingUnchecked.firstAloneRun.printed;

    expect(unverifiedEffectsInRunConsole(printed.runConsole).named.has(hidingUnchecked.name)).toBe(true);
    expect(checkNamesUnchecked(printed.check, hidingUnchecked.name, ORDERS_TABLE)).toBe(true);
  });
});

describe('an effect another scenario of the use case checks', () => {
  it('is no hole, though check names the scenario that left it', () => {
    const model = supportLeavesTheAudit.firstAloneRun.model;

    expect(holeEffectsShown(model, 'Cancel an order')).toEqual([]);
    expect(supportLeavesTheAudit.change(holesCountedOnTheHome)).toBe(0);
    expect(checkNamesUnchecked(supportLeavesTheAudit.firstAloneRun.printed.check, supportLeavesTheAudit.name, AUDIT_TABLE)).toBe(true);
  });

  it('is no hole when it is an operation another scenario checks, though check names the scenario that left it', () => {
    const model = refusedRefundUnchecked.firstAloneRun.model;

    expect(holeEffectsShown(model, 'Refund an order')).toEqual([]);
    expect(checkNamesUnchecked(refusedRefundUnchecked.firstAloneRun.printed.check, refusedRefundUnchecked.name, REFUND_PAYMENT)).toBe(true);
  });
});

describe('a command a Given mocks, called by scenarios that never check it, one of them against an outage it set', () => {
  it('is one hole of its use case, whatever the number of scenarios that produce it', () => {
    expect(holeEffectsShown(releaseNeverChecked.report, 'Cancel an order')).toHaveLength(1);
    expect(showsEffect(holeEffectsShown(releaseNeverChecked.report, 'Cancel an order'), RELEASE_STOCK)).toBe(true);
  });

  it('marks the three scenarios that called it, the one that met the outage included, and no other', () => {
    expect(holeProducersShown(releaseNeverChecked.report, 'Cancel an order').sort()).toEqual([
      'Inventory cannot release the stock, the order stays confirmed',
      'Support cancels the order of a customer',
      'The customer cancels their order, its stock goes back to inventory',
    ]);
  });

  it('is named by check for each of the three scenarios', () => {
    const { check } = releaseNeverChecked.printed;

    expect(checkNamesUnchecked(check, 'The customer cancels their order, its stock goes back to inventory', RELEASE_STOCK)).toBe(true);
    expect(checkNamesUnchecked(check, 'Support cancels the order of a customer', RELEASE_STOCK)).toBe(true);
    expect(checkNamesUnchecked(check, 'Inventory cannot release the stock, the order stays confirmed', RELEASE_STOCK)).toBe(true);
  });
});

describe('a scenario that fails before its checks', () => {
  it('produces no hole, and check does not name it among the scenarios that left an effect unchecked', () => {
    const model = hidingFailsBeforeItsChecks.firstAloneRun.model;

    expect(holeEffectsShown(model, 'Hide an order from the history')).toEqual([]);
    expect(unverifiedEffectsInCheck(hidingFailsBeforeItsChecks.firstAloneRun.printed.check).named.has(hidingFailsBeforeItsChecks.name)).toBe(false);
  });

  it('fills, by the change its phrases check, the hole other scenarios of its use case leave', () => {
    const { check } = auditCheckedByAFailedScenario.printed;

    expect(showsEffect(holeEffectsShown(auditCheckedByAFailedScenario.report, 'Cancel an order'), AUDIT_TABLE)).toBe(false);
    expect(checkNamesUnchecked(check, 'Support cancels the order of a customer', AUDIT_TABLE)).toBe(true);
    expect(checkNamesUnchecked(check, 'An order awaiting stock is cancelled without asking inventory', AUDIT_TABLE)).toBe(true);
  });

  it('fills no hole when it expects a refusal', () => {
    expect(showsEffect(holeEffectsShown(releaseCheckedByARefusalThatFailed.report, 'Cancel an order'), RELEASE_STOCK)).toBe(true);
    expect(holeProducersShown(releaseCheckedByARefusalThatFailed.report, 'Cancel an order').sort()).toEqual(['Support cancels the order of a customer', 'The customer cancels their order, its stock goes back to inventory']);
  });
});

describe('a run Cucumber stopped at its first failure', () => {
  it('lets the scenarios it never started fill, by their written checks, the hole of their use case', () => {
    const { runConsole } = stoppedBeforeTheAuditors.printed;

    expect(showsEffect(holeEffectsShown(stoppedBeforeTheAuditors.report, 'Cancel an order'), AUDIT_TABLE)).toBe(false);
    expect(unverifiedEffectsInRunConsole(runConsole).named.has('An order awaiting stock is cancelled without asking inventory')).toBe(true);
  });
});

describe('a call a dependency the scenario made unavailable received', () => {
  it('stays an effect: two holes of the use case, the operation produced by both scenarios', () => {
    const effects = holeEffectsShown(refundNeverChecked.report, 'Refund an order');

    expect(effects).toHaveLength(2);
    expect(showsEffect(effects, REFUND_PAYMENT)).toBe(true);
    expect(showsEffect(effects, ORDERS_TABLE)).toBe(true);
    expect(holeProducersShown(refundNeverChecked.report, 'Refund an order').sort()).toEqual(['A refund the payment provider cannot make leaves the order cancelled', 'Support refunds a cancelled order']);
  });
});

describe('holes in two use cases', () => {
  it('shows the use case with the most effects first, and the home adds the effects of each use case', () => {
    const model = twoUseCasesWithHoles.report;

    expect(holesScreenShown(model).map((block) => [block.useCase, block.effects.length])).toEqual([
      ['Refund an order', 2],
      ['Hide an order from the history', 1],
    ]);
    expect(holesCountedOnTheHome(model)).toBe(3);
  });
});

describe('a phrase of state on the table a use case writes', () => {
  it('proves no write: the effect stays a hole', () => {
    expect(showsEffect(holeEffectsShown(hiddenReadAsAState.report, 'Hide an order from the history'), ORDERS_TABLE)).toBe(true);
  });
});

describe('a scenario that plays two use cases', () => {
  it('is left out of the holes of both', () => {
    const model = hidingThenListing.report;

    expect(holeEffectsShown(model, 'Hide an order from the history')).toEqual([]);
    expect(holeEffectsShown(model, 'List my orders')).toEqual([]);
  });
});

describe('a check written as a classic step', () => {
  it('fills no hole, and its scenario is not marked as producing one', () => {
    const model = auditCheckedByAClassicStep.report;

    expect(showsEffect(holeEffectsShown(model, 'Cancel an order'), AUDIT_TABLE)).toBe(true);
    expect(holeProducersShown(model, 'Cancel an order').sort()).toEqual(['An order awaiting stock is cancelled without asking inventory', 'The customer cancels their order, its stock goes back to inventory']);
  });
});

describe('a hole beside a mock never called', () => {
  it('keeps the holes as the main figure of the home, and the mock changes nothing on the holes screen', () => {
    const model = holeBesideAnUncalledMock.report;

    expect(holesCountedOnTheHome(model)).toBe(1);
    expect(holesScreenShown(model).map((block) => block.useCase)).toEqual(['Hide an order from the history']);
  });
});

describe('a phrase that reads only some of the rows its table received', () => {
  it('leaves no row unchecked when the phrases of the scenario read each row', () => {
    const scenario = { model: orders.report, scenario: CONFIRMED_ORDER };

    expect(auditEventsLeftUnchecked(scenario)).toEqual([]);
    expect(auditEventsChecked(scenario).sort()).toEqual(['CONFIRMED', 'PLACED']);
  });

  it('leaves unchecked the row contain did not recognise, and only that row', () => {
    const scenario = { model: placedLeftUnchecked.firstAloneRun.model, scenario: placedLeftUnchecked.name };

    expect(auditEventsLeftUnchecked(scenario)).toEqual(['PLACED']);
    expect(auditEventsChecked(scenario)).toEqual(['CONFIRMED']);
  });

  it('names that row by check and by the end of the run, without a hole while other scenarios of the use case check its table', () => {
    const { model, printed } = placedLeftUnchecked.firstAloneRun;

    expect(showsEffect(holeEffectsShown(model, 'Place an order'), AUDIT_TABLE)).toBe(false);
    expect(checkNamesUnchecked(printed.check, placedLeftUnchecked.name, AUDIT_TABLE)).toBe(true);
    expect(runConsoleNamesUnverifiedEffectsOf(printed.runConsole, placedLeftUnchecked.name)).toBe(true);
  });

  it('shows a hole on its table when no scenario of the use case reads all of its rows', () => {
    expect(showsEffect(holeEffectsShown(placedNeverChecked.report, 'Place an order'), AUDIT_TABLE)).toBe(true);
  });

  it('leaves unchecked the rows a where of the callback set aside', () => {
    expect(auditEventsLeftUnchecked({ model: auditSelectedByWhere.report, scenario: CONFIRMED_ORDER })).toEqual(['PLACED']);
  });

  it('leaves every row unchecked when the verb has no callback, the scenario still passing', () => {
    const scenario = { model: auditCheckedWithoutCallback.report, scenario: CONFIRMED_ORDER };

    expect(auditCheckedWithoutCallback.scenario(CONFIRMED_ORDER)).toPass();
    expect(auditEventsLeftUnchecked(scenario).sort()).toEqual(['CONFIRMED', 'PLACED']);
  });
});
