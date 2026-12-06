import { CATALOGS, createTranslator } from '../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { observationGapsOf, observedRunsNotice } from '../../../src/report/generation/observation-gaps';

const en = createTranslator(CATALOGS.en, 'en');
const effect = { system: 'db:shop.orders' };
const played = { feature: 'features/orders/place.feature', line: 3 };

describe('what the observation of a run found, said without the report', () => {
  it('says the passed scenario that left an effect unchecked, the mock never called and the dependency never met', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'An order is placed', status: 'passed', silentEffects: [effect] },
        { ...played, scenario: 'A label is mocked', status: 'passed', uncalledStubs: ['carrier:labels:createLabel'] },
        { ...played, scenario: 'The carrier is down', status: 'passed', outages: [{ system: 'carrier:labels', met: [], missed: ['carrier:labels:createLabel'] }] },
      ],
      ['shopCache'],
      en,
    );

    expect(notice.split('\n')).toEqual([
      '',
      '1 scenario left an effect that no effect phrase checks (for example .createdIn or .updatedIn): An order is placed',
      '1 scenario set up a stub the service never called, from its setup to the end of the scenario: A label is mocked',
      '1 scenario put down a dependency its When never met: The carrier is down',
      '1 declared system no phrase measures: shopCache',
    ]);
  });

  // It stopped before the phrase that would have checked it: the effect is unreached, not unverified. A red scenario is
  // seen without a line on its scope.
  it('leaves out the effect of a scenario that did not pass, and says nothing of it', () => {
    expect(observedRunsNotice([{ ...played, scenario: 'An order is placed', status: 'failed', silentEffects: [effect] }], [], en)).toBe('');
  });

  it('counts a scenario once whatever its ways, and names the way its gap showed in when the other did not leave it', () => {
    const notice = observationGapsOf(
      [
        { ...played, scenario: 'An order is placed', status: 'passed', silentEffects: [effect] },
        { ...played, scenario: 'An order is placed · via the legacy route', status: 'passed', silentEffects: [effect] },
        { ...played, line: 9, scenario: 'An order is cancelled', status: 'passed' },
        { ...played, line: 9, scenario: 'An order is cancelled · via the legacy route', status: 'passed', uncalledStubs: ['carrier:labels:cancelLabel'] },
      ],
      () => 'the current route',
    );

    expect(notice.unverifiedEffects).toEqual({ count: 1, places: ['An order is placed'] });
    expect(notice.uncalledStubs).toEqual({ count: 1, places: ['An order is cancelled (via the legacy route)'] });
  });

  it('says on how many scenarios its finding bears, even with nothing found, and the rule that set the others apart', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'An order is placed', status: 'passed' },
        { ...played, line: 9, scenario: 'A confirmed order is shipped', status: 'passed', effectsNotJudged: 'eventReceived' },
        { ...played, line: 15, scenario: 'A cancelled order is not shipped', status: 'passed', effectsNotJudged: 'eventReceived' },
      ],
      [],
      en,
    );

    expect(notice.split('\n')).toEqual([
      '',
      'The only scenario judged, out of 3, left no unverified effect on a declared system. A call to an undeclared route is not counted here, and the Box of the scenario shows it apart. Scenarios triggered by an event are not judged on their effects.',
    ]);
  });

  it('counts executions, and says why there are more than scenarios, once a scenario was played by several ways of doing', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'An order is placed', status: 'passed', silentEffects: [effect] },
        { ...played, scenario: 'An order is placed · via the legacy route', status: 'passed' },
        { ...played, line: 9, scenario: 'A confirmed order is shipped', status: 'passed', effectsNotJudged: 'eventReceived' },
      ],
      [],
      en,
    );

    expect(notice.split('\n')).toEqual([
      '',
      '1 scenario left an effect that no effect phrase checks (for example .createdIn or .updatedIn): An order is placed (via default)',
      '   This count covers the 2 executions judged, out of 3. Scenarios triggered by an event are not judged on their effects.',
      '     A scenario has several executions when one of its steps has several ways of doing (.via).',
    ]);
  });

  it('says nothing of its scope when every execution was judged', () => {
    expect(observedRunsNotice([{ ...played, scenario: 'An order is placed', status: 'passed' }], [], en)).toBe('');
  });
});

describe('a query called without a mock, said without the report', () => {
  const unmocked = { operation: 'catalog:products:readProduct' };

  it('names the scenario, and none an event triggers', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'A product no longer sold is refused', status: 'passed', unmockedQueries: [unmocked] },
        { ...played, line: 9, scenario: 'A confirmed order is shipped', status: 'passed', unmockedQueries: [unmocked], receivedEvents: [{ id: 'order.confirmed' }] },
      ],
      [],
      en,
    );

    expect(notice).toContain('1 scenario called a query no stub answered, and the mock server returned its own response: A product no longer sold is refused');
  });
});
