import { describe, expect, it } from 'vitest';

import type { Adapters } from '@semantic-cucumber/system/adapters';
import {
  installReplay,
  type ReplayScenarioParameter,
  type ReplayStepParameter,
} from '../../../src/runtime/replay/install-replay';
import type { ReplayKeyframe } from '../../../src/model/facts/run/execution';
import { landmarksLog } from '../../../src/runtime/replay/landmarks-log';
import { forgetDeclaredSelectors } from '../../../src/runtime/front/elements/declared-containers';
import { UI, forgetDeclaredPages, usePages } from '../../../src/runtime/front/pages';
import { pageScopesLog } from '../../../src/runtime/replay/page-scopes-log';

const frame = (moment: Adapters.DomKeyframe['moment'], url: string): Adapters.DomKeyframe => ({
  moment,
  url,
  viewport: { width: 1280, height: 720 },
  scroll: { x: 0, y: 0 },
  snapshot: {},
});

const ASSETS: Adapters.ReplayAssets = { byUrl: { 'http://a/logo.svg': 'h' }, contents: {}, missing: [] };

/** A capture driven by the test: `gesture()` plays what the client does before a gesture. */
function fakeCapture() {
  let listener: ((keyframe: Adapters.DomKeyframe) => void) | undefined;
  let landmarkListener: ((locator: Adapters.SerializedLocator, url: string) => void) | undefined;
  let subscriptions = 0;
  const noted: (readonly string[])[] = [];
  const notedTargets: (readonly string[])[] = [];
  const notedScopes: (readonly string[])[] = [];
  let outcomes = 0;
  const arrivals: [string, string | undefined][] = [];
  const highlighted: (readonly Adapters.OutcomeHighlight[] | undefined)[] = [];
  const capture: Adapters.ReplayCapture = {
    onKeyframe: (l) => {
      subscriptions += 1;
      listener = l;
    },
    onLandmark: (l) => {
      landmarkListener = l;
    },
    noteContainers: (selectors) => {
      noted.push(selectors);
    },
    noteTargets: (selectors) => {
      notedTargets.push(selectors);
    },
    noteScopes: (selectors) => {
      notedScopes.push(selectors);
    },
    captureOutcome: async (highlights) => {
      outcomes += 1;
      highlighted.push(highlights);
      return frame('outcome', `/outcome-${outcomes}`);
    },
    beforeMessageReceived: async (eventName, channel) => {
      arrivals.push([eventName, channel]);
      listener?.(frame('gesture', `/before-${eventName}`));
    },
    assets: async () => ASSETS,
    startingPage: () => undefined,
  };
  return {
    capture,
    gesture: (url: string) => listener?.(frame('gesture', url)),
    noted,
    notedTargets,
    notedScopes,
    waitFor: (locator: Adapters.SerializedLocator) => landmarkListener?.(locator, 'http://h/orders'),
    subscriptions: () => subscriptions,
    outcomes: () => outcomes,
    arrivals,
    highlighted,
  };
}

/** Cucumber's hooks, captured instead of installed. */
type Outcome = { onScreen: boolean; highlights: readonly Adapters.OutcomeHighlight[] };
const ON_SCREEN: Outcome = { onScreen: true, highlights: [] };

