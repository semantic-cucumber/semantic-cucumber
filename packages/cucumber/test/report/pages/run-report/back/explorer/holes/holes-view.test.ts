import { Window } from '../../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../../src/vocabulary/scenario-identity';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const NAME = 'A shipment starts when the button is pressed';
const start = {
  scenario: NAME,
  key: scenarioKey('features/shipping.feature', 4, NAME),
  label: NAME,
  feature: 'features/shipping.feature',
  domain: 'shipping',
  line: 4,
  actors: ['customer'],
  roles: [],
  actions: ['Start a shipment'],
  events: [],
  emittedEvents: [],
  outcomes: ['200'],
  inputs: [],
  effects: [],
  stateChanges: [],
  absences: [],
  semanticSteps: 1,
  steps: 1,
  gherkin: [{ text: 'a customer starts a shipment', role: 'action', semantic: true }],
};

const execution = {
  summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1 },
  byScenario: {
    [start.key]: { status: 'passed', durationMs: 1, silentEffects: [{ system: 'db:shipping.shipment', change: { kind: 'entries', count: 2 } }] },
  },
};

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

async function holes() {
  const window = new Window({ url: 'http://localhost/report.html' });
  windows.push(window);
  window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [start], scenariosWithOneAct: [start], execution } as never));
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  return { document, clean };
}

describe('an effect checked under the double name of a facet (d14)', () => {
  it('is no hole, its real name telling which table was checked', async () => {
    const CHECKED = 'A shipment starts and its rows are checked';
    const checker = { ...start, scenario: CHECKED, label: CHECKED, line: 9, key: scenarioKey('features/shipping.feature', 9, CHECKED) };
    const withChecker = {
      ...execution,
      byScenario: {
        [start.key]: { status: 'passed', durationMs: 1, silentEffects: [{ system: 'db:shipping.shipment', systemKey: 'db:shipping.shipment', change: { kind: 'entries', count: 2 } }] },
        [checker.key]: { status: 'passed', durationMs: 1, observedEffects: [{ system: 'db:shipping.shipment / db:shipping.shipment.created', systemName: 'db:shipping.shipment.created', systemKey: 'db:shipping.shipment', change: { kind: 'entries', count: 1 } }] },
      },
    };
    const window = new Window({ url: 'http://localhost/report.html' });
    windows.push(window);
    window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [start, checker], scenariosWithOneAct: [start, checker], execution: withChecker } as never));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.querySelectorAll('#holesBody .holes-list__block').length).toBe(0);
    expect(window.document.querySelector('#holesBody')?.textContent?.trim()).toBe('No hole detected. A hole is an effect observed during a use case that none of its scenarios checks in full.');
  });
  it('is no hole when another scenario checks a facet of the table, its key naming the facet', async () => {
    const CHECKED = 'A shipment starts and its creation is checked';
    const checker = { ...start, scenario: CHECKED, label: CHECKED, line: 9, key: scenarioKey('features/shipping.feature', 9, CHECKED) };
    const withChecker = {
      ...execution,
      byScenario: {
        [start.key]: { status: 'passed', durationMs: 1, silentEffects: [{ system: 'db:shipping.shipment', systemKey: 'db:shipping.shipment', change: { kind: 'entries', count: 2 } }] },
        [checker.key]: { status: 'passed', durationMs: 1, observedEffects: [{ system: 'db:shipping.shipment.created', systemKey: 'db:shipping.shipment.created', change: { kind: 'entries', count: 1 } }] },
      },
    };
    const window = new Window({ url: 'http://localhost/report.html' });
    windows.push(window);
    window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [start, checker], scenariosWithOneAct: [start, checker], execution: withChecker } as never));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.querySelectorAll('#holesBody .holes-list__block').length).toBe(0);
  });
});

describe('the holes card of the summary (d13)', () => {
  it('counts the effects observed but checked in no scenario played, and says so', async () => {
    const { document, clean } = await holes();
    const card = [...document.querySelectorAll('#homeCta .home-cta-card')].find((element) => element.querySelector('.home-cta-verb')?.textContent === 'Fill the holes');

    expect(clean(`${card?.querySelector('.home-cta-n')?.textContent} ${card?.querySelector('.home-cta-u')?.textContent}`)).toBe('1 effect observed but not checked in the scenarios played');
  });
});

describe('the lede of the holes page (d13)', () => {
  it('says a hole may be checked by a scenario the page leaves out, the two cases that leave one out, and the remedy', async () => {
    const { document, clean } = await holes();

    expect(clean(document.querySelector('#holesOverlay .view-lede')?.textContent)).toBe(
      'An effect observed during a use case that none of its scenarios checks in full with effect phrases (for example .createdIn or .updatedIn). It may be checked by no phrase at all, or only for some of its rows, calls or messages. Only the scenarios semantic-cucumber can analyse are taken into account. An effect checked by a scenario left out therefore shows here as a hole. A scenario is left out in two cases: – one of its Whens or Thens is a plain Cucumber step, and semantic-cucumber cannot tell what that step checks. – only its Givens are plain Cucumber steps, but a When or a Then carries a .forLegacyScenarios, and the library then runs that callback, which is not semantic. In both cases, migrate the plain Cucumber steps of the scenario for it to be taken into account. Sorted by number of effects.',
    );
  });
});

describe('the holes page', () => {
  it('heads the page like a view, with a way back to the summary', async () => {
    const { document, clean } = await holes();

    expect(clean(document.querySelector('#holesOverlay .view-title')?.textContent)).toBe('Effects observed but not checked');
    expect(clean(document.getElementById('holesOverlayClose')?.textContent)).toBe('← Back to the summary');
  });

  it('names each action with the count of its effects no sentence asserts, and lists them', async () => {
    const { document, clean } = await holes();
    const block = document.querySelector('#holesBody .holes-list__block');

    expect(clean(block?.querySelector('.holes-list__action')?.textContent)).toBe('Start a shipment');
    expect(clean(block?.querySelector('.holes-list__count')?.textContent)).toBe('1effect not checked');
    expect([...(block?.querySelectorAll('.holes-list__system') ?? [])].map((effect) => effect.textContent)).toEqual(['db:shipping.shipment']);
  });

  it('opens the scenarios of the action, the one producing the effect marked', async () => {
    const { document, clean } = await holes();

    (document.querySelector('#holesBody .holes-list__go') as unknown as { click(): void }).click();

    expect(clean(document.getElementById('ucHolesScnTitle')?.textContent)).toBe('Start a shipment');
    expect(clean(document.querySelector('#ucHolesScnBody .hole-scenarios__card--producing .badge--warning')?.textContent)).toBe('produces an unchecked effect');
    expect(clean(document.querySelector('#ucHolesScnBody .hole-scenarios__no-effect')?.textContent)).toBe('no side effect checked');
  });
});
