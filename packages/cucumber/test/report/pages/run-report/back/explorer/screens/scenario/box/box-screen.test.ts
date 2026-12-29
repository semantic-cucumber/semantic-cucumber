// @vitest-environment happy-dom
// @vitest-environment-options { "settings": { "enableIframePageLoading": true, "disableCSSFileLoading": true, "handleDisabledFileLoadingAsSuccess": true } }
// A test ends before the frames of its replay have loaded their stylesheets: happy-dom would then report each of them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { rrwebBundle } from '@semantic-cucumber/replay/internal';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BoxScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/BoxScreen';
import { linkReports } from '../../../../../../../../../src/model/facts/project/cross-service';
import { crossLinksFor } from '../../../../../../../../../src/model/judgements/application/cross-service-links';
import { NO_NAVIGATION, type PageCommands } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';
import { teachFrameElement } from '../../../../../../../screen-guards/page-reading';
import { startExplorerOf, type ExplorerScenario, type LentExplorer } from '../../../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';

// The Box as the explorer shows it: its scenario the explorer's, its lanes towards the bench's
// other services linked as the server links them.
const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, '../../../../../../..', 'screen-guards/models');
const models = ['catalog', 'customers', 'inventory', 'notifications', 'orders', 'shipping'].map((name) =>
  JSON.parse(fs.readFileSync(path.join(MODELS, `demo-shop-${name}.model.json`), 'utf8')),
);
const shipping = models[5];
const storefront = JSON.parse(fs.readFileSync(path.join(MODELS, 'demo-shop-storefront.model.json'), 'utf8'));
const translate = createTranslator(CATALOGS.fr, 'fr') as Translate;
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) => scenario.key || `${scenario.feature.split('/').pop()}|${scenario.scenario}`;
const delivered = shipping.scenarios.find(
  (scenario: { feature: string; scenario: string }) => runKeyOf(scenario) === 'shipping/delivery.feature:10|The carrier reports a parcel delivered',
);

let commands: PageCommands = {};
let opened: unknown[] = [];
let drawings = 0;
let explorer: LentExplorer<ExplorerScenario>;

afterEach(() => {
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve));
};

function boxOf(model: typeof shipping, actions: Record<string, unknown> = {}): void {
  opened = [];
  drawings = 0;
  commands = {
    showPayload: (payloads: unknown) => opened.push(payloads),
    showSequenceDetail: (detail: unknown) => opened.push(detail),
    linkScript: () => (drawings += 1),
  };
  const crossLinks = crossLinksFor(models, linkReports(models), model.project);
  explorer = startExplorerOf(model, crossLinks);
  document.body.innerHTML = '<div id="exploreScenario"><div id="usecaseBox" data-screen="box" data-screen-model></div></div>';
  takeOverScreens(
    { box: BoxScreen as Screen<never> },
    document,
    pageContextOf('fr', translate, { crossLinks, ...actions }, undefined, { navigation: NO_NAVIGATION, commands, explorer }),
    model,
  );
}

const show = (scenario: { actions: string[] }) => explorer.pick({ kind: 'pinned', scenario, name: scenario.actions[0] ?? '' } as never);
const box = () => document.getElementById('usecaseBox')!;

describe('the Box of a scenario, given by the explorer', () => {
  it('says there is no scenario when the explorer has none to show', async () => {
    boxOf(shipping);

    explorer.pick({ kind: 'event', id: 'nothing.happened' });
    await settle();

    expect(box().textContent).toBe('Aucun scénario.');
  });

  it('draws the Box anew each time the explorer shows a scenario, the same one included', async () => {
    boxOf(shipping);
    await settle();
    const atLoad = drawings;
    const other = shipping.scenarios.find((scenario: { feature: string; scenario: string }) => scenario !== delivered);

    show(delivered);
    await settle();
    show(other);
    await settle();
    explorer.view('box');
    await settle();
    explorer.toggleNode('d|shipping');
    await settle();

    expect([atLoad, drawings]).toEqual([1, 4]);
  });

  it('unfolds the lane downstream on demand, the stage widened to hold it', async () => {
    boxOf(shipping);
    show(delivered);
    await settle();

    (document.querySelector('[data-xs-reveal="down"]') as HTMLElement).click();

    expect(document.getElementById('ucStage')?.classList.contains('has-xs')).toBe(true);
    expect((document.querySelector('.uc-xs') as HTMLElement).hidden).toBe(false);
    expect(document.querySelector('[data-xs-reveal="down"]')).toBeNull();
  });

  it("opens a reaction's payloads with the system named as the Box names it", async () => {
    boxOf(shipping);
    show(delivered);
    await settle();

    (document.querySelector('.uc-xs .uc-xcard[data-pl]:not(.uc-xcard-torn)') as HTMLElement).click();

    expect((opened[0] as { system: string }[])[0]?.system).toBe('Push temps réel');
  });

  it('opens, from the code of the use case, the request its act sent and the body it got back', async () => {
    const key = 'shipping/track-parcel.feature:9|A customer tracks the parcel of their order';
    const tracks = shipping.scenarios.find((scenario: { key?: string }) => scenario.key === key);
    const answer = { method: 'GET', path: '/v1/orders/o-2/parcel', served: { kind: 'json', text: '{\n  "trackingNumber": "TRK-2"\n}' } };
    const answered = structuredClone(shipping);
    answered.execution.byScenario[key] = { ...answered.execution.byScenario[key], response: { expected: ['200'], received: '200', unexpected: false, answer } };
    boxOf(answered);
    show(tracks);
    await settle();

    (document.querySelector('#ucHttp[data-pl]') as HTMLElement).click();

    expect(opened).toEqual([[{ system: 'GET /v1/orders/o-2/parcel', change: { kind: 'answer' }, samples: [expect.stringContaining('TRK-2')] }]]);
  });

  it("says the consumer's Box cannot be read when its report does not answer", async () => {
    Object.assign(window, { fetch: () => Promise.reject(new Error('unreachable')) });
    boxOf(shipping);
    show(delivered);
    await settle();

    (document.querySelector('[data-zoom-idx]') as HTMLElement).click();
    await settle();

    expect(document.querySelector('[data-zoom-idx] .xc-sub')?.textContent).toBe('détail indisponible');
  });

  it("marks in the zoom's list the scenario shown, and a failed one as failed", async () => {
    const notifications = models[3];
    const failed = {
      ...notifications,
      execution: {
        ...notifications.execution,
        byScenario: Object.fromEntries(Object.entries(notifications.execution.byScenario).map(([key, run]) => [key, { ...(run as object), status: 'failed' }])),
      },
    };
    Object.assign(window, { fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(failed) }) });
    boxOf(shipping);
    show(delivered);
    await settle();

    (document.querySelector('[data-zoom-idx]') as HTMLElement).click();
    await settle();

    const options = Array.from(document.querySelectorAll('.uc-inline-scn option'));
    expect(options.filter((option) => option.hasAttribute('selected'))).toHaveLength(1);
    expect(document.querySelector('.uc-inline .uc-status')?.classList.contains('st-fail')).toBe(true);
  });
});