function harness(capture: Adapters.ReplayCapture | undefined, outcomeOfStep: () => Outcome = () => ON_SCREEN) {
  let stepReadsBegun = 0;
  let before: ((p: ReplayScenarioParameter) => void) | undefined;
  let beforeStep: ((p: ReplayStepParameter) => void) | undefined;
  let afterStep: ((p: ReplayStepParameter) => Promise<void>) | undefined;
  let after: ((p: ReplayScenarioParameter) => void) | undefined;
  let afterAll: (() => Promise<void>) | undefined;
  let afterAllTimeout: number | undefined;
  let beforeMessagePublished: ((eventName: string, channel: string | undefined) => Promise<void>) | undefined;
  const replays: { feature: string; scenario: string; keyframes: readonly ReplayKeyframe[] }[] = [];
  const assets: Adapters.ReplayAssets[] = [];

  installReplay({
    before: (h) => (before = h),
    beforeStep: (h) => (beforeStep = h),
    afterStep: (h) => (afterStep = h),
    after: (h) => (after = h),
    afterAll: (options, h) => {
      afterAllTimeout = options.timeout;
      afterAll = h;
    },
    beforeMessagePublished: (h) => (beforeMessagePublished = h),
    capture: () => capture,
    recordReplay: (identity, keyframes) => replays.push({ feature: identity.feature, scenario: identity.scenario, keyframes }),
    recordAssets: (recorded) => assets.push(recorded),
    beginStepReads: () => {
      stepReadsBegun += 1;
    },
    outcomeOfStep,
  });

  const pickle = { name: 'crée une tâche', uri: 'features/tasks/create-task.feature', steps: [{ id: 's0' }, { id: 's1' }, { id: 's2' }] };
  return {
    stepReadsBegun: () => stepReadsBegun,
    replays,
    assets,
    startScenario: () => before?.({ pickle }),
    step: async (id: string, type: string, during: () => void = () => undefined, status = 'PASSED') => {
      beforeStep?.({ pickleStep: { id, type } });
      during();
      await afterStep?.({ pickleStep: { id, type }, result: { status } });
    },
    endScenario: () => after?.({ pickle }),
    endRun: () => afterAll?.(),
    afterAllTimeout: () => afterAllTimeout,
    publishMessage: (eventName: string, channel?: string) => beforeMessagePublished?.(eventName, channel),
  };
}

