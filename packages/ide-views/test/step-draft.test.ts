import { describe, expect, it } from 'vitest';
import type { ObservedItem } from '@semantic-cucumber/cucumber/lsp-protocol';

import { draftGivenPhrase, draftThenPhrase, insertGiven, insertThen, withoutAddedStep } from '../src/step-draft';

const item = (fields: Pick<ObservedItem, 'family' | 'title' | 'verb'> & Partial<ObservedItem>): ObservedItem => ({ id: '0:0', fields: [], decisions: 0, proposals: 0, ...fields });

describe('the phrase drafted for an effect dropped on the Then column', () => {
  it('says a row by its table and the kind of its change', () => {
    expect(draftThenPhrase(item({ family: 'db', title: 'checkout · row created', verb: 'createdIn' }))).toBe('a checkout is created');
    expect(draftThenPhrase(item({ family: 'db', title: 'orders · row updated', verb: 'updatedIn' }))).toBe('the orders is updated');
    expect(draftThenPhrase(item({ family: 'db', title: 'sessions · row removed', verb: 'removedFrom' }))).toBe('the sessions is removed');
  });

  it('says a call by its route, the proposed one when there is one', () => {
    expect(draftThenPhrase(item({ family: 'api', title: 'POST wiremock:8080/carrier/orders/o-1/labels', verb: 'requested', route: { observed: '/carrier/orders/o-1/labels', proposed: '/carrier/orders/:orderId/labels' } }))).toBe(
      'POST /carrier/orders/:orderId/labels is requested',
    );
    expect(draftThenPhrase(item({ family: 'api', title: 'DELETE /products', verb: 'requested' }))).toBe('DELETE /products is requested');
  });

  it('says a message by its topic', () => {
    expect(draftThenPhrase(item({ family: 'messages', title: 'orders.checkout-events', verb: 'sent' }))).toBe('a message is sent on orders.checkout-events');
  });
});

describe('a Then added at the end of the scenario', () => {
  const scenario = ['  Scenario: Search', '    When a customer searches the orders', '    Then the response status is 200', '    And the orders response is:', '      """', '      {}', '      """'].join('\n');

  it('goes after the last line, at the indent of the steps, as And after a Then', () => {
    const added = insertThen(scenario, 'a checkout is created');
    expect(added.text.split('\n').at(-1)).toBe('    And a checkout is created');
    expect(added.line).toBe(7);
  });

  it('starts with Then when the scenario has none yet', () => {
    expect(insertThen('  Scenario: Search\n    When a customer searches the orders', 'a checkout is created').text.split('\n').at(-1)).toBe('    Then a checkout is created');
  });

  it('drops the blank lines that end the scenario before it', () => {
    expect(insertThen('  Scenario: S\n    When x\n\n', 'y').text).toBe('  Scenario: S\n    When x\n    Then y');
  });

  it('says where the phrase starts and ends, to select it', () => {
    const added = insertThen('  Scenario: S\n    When x', 'y is done');
    expect(added.text.slice(added.selection.start, added.selection.end)).toBe('y is done');
  });
});

describe('the phrase drafted for an item dropped on the Given column', () => {
  it('says a call by the answer it gets, a row by its being there, a message by its being on its topic', () => {
    expect(draftGivenPhrase(item({ family: 'api', title: 'POST wiremock:8080/catalog/orders/_search', verb: 'requested' }))).toBe('POST /catalog/orders/_search answers');
    expect(draftGivenPhrase(item({ family: 'db', title: 'checkout · row created', verb: 'createdIn' }))).toBe('a checkout exists');
    expect(draftGivenPhrase(item({ family: 'messages', title: 'orders.updates', verb: 'sent' }))).toBe('a message is on orders.updates');
  });
});

describe('a Given added to the scenario', () => {
  const scenario = ['  Scenario: Search', '    Given the order "o-1" exists', '      """', '      {}', '      """', '    When a customer searches the orders', '    Then the response status is 200'].join('\n');

  it('goes just before the When, after the DocString of the Given above, as And after a Given', () => {
    const added = insertGiven(scenario, 'the search answers');
    expect(added.text.split('\n')).toEqual([...scenario.split('\n').slice(0, 5), '    And the search answers', ...scenario.split('\n').slice(5)]);
    expect(added.line).toBe(5);
    expect(added.text.slice(added.selection.start, added.selection.end)).toBe('the search answers');
  });

  it('starts with Given when the scenario has none yet', () => {
    expect(insertGiven('  Scenario: S\n    When x', 'y').text).toBe('  Scenario: S\n    Given y\n    When x');
  });

  it('goes at the end when the scenario has no When yet', () => {
    expect(insertGiven('  Scenario: S\n    Given x', 'y').text).toBe('  Scenario: S\n    Given x\n    And y');
  });
});

describe('a step the composer added, taken back out', () => {
  it('leaves the scenario as it was before the drop', () => {
    const scenario = '  Scenario: S\n    Given x\n    When y\n    Then z';
    const added = insertThen(scenario, 'a checkout is created');

    expect(withoutAddedStep(added.text, { line: added.line, phrase: 'a checkout is created' })).toBe(scenario);
  });

  it('hands its keyword to the And that followed it', () => {
    const first = insertGiven('  Scenario: S\n    When y', 'a stock exists');
    const second = insertGiven(first.text, 'a price exists');

    expect(withoutAddedStep(second.text, { line: first.line, phrase: 'a stock exists' })).toBe('  Scenario: S\n    Given a price exists\n    When y');
  });

  it('keeps a step the author rewrote since: it is their writing now', () => {
    const added = insertThen('  Scenario: S\n    When y', 'a checkout is created');
    const rewritten = added.text.replace('a checkout is created', 'the basket is checked out');

    expect(withoutAddedStep(rewritten, { line: added.line, phrase: 'a checkout is created' })).toBeUndefined();
  });
});
