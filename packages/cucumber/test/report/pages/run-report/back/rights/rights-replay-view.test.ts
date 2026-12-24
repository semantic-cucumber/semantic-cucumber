import { Window } from '../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../src/model/check';
import type { ReplayKeyframe } from '../../../../../../src/model/facts/run/execution';
import { buildReportModel } from '../../../../../../src/model/judgements/project/model';
import { ReplayProjector } from '../../../../../../src/model/facts/run/replay-view';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../src/vocabulary/scenario-identity';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const NAME = 'The board shows the tasks';
const board = {
  scenario: NAME,
  key: scenarioKey('features/board.feature', 3, NAME),
  label: NAME,
  feature: 'features/board.feature',
  domain: 'board',
  line: 3,
  actors: ['user'],
  roles: [],
  actions: ['Show the board'],
  events: [],
  emittedEvents: [],
  outcomes: ['200'],
  inputs: [],
  effects: [],
  stateChanges: [],
  absences: [],
  semanticSteps: 1,
  steps: 1,
  gherkin: [{ text: 'the board shows the tasks', role: 'outcome', semantic: true }],
};

const frame: ReplayKeyframe = {
  moment: 'outcome',
  step: 0,
  role: 'outcome',
  url: 'http://localhost:4300/board',
  viewport: { width: 1280, height: 720 },
  scroll: { x: 0, y: 0 },
  snapshot: { type: 0, childNodes: [{ type: 2, tagName: 'img', attributes: { src: 'http://localhost:4300/lost.png' }, childNodes: [] }] },
} as unknown as ReplayKeyframe;

function replayedExecution() {
  const projector = new ReplayProjector(undefined);
  const replay = projector.view([frame]);
  return {
    summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1 },
    byScenario: { [board.key]: { status: 'passed', durationMs: 1, replay } },
    replayAssets: projector.assetTable(),
    replayNodes: projector.nodeTable(),
  };
}

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map(async (window) => { await window.happyDOM.abort(); await window.happyDOM.close(); }));
});

/** The page once drawn; a replay keeps its frame loading, so its rendering is not waited for to complete. */
async function open(hash: string, extra: Record<string, unknown> = {}) {
  const window = new Window({ url: `http://localhost/report.html${hash}`, settings: { disableIframePageLoading: true } });
  windows.push(window);
  window.document.write(renderFromModel({ ...buildReportModel(result), ...extra } as never));
  await new Promise((resolve) => window.setTimeout(resolve, 20));
  return window.document;
}

describe('the Rights view', () => {
  it('heads the view like the explorer views, its switch to the right', async () => {
    const document = await open('#tab=rights');

    expect(document.querySelector('#p-rights .view-title')?.textContent).toBe('Rights');
    expect(document.getElementById('rightsSwitch')?.closest('.view-filter')).not.toBeNull();
  });

  it('keeps the choice between people and systems with the actor cards it filters', async () => {
    const document = await open('#tab=rights');

    expect(document.getElementById('actorSeg')?.parentElement?.id).toBe('viewActor');
  });
});

describe('the replay', () => {
  it('folds the resources the run could not capture under the warning that counts them', async () => {
    const document = await open('#tab=explorer&explore=scenario&scenario=board.feature:3&view=replay', { scenarios: [board], execution: replayedExecution() });
    const missing = document.querySelector('.rp-missing');

    expect(missing?.tagName).toBe('DETAILS');
    expect(missing?.hasAttribute('open')).toBe(false);
    expect(missing?.querySelector('summary')?.textContent).toContain('1 resource');
    expect(missing?.querySelector('.rp-urls')?.textContent).toBe('http://localhost:4300/lost.png');
  });
});

describe('a message the page sends, in the replay', () => {
  const muting = {
    ...board,
    gherkin: [
      { text: 'the customer stops following the parcel', role: 'action', semantic: true },
      { text: 'the page asks to stop telling about "o-1"', role: 'outcome', semantic: true, systems: [{ key: 'live', family: 'push' }] },
    ],
  };
  const click = { ...frame, moment: 'gesture', step: 0, role: 'action', gesture: { verb: 'click', target: {} } } as unknown as ReplayKeyframe;
  const sentExecution = () => {
    const projector = new ReplayProjector(undefined);
    const replay = projector.view([click]);
    return {
      summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1 },
      byScenario: { [board.key]: { status: 'passed', durationMs: 1, replay, observedEffects: [{ system: 'live:mute', systemKey: 'live:mute', change: { kind: 'entries', count: 1 }, samples: ['{"orderId":"o-1"}'] }] } },
      replayAssets: projector.assetTable(),
      replayNodes: projector.nodeTable(),
    };
  };

  it('ties the Then to the gesture that sent the message, instead of calling it off screen', async () => {
    const document = await open('#tab=explorer&explore=scenario&scenario=board.feature:3&view=replay', { scenarios: [muting], execution: sentExecution() });
    const then = document.querySelector('.rp-step[data-step="1"]');

    expect(then?.hasAttribute('disabled')).toBe(false);
    expect(then?.querySelector('.rp-off')).toBeNull();
    expect(then?.querySelector('.rp-sent')?.textContent).toBe('sent by the page');
  });

  it('leads from the Then to the gesture that sent the message', async () => {
    const document = await open('#tab=explorer&explore=scenario&scenario=board.feature:3&view=replay', { scenarios: [muting], execution: sentExecution() });

    expect(document.querySelector('.rp-step[data-step="1"]')?.getAttribute('data-frame')).toBe('0');
  });
});
