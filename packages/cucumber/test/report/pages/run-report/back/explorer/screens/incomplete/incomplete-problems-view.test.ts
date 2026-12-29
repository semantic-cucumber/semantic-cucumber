import { Window } from '../../../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../src/report/pages/run-report/document/render-report';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const NAME = 'An order is placed';
const KEY = 'order/place.feature:5|An order is placed';
const placing = {
  scenario: NAME,
  key: KEY,
  label: NAME,
  feature: 'features/order/place.feature',
  domain: 'order',
  line: 5,
  actors: ['customer'],
  roles: [],
  actions: ['Place an order'],
  events: [],
  emittedEvents: [],
  outcomes: ['201'],
  inputs: [],
  effects: [],
  stateChanges: [],
  absences: [],
  semanticSteps: 1,
  steps: 5,
  gherkin: [
    { text: 'the customer lives in France', role: 'context', semantic: false, line: 2, keyword: 'Given' },
    { text: 'the customer is signed in', role: 'context', semantic: false, line: 3, keyword: 'And' },
    { text: 'the cart holds a book', role: 'context', semantic: false, line: 6, keyword: '*' },
    { text: 'the customer places an order', role: 'action', semantic: true, line: 7, keyword: 'When' },
    { text: 'the order is placed', role: 'outcome', semantic: true, line: 8, keyword: 'Then' },
    { text: 'no mail is sent', role: 'outcome', semantic: true, line: 9, keyword: 'But' },
  ],
};

const incompleteness = {
  measuredWithRun: true,
  total: 1,
  complete: 0,
  semantic: 0,
  counts: { noUseCase: 0, classicGiven: 1, classicThen: 0, undefinedStep: 0, severalActs: 0, unassertedEffect: 0, uncalledMock: 1, missedOutage: 0, unmockedQuery: 0, earlyEmptiness: 0 },
  scenarios: [
    {
      key: KEY,
      problems: [
        { kind: 'classicGiven', line: 3, text: 'the customer is signed in' },
        { kind: 'uncalledMock', line: 2, text: 'the customer lives in France', detail: 'customers:profile:me' },
        { kind: 'uncalledMock', line: 5, detail: 'customers:profile:address' },
        { kind: 'missedOutage', line: 6, text: 'the cart holds a book', detail: 'catalog:api' },
      ],
    },
  ],
};

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

async function incomplete(problem?: string) {
  const window = new Window({ url: `http://localhost/report.html#tab=explorer&explore=incomplete${problem === undefined ? '' : `&problem=${problem}`}` });
  windows.push(window);
  window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [placing], incompleteness } as never));
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const lines = () => [...document.querySelectorAll('#incRows .inc-problem')].map((item) => clean(`${item.querySelector('.inc-line')?.textContent} ${item.querySelector('.inc-text')?.textContent}`));
  return { document, clean, lines };
}

describe('a mock never called, in the view of the incomplete scenarios (d15)', () => {
  it('names the mock and the step that posed it', async () => {
    const { lines } = await incomplete();

    expect(lines()).toContain(':2 customers:profile:me, posed by “the customer lives in France”');
  });

  it('names a system down never met and the step that made it unavailable', async () => {
    const { lines } = await incomplete();

    expect(lines()).toContain(':6 catalog:api, made unavailable by “the cart holds a book”');
  });

  it('shows only the lines of the problem filtered on, every line of the scenario otherwise', async () => {
    expect((await incomplete('uncalledMock')).lines()).toEqual([':2 customers:profile:me, posed by “the customer lives in France”', ':5 customers:profile:address']);
    expect((await incomplete('testGaps')).lines()).toHaveLength(4);
    expect((await incomplete()).lines()).toHaveLength(4);
  });
});

describe('the line of a problem, in the view of the incomplete scenarios', () => {
  it('shows on hover or focus the steps around it, the step at stake marked', async () => {
    const { document, clean } = await incomplete('uncalledMock');
    const line = document.querySelector('#incRows .inc-at');
    (line?.querySelector('.inc-line') as unknown as { focus(): void }).focus();

    expect(line?.querySelector('.inc-line')?.getAttribute('tabindex')).toBe('0');
    expect([...(line?.querySelectorAll('.inc-peek li') ?? [])].map((step) => clean(step.textContent))).toEqual([
      '2 Given the customer lives in France',
      '3 And the customer is signed in',
      '6 * the cart holds a book',
    ]);
    expect(clean(line?.querySelector('.inc-peek .inc-peek-on')?.textContent)).toBe('2 Given the customer lives in France');
  });

  it('offers no box on a line that is no step', async () => {
    const { document } = await incomplete('uncalledMock');
    const scenarioLine = [...document.querySelectorAll('#incRows .inc-line')].find((line) => line.textContent === ':5');

    expect(scenarioLine?.hasAttribute('tabindex')).toBe(false);
    expect(scenarioLine?.classList.contains('inc-line-peek')).toBe(false);
  });
});

describe('the Gherkin of an incomplete scenario', () => {
  it('says each keyword as written in the file', async () => {
    const { document, clean } = await incomplete();

    (document.querySelector('#incRows .inc-gherkin-toggle') as unknown as { click(): void }).click();

    expect([...document.querySelectorAll('#incRows .inc-step-kw')].map((word) => clean(word.textContent))).toEqual(['Given', 'And', '*', 'When', 'Then', 'But']);
  });
});

describe('an unchecked effect, in the view of the incomplete scenarios', () => {
  async function withEffect(samples: readonly string[]) {
    const window = new Window({ url: 'http://localhost/report.html#tab=explorer&explore=incomplete' });
    windows.push(window);
    const unchecked = { ...incompleteness, scenarios: [{ key: KEY, problems: [{ kind: 'unassertedEffect', line: 7, detail: 'db:shop.orders' }] }] };
    const execution = {
      summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1 },
      byScenario: { [KEY]: { status: 'passed', durationMs: 1, silentEffects: [{ system: 'db:shop.orders', change: { kind: 'entries', count: 1 }, samples }] } },
    };
    window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [placing], incompleteness: unchecked, execution } as never));
    await window.happyDOM.waitUntilComplete();
    return window.document;
  }

  it('opens what the act wrote in the side panel', async () => {
    const document = await withEffect(['{"id":"o1","status":"PLACED"}']);

    (document.querySelector('#incRows .inc-problem .inc-text') as unknown as HTMLElement).click();

    expect(document.getElementById('ucPayloadBody')?.textContent).toContain('PLACED');
  });

  it('leaves the effect as text when the run kept nothing of it', async () => {
    const document = await withEffect([]);

    expect(document.querySelector('#incRows .inc-problem .inc-text')?.hasAttribute('data-pl')).toBe(false);
  });
});
