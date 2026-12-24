import { Window } from '../../../../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../../../../src/vocabulary/scenario-identity';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;
const FEATURE = 'features/order/read.feature';

const scenario = (line: number, name: string) => ({
  scenario: name,
  key: scenarioKey(FEATURE, line, name),
  label: name,
  feature: FEATURE,
  domain: 'order',
  line,
  actors: ['customer'],
  roles: [],
  actions: ['Read an order'],
  events: [],
  emittedEvents: [],
  outcomes: ['200'],
  inputs: [],
  effects: [],
  stateChanges: [],
  absences: [],
  semanticSteps: 2,
  steps: 2,
  gherkin: [],
});
const reads = scenario(3, 'A customer reads an order');
const refused = scenario(9, 'A customer reads an order of another account');

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

async function explorer(view = 'box') {
  const window = new Window({ url: `http://localhost/report.html#tab=explorer&explore=scenario&scenario=read.feature:3&view=${view}` });
  windows.push(window);
  window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [reads, refused] } as never));
  await window.happyDOM.waitUntilComplete();
  const document = window.document as unknown as Document;
  const globalSwitch = () => document.getElementById('ucViewSwitch');
  const chosen = () => globalSwitch()?.querySelector('button.on')?.getAttribute('data-view');
  const open = (key: string) => (window as unknown as { openScenarioByKey: (key: string) => void }).openScenarioByKey(key);
  return { document, globalSwitch, chosen, open };
}

describe('the choice of the view of a scenario, kept across the explorer', () => {
  // In the bar, it read as a third row of tabs: it sits by what it changes, the scenario shown.
  it('sits in the page of the scenario, beside what it changes, and no longer in the bar of the explorer', async () => {
    const { document, globalSwitch } = await explorer();

    expect(globalSwitch()?.hidden).toBe(false);
    expect(globalSwitch()?.closest('#exploreScenario')).not.toBeNull();
    expect(document.querySelector('.explore-tabs [data-view="sequence"]')).toBeNull();
  });

  it('keeps the view chosen from one scenario to the next', async () => {
    const { document, globalSwitch, chosen, open } = await explorer();
    (globalSwitch()?.querySelector('[data-view="sequence"]') as HTMLElement | null)?.click();
    open(refused.key);

    expect(chosen()).toBe('sequence');
    expect(document.querySelector('#usecaseBox .uc-stage')).toBeNull();
  });

  it('says a scenario has no replay rather than showing its Box, the replay staying chosen', async () => {
    const { document, chosen } = await explorer('replay');
    const notice = document.querySelector('#usecaseBox .view-missing')?.textContent ?? '';
    (document.querySelector('#usecaseBox .view-missing button') as HTMLElement | null)?.click();
    const boxShown = document.querySelector('#usecaseBox .uc-stage') !== null;

    expect(notice).toContain('This scenario has no replay');
    expect(boxShown).toBe(true);
    expect(chosen()).toBe('replay');
  });
});

describe('the tree of the domains beside the scenario', () => {
  it('unfolds down to the scenario an address shows, and lights it', async () => {
    const { document } = await explorer();
    const open = Array.from(document.querySelectorAll('#scnTree [aria-expanded="true"]'), (node) => node.textContent?.replace(/\s+/gu, ' ').trim());
    const current = document.querySelector('#scnTree [aria-current="true"]')?.textContent?.trim();

    expect(open).toEqual(['Order 2', 'Other scenarios 2']);
    expect(current).toBe('A customer reads an order');
  });

  it('shows the scenario a click picks in the tree', async () => {
    const { document } = await explorer();
    const other = Array.from(document.querySelectorAll('#scnTree .tree-scn')).find((node) => node.textContent?.includes('another account')) as HTMLElement | undefined;
    other?.click();

    expect(document.querySelector('#scnTree [aria-current="true"]')?.textContent?.trim()).toBe('A customer reads an order of another account');
    expect(document.querySelector('#ucHead')?.textContent).toContain('A customer reads an order of another account');
  });

  it('leaves the pickers of action and scenario out: the tree takes their place', async () => {
    const { document } = await explorer();

    expect((document.querySelector('.uc-pick') as HTMLElement | null)?.hidden).toBe(true);
  });
});