const deliveredKey = runKeyOf(delivered);
const traced = {
  ...shipping,
  execution: {
    ...shipping.execution,
    byScenario: {
      ...shipping.execution.byScenario,
      [deliveredKey]: {
        ...shipping.execution.byScenario[deliveredKey],
        sequence: { steps: [{ category: 'http.in', name: 'POST', status: 'ok' }] },
        sequenceView: {
          participants: [
            { kind: 'actor', label: 'Carrier' },
            { kind: 'sut', label: 'shipping' },
          ],
          messages: [{ label: 'POST /deliveries', from: 0, to: 1, category: 'http.in', step: 0, detail: { kind: 'span' } }],
          rows: [{ kind: 'call', message: 0 }],
          technical: [],
        },
      },
    },
  },
};
const replayRuns = storefront.execution.byScenario as Record<string, { replay?: { frames: unknown[] } } | undefined>;
const replayed = storefront.scenarios.find((scenario: { feature: string; scenario: string }) => (replayRuns[runKeyOf(scenario)]?.replay?.frames.length ?? 0) > 3);
const unreplayed = storefront.scenarios.find((scenario: unknown) => scenario !== replayed && replayRuns[runKeyOf(scenario as never)]?.replay);
const { replay: _, ...unreplayedRun } = replayRuns[runKeyOf(unreplayed)]!;
const storefrontMissingOne = {
  ...storefront,
  execution: { ...storefront.execution, byScenario: { ...storefront.execution.byScenario, [runKeyOf(unreplayed)]: unreplayedRun } },
};
const position = () => document.getElementById('rpPos')?.textContent;

describe('the views of the Box, the explorer choosing which', () => {
  beforeAll(() => {
    teachFrameElement(window as never);
    (0, eval)(rrwebBundle());
  });

  it('draws the sequence of the scenario shown in the sequence view, an exchange opening its details', async () => {
    boxOf(traced);
    show(delivered);
    explorer.view('sequence');
    await settle();

    (box().querySelector('.seq-hit') as unknown as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect([box().querySelectorAll('#ucStage').length, box().querySelectorAll('.seq-view .seq-hit').length, opened.length]).toEqual([0, 1, 1]);
  });

  it('offers to add the trace where the page says how to declare it', async () => {
    const diagnosis = { stage: 'declare', configFile: 'semantic-cucumber.json', declarationLine: '"trace": true', installCommand: 'npm i', startCommand: 'npm start' };
    boxOf(shipping, { sequenceSetup: { diagnosis, declarationAddress: '/trace' } });
    show(delivered);
    explorer.view('sequence');
    await settle();

    expect(box().querySelector('#seqDeclare')).not.toBeNull();
  });

  it('replays the scenario shown in the replay view, from the frame a capture asked for it', async () => {
    boxOf(storefront);
    explorer.replayFrom({ scenario: runKeyOf(replayed), frame: 2 });
    show(replayed);
    explorer.view('replay');
    await settle();

    expect(position()).toBe(`3 / ${replayRuns[runKeyOf(replayed)]!.replay!.frames.length}`);
  });

  it('forgets the frame asked for a scenario once another is replayed, the first then replayed from its start', async () => {
    boxOf(storefront);
    explorer.view('replay');
    explorer.replayFrom({ scenario: runKeyOf(replayed), frame: 2 });
    const other = storefront.scenarios.find((scenario: unknown) => scenario !== replayed && replayRuns[runKeyOf(scenario as never)]?.replay);
    show(other);
    await settle();
    const forgotten = explorer.state().replayFrom;

    show(replayed);
    await settle();

    expect([forgotten, position()]).toEqual([null, `1 / ${replayRuns[runKeyOf(replayed)]!.replay!.frames.length}`]);
  });

  it('leads from a scenario without replay to its own Box, the view chosen kept for the others', async () => {
    boxOf(storefrontMissingOne);
    show(unreplayed);
    explorer.view('replay');
    await settle();

    (box().querySelector('.view-missing button') as HTMLElement).click();
    await settle();

    expect([explorer.state().viewMode, explorer.state().boxShownFor, box().querySelectorAll('#ucStage').length]).toEqual(['replay', runKeyOf(unreplayed), 1]);
  });
});