describe('installReplay', () => {
  it('tells the capture, before each scenario, the containers the pages declare and only the page can tell', () => {
    forgetDeclaredSelectors();
    UI.components.list(UI.by.css('li.order'), { fields: { number: '.number' }, actions: { cancel: 'Cancel' } });
    const fake = fakeCapture();
    harness(fake.capture).startScenario();

    expect(fake.noted).toEqual([['li.order']]);
  });

  it('tells the capture, before each scenario, the targets the pages declare by CSS', () => {
    forgetDeclaredSelectors();
    UI.components.list(UI.by.css('li.order'), { fields: { number: '.number' }, actions: { count: UI.by.css('.count') } });
    const fake = fakeCapture();
    harness(fake.capture).startScenario();

    expect(fake.notedTargets).toEqual([['.count']]);
  });

  it('tells the capture, before each scenario, the scope roots of the pages listed', () => {
    forgetDeclaredPages();
    usePages([
      UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: {} }),
      UI.layout({ description: 'The chrome', scope: [UI.by.css('header')], elements: {} }),
    ]);
    const fake = fakeCapture();
    harness(fake.capture).startScenario();

    expect(fake.notedScopes).toEqual([['main', 'header']]);
  });

  // Kept with each scenario's images: the report tells by them which page or layout an element seen stands in.
  it('records, beside the images of a scenario, the scope of each page listed', async () => {
    forgetDeclaredPages();
    usePages([
      UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: {} }),
      UI.layout({ description: 'The chrome', scope: [UI.by.css('header')], elements: {} }),
    ]);
    const fake = fakeCapture();
    const h = harness(fake.capture);
    pageScopesLog.reset();
    h.startScenario();
    await h.step('s1', 'Action', () => fake.gesture('/cart'));
    h.endScenario();

    expect(pageScopesLog.snapshot().map(({ scenario, pageScopes }) => ({ scenario, pageScopes }))).toEqual([
      { scenario: 'crée une tâche', pageScopes: [{ route: '/cart', roots: ['main'] }, { route: '*', roots: ['header'] }] },
    ]);
  });

  it('records the targets a scenario waited for, each with its step, apart from its images', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture);
    landmarksLog.reset();
    h.startScenario();
    await h.step('s1', 'Action', () => fake.waitFor({ kind: 'testId', value: 'signed-in-as' }));
    h.endScenario();

    expect(landmarksLog.snapshot().map(({ scenario, landmarks }) => ({ scenario, landmarks }))).toEqual([
      { scenario: 'crée une tâche', landmarks: [{ step: 1, locator: { kind: 'testId', value: 'signed-in-as' }, url: 'http://h/orders' }] },
    ]);
  });

  it('records the images from before a gesture and after a Then, attached to their steps', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture);

    h.startScenario();
    await h.step('s0', 'Context');
    await h.step('s1', 'Action', () => {
      fake.gesture('/fill');
      fake.gesture('/click');
    });
    await h.step('s2', 'Outcome');
    h.endScenario();

    expect(h.replays).toHaveLength(1);
    expect(h.replays[0]!.scenario).toBe('crée une tâche');
    expect(h.replays[0]!.keyframes.map(({ moment, url, step, role }) => ({ moment, url, step, role }))).toEqual([
      { moment: 'gesture', url: '/fill', step: 1, role: 'action' },
      { moment: 'gesture', url: '/click', step: 1, role: 'action' },
      { moment: 'outcome', url: '/outcome-1', step: 2, role: 'outcome' },
    ]);
  });

  it('does not capture the outcome of a skipped Then, which waited for nothing', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture);

    h.startScenario();
    await h.step('s2', 'Outcome', undefined, 'SKIPPED');

    expect(fake.outcomes()).toBe(0);
  });

  it('shows the screen a step failed on, even a When whose gesture did not happen', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture);

    h.startScenario();
    await h.step('s1', 'Action', undefined, 'FAILED');
    h.endScenario();

    expect(h.replays[0]!.keyframes.map(({ moment, step, failed }) => ({ moment, step, failed }))).toEqual([{ moment: 'outcome', step: 1, failed: true }]);
  });

  it('shows the screen of a failed Then even if it did not read the screen', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture, () => ({ onScreen: false, highlights: [] }));

    h.startScenario();
    await h.step('s2', 'Outcome', undefined, 'FAILED');

    expect(fake.outcomes()).toBe(1);
    expect(fake.highlighted).toEqual([undefined]);
  });

  it('captures the outcome only after a Then, never after a Given or a When', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture);

    h.startScenario();
    await h.step('s0', 'Context');
    await h.step('s1', 'Action');

    expect(fake.outcomes()).toBe(0);
  });

  it('subscribes to the capture only once, whatever the number of scenarios', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture);

    h.startScenario();
    h.endScenario();
    h.startScenario();
    h.endScenario();

    expect(fake.subscriptions()).toBe(1);
  });

  it('records nothing for a scenario without an image', async () => {
    const h = harness(fakeCapture().capture);

    h.startScenario();
    await h.step('s0', 'Context');
    h.endScenario();

    expect(h.replays).toEqual([]);
  });

  it('gives the asset collection more than the 5 s a Cucumber hook has by default', () => {
    expect(harness(fakeCapture().capture).afterAllTimeout()).toBeGreaterThan(5_000);
  });

  it('takes an image when an event pushed to the page arrives, attached to the When that pushes it', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture);

    h.startScenario();
    await h.step('s0', 'Context');
    await h.step('s1', 'Action', () => void h.publishMessage('stockLevelsUpdated', 'WebSocket'));
    h.endScenario();

    expect(fake.arrivals).toEqual([['stockLevelsUpdated', 'WebSocket']]);
    expect(h.replays[0]!.keyframes.map((keyframe) => [keyframe.url, keyframe.step])).toContainEqual(['/before-stockLevelsUpdated', 1]);
  });

  it('hands over the run’s assets at the end of the run', async () => {
    const h = harness(fakeCapture().capture);
    await h.endRun();
    expect(h.assets).toEqual([ASSETS]);
  });

  it('does nothing without a capture: a back corpus, or a front that did not ask for one', async () => {
    const h = harness(undefined);

    h.startScenario();
    await h.step('s2', 'Outcome');
    h.endScenario();
    await h.endRun();

    expect(h.replays).toEqual([]);
    expect(h.assets).toEqual([]);
  });

  it('does not make an off-screen Then a stop of the journey', async () => {
    const fake = fakeCapture();
    const h = harness(fake.capture, () => ({ onScreen: false, highlights: [] }));

    h.startScenario();
    await h.step('s2', 'Outcome');

    expect(fake.outcomes()).toBe(0);
  });

  it('passes what the Then read to the capture, to highlight it', async () => {
    const fake = fakeCapture();
    const projection = { subject: '/tasks::taskList', select: '.task', selectKind: 'css' as const, data: '(e) => ({})', mode: 'state' as const, capture: false };
    const highlights = [{ projection, items: [{ title: 'Write tests' }] }];
    const h = harness(fake.capture, () => ({ onScreen: true, highlights }));

    h.startScenario();
    await h.step('s2', 'Outcome');

    expect(fake.highlighted).toEqual([highlights]);
  });

  it('listens to the reads of each step from its start', async () => {
    const h = harness(fakeCapture().capture);

    h.startScenario();
    await h.step('s0', 'Context');
    await h.step('s1', 'Action');

    expect(h.stepReadsBegun()).toBe(2);
  });
});
