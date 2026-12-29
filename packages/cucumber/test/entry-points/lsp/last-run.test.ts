import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Diagnostic, InlayHint } from 'vscode-languageserver-protocol';
import type { CheckResult } from '../../../src/model/check';
import { buildReportModel } from '../../../src/model/judgements/project/model';
import type { BoxView, ScenarioSearchView, SequenceView } from '../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from './lsp-session';

const SHIPPING = path.resolve(CUSTOMERS, '../shipping');
const LAST_RUN = 'Semantic Cucumber · last run';

let project: string;
let session: LspSession;
let prepareShipment: string;
let trackParcel: string;

const scenario = (feature: string, line: number, name: string, fields: object = {}) => ({
  key: `${feature}.feature:${line}|${name}`,
  scenario: name,
  feature: `features/shipping/${feature}.feature`,
  line,
  ...fields,
});

const PARCEL_ROW = JSON.stringify({ id: 's-o-2', order_id: 'o-2', status: 'HANDED_OVER', tracking_number: 'TRK-2' });
const PARCEL_VIEW = { id: 's-o-2', orderId: 'o-2', status: 'HANDED_OVER', trackingNumber: 'TRK-2' };
const LABEL_COMMAND = { system: 'carrier:labels', family: 'partner', ops: ['Create a label'], kinds: { 'Create a label': 'command' }, failing: false };
const LABEL_OUTPUT = { system: 'carrier:labels', family: 'partner', label: 'Create a label', op: 'createLabel' };
const LABEL_EXCHANGE = JSON.stringify({ method: 'POST', url: '/labels', responseStatus: 201, responseBody: { trackingNumber: 'TRK-1' } });
const ANSWER_TITLE = 'Response returned to the service. The library cannot assert that the service reads it.';
const SPAN = { category: 'other', name: 'span', startUnixNano: '0', endUnixNano: '1000000', status: 'OK' };
const NEWEST_RUN_AT = new Date(2026, 9, 16, 14, 3);

/** A model as the library writes it, with nothing analysed: each run below says only what it is about. */
const emptyModel = () => buildReportModel({ models: [], actions: [], featureFiles: 0, stepFiles: 0 } as unknown as CheckResult);

/** The newest run: what the server reads first. */
function newestRun(trackParcelReading: 'possibleLeak' | 'forbiddenCovered') {
  const run = {
    ...emptyModel(),
    scenarios: [
      scenario('prepare-shipment', 9, 'A confirmed order gets a shipment to prepare', {
        inputs: [{ system: 'carrier:labels', family: 'partner', ops: ['Create a label'], failing: true, downOps: ['Create a label'] }],
        failures: [{ system: 'carrier:labels', family: 'partner', outage: 'missed' }, { system: 'mail:outbox', family: 'mail', outage: 'met' }],
      }),
      scenario('prepare-shipment', 15, 'A confirmation delivered twice ships the order once', { inputs: [LABEL_COMMAND], effects: [LABEL_OUTPUT] }),
      scenario('prepare-shipment', 21, 'A customer without address gets a shipment missing one', {
        inputs: [LABEL_COMMAND],
        effects: [LABEL_OUTPUT],
        failures: [{ system: 'carrier:labels', family: 'partner', outage: 'met' }],
      }),
      scenario('track-parcel', 9, 'A customer tracks the parcel of their order', {
        actors: ['customer'],
        startedBy: { actors: ['customer'] },
        inputs: [{ system: 'db:shipments', family: 'database', ops: ['shipmentsDb'], failing: false }],
        effects: [],
        stateChanges: [],
        gherkin: [
          { text: 'the parcel of the order "o-2" of "Alice" left with "TRK-2"', keyword: 'Given', role: 'context', semantic: true },
          { text: 'Alice is a customer', keyword: 'Given', role: 'context', semantic: true },
          { text: 'Alice tracks the parcel of the order "o-2"', keyword: 'When', role: 'action', semantic: true },
          { text: 'Alice receives 200', keyword: 'Then', role: 'outcome', semantic: true },
          { text: 'Alice is shown the tracking number "TRK-2"', keyword: 'And', role: 'outcome', semantic: true },
        ],
        actions: ['Track the parcel of an order'],
        cases: ['nominal'],
        outcomes: ['200'],
        scope: { relation: 'inScope', reading: 'nominal' },
      }),
      scenario('track-parcel', 15, 'A customer cannot track the parcel of someone else', {
        cases: trackParcelReading === 'possibleLeak' ? [] : ['forbidden'],
        outcomes: [trackParcelReading === 'possibleLeak' ? '200' : '404'],
        scope: { relation: 'outOfScope', reading: trackParcelReading },
      }),
    ],
    actions: [
      {
        name: 'Track the parcel of an order',
        constant: 'trackParcel',
        cases: [
          { kind: 'nominal', expected: true, covered: true, applies: true, scenarios: 1 },
          { kind: 'forbidden', expected: true, covered: false, applies: true, scenarios: 0 },
          { kind: 'notFound', expected: true, covered: false, applies: false, scenarios: 0 },
        ],
      },
    ],
    execution: {
      byScenario: {
        'prepare-shipment.feature:9|A confirmed order gets a shipment to prepare': {
          status: 'passed',
          uncalledStubs: ['customers:delivery addresses:readDeliveryAddress'],
          outages: [{ system: 'carrier:labels', met: [], missed: ['carrier:labels:createLabel'] }],
          observedEffects: [{ system: 'db:shipments.shipments.created', systemKey: 'db:shipments.shipments', change: { kind: 'entries', count: 1 } }],
        },
        'prepare-shipment.feature:15|A confirmation delivered twice ships the order once': {
          status: 'passed',
          silentEffects: [{ system: 'bus:shipping', systemKey: 'bus:shipping', change: { kind: 'entries', count: 1 } }],
          consumedQueries: [{ system: 'carrier:labels:createLabel', systemKey: 'carrier:labels', change: { kind: 'entries', count: 1 }, samples: ['{"trackingNumber":"TRK-1"}'], kind: 'command' }],
          observedEffects: [{ system: 'carrier:labels:createLabel', systemKey: 'carrier:labels', change: { kind: 'entries', count: 1 }, samples: [LABEL_EXCHANGE] }],
        },
        'prepare-shipment.feature:21|A customer without address gets a shipment missing one': {
          status: 'passed',
          uncalledStubs: ['carrier:labels:createLabel'],
          sequence: { steps: [SPAN] },
          sequenceView: {
            participants: [
              { name: '', label: '', kind: 'actor' },
              { name: 'shipping', label: 'shipping', kind: 'sut' },
            ],
            messages: [{ from: 0, to: 1, label: 'POST /shipments', category: 'http.in', step: 0, detail: { kind: 'span' } }],
            rows: [{ kind: 'call', message: 0 }],
            technical: [],
          },
        },
        'track-parcel.feature:9|A customer tracks the parcel of their order': {
          status: 'passed',
          durationMs: 15.76,
          seededStates: [{ system: 'db:shipments.shipments / db:shipments.shipments.created', systemKey: 'db:shipments.shipments', change: { kind: 'entries', count: 1 }, samples: [PARCEL_ROW] }],
          requests: [{ method: 'GET', path: '/orders/o-2/shipment', response: JSON.stringify({ status: 200, headers: { 'content-type': 'application/json' }, body: PARCEL_VIEW }) }],
          steps: ['passed', 'passed', 'passed', 'passed', 'passed'].map((status, index) => ({ text: `step ${index}`, status })),
          sequence: { steps: [SPAN, SPAN] },
          sequenceView: {
            participants: [
              { name: 'customer', label: 'Customer', kind: 'actor' },
              { name: 'shipping', label: 'shipping', kind: 'sut' },
              { name: 'db:shipments', label: 'db:shipments', kind: 'db' },
            ],
            messages: [
              { from: 0, to: 1, label: 'GET /orders/:orderId/shipment', category: 'http.in', step: 0, detail: { kind: 'entry', request: 0 } },
              { from: 1, to: 2, label: 'INSERT shipments', category: 'db', step: 1, detail: { kind: 'rows', rows: [{ id: 's-o-2', status: 'HANDED_OVER' }] } },
            ],
            rows: [
              { kind: 'call', message: 0 },
              { kind: 'oneway', message: 1 },
              { kind: 'return', message: 0 },
            ],
            technical: [],
          },
        },
        'track-parcel.feature:15|A customer cannot track the parcel of someone else': { status: 'passed' },
      },
    },
  };
  return { ...run, scenariosWithOneAct: run.scenarios };
}

/** An older run of one stack, which the newest must not be hidden by. */
const olderRun = {
  ...emptyModel(),
  scenarios: [scenario('track-parcel', 9, 'A customer tracks the parcel of their order', { cases: ['badRequest'], outcomes: ['400'] })],
  scenariosWithOneAct: [scenario('track-parcel', 9, 'A customer tracks the parcel of their order', { cases: ['badRequest'], outcomes: ['400'] })],
  execution: { byScenario: { 'track-parcel.feature:9|A customer tracks the parcel of their order': { status: 'passed' } } },
};

const newestModel = () => path.join(project, 'reports/demo-shop-shipping.model.json');

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-last-run-'));
  fs.cpSync(path.join(SHIPPING, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(SHIPPING, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  fs.mkdirSync(path.join(project, 'reports/stacks/postgres'), { recursive: true });
  const older = path.join(project, 'reports/stacks/postgres/demo-shop-shipping.model.json');
  fs.writeFileSync(older, JSON.stringify(olderRun));
  fs.utimesSync(older, new Date('2026-10-01'), new Date('2026-10-01'));
  fs.writeFileSync(newestModel(), JSON.stringify(newestRun('possibleLeak')));
  fs.utimesSync(newestModel(), NEWEST_RUN_AT, NEWEST_RUN_AT);

  prepareShipment = path.join(project, 'test/integration/features/shipping/prepare-shipment.feature');
  trackParcel = path.join(project, 'test/integration/features/shipping/track-parcel.feature');
  session = await openSession(project);
  session.open(uriOf(prepareShipment), fs.readFileSync(prepareShipment, 'utf8'));
  session.open(uriOf(trackParcel), fs.readFileSync(trackParcel, 'utf8'));
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

const fromLastRun = (diagnostics: readonly Diagnostic[]) => diagnostics.filter((diagnostic) => diagnostic.source === LAST_RUN);

describe('what the last run found, as diagnostics', () => {
  it('a stub never called, on the Given that posed it', async () => {
    const diagnostics = fromLastRun(await session.diagnostics(uriOf(prepareShipment), (all) => fromLastRun(all).length > 0));

    expect(diagnostics).toContainEqual(
      expect.objectContaining({ severity: 2, message: 'Stubbed, never called in the last run: customers:delivery addresses:readDeliveryAddress', range: expect.objectContaining({ start: { line: 9, character: 10 } }) }),
    );
  });

  it('a failure posed and never met, apart from the stubs never called (d27)', async () => {
    const diagnostics = fromLastRun(await session.diagnostics(uriOf(prepareShipment), (all) => fromLastRun(all).length > 0));

    expect(diagnostics).toContainEqual(expect.objectContaining({ severity: 2, message: expect.stringContaining('Failure set up, never met in the last run: carrier:labels:createLabel') }));
    expect(diagnostics.some((diagnostic) => diagnostic.message === 'Stubbed, never called in the last run: carrier:labels:createLabel')).toBe(false);
  });

  it('a stub no step of the scenario names, on the scenario', async () => {
    const diagnostics = fromLastRun(await session.diagnostics(uriOf(prepareShipment), (all) => fromLastRun(all).length > 0));

    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        severity: 2,
        message: 'Stubbed, never called in the last run: carrier:labels:createLabel — posed through a helper of the project: no step names it',
        range: expect.objectContaining({ start: expect.objectContaining({ line: 20 }) }),
      }),
    );
  });

  it('an effect the run saw and no step checks, on the scenario', async () => {
    const diagnostics = fromLastRun(await session.diagnostics(uriOf(prepareShipment), (all) => fromLastRun(all).length > 0));

    expect(diagnostics).toContainEqual(
      expect.objectContaining({ severity: 3, message: 'The last run saw bus:shipping change, and the effect phrases (for example .createdIn or .updatedIn) do not check all of that change.', range: expect.objectContaining({ start: expect.objectContaining({ line: 14 }) }) }),
    );
  });

  it('a possible leak, on the act that reached out of its scope', async () => {
    const diagnostics = fromLastRun(await session.diagnostics(uriOf(trackParcel), (all) => fromLastRun(all).length > 0));

    expect(diagnostics).toEqual([
      expect.objectContaining({
        severity: 1,
        message: "Possible leak: the last run succeeded on a resource out of the actor's scope, and something changed, or the response to the read was not empty.",
        range: expect.objectContaining({ start: { line: 16, character: 9 } }),
      }),
    ]);
  });
});

describe('the case a scenario tests, at the end of its line', () => {
  const hintsOf = (file: string) =>
    session.request<InlayHint[]>('textDocument/inlayHint', { textDocument: { uri: uriOf(file) }, range: { start: { line: 0, character: 0 }, end: { line: 40, character: 0 } } });

  it('the nominal case within the scope, read from the newest run that played it', async () => {
    const hints = await hintsOf(trackParcel);
    const heading = fs.readFileSync(trackParcel, 'utf8').split('\n')[8] ?? '';

    expect(hints).toContainEqual(expect.objectContaining({ position: { line: 8, character: heading.length }, label: '✓ nominal · in scope', paddingLeft: true }));
  });

  it('a possible leak, said before any case', async () => {
    const hints = await hintsOf(trackParcel);

    expect(hints).toContainEqual(expect.objectContaining({ position: expect.objectContaining({ line: 14 }), label: '⚠ possible leak · out of scope' }));
  });

  it('nothing for a scenario where no actor plays an action', async () => {
    expect(await hintsOf(prepareShipment)).toEqual([]);
  });
});

describe('searching the scenarios after a run', () => {
  const search = () => session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: 'tracks parcel', ranking: 'all', filters: {} });
  const TRACK = 'test/integration/features/shipping/track-parcel.feature';

  it('marks each result with the case the last run says it tests, and the systems it touches', async () => {
    const view = await search();
    const result = (name: string) => view.results.find((candidate) => candidate.scenario.text === name);

    expect(result('A customer tracks the parcel of their order')).toMatchObject({
      badge: { text: '✓ nominal · in scope', intention: 'passed' },
      systems: [{ name: 'shipmentsDb', kind: 'SqlDatabase', kindLabel: 'SQL database' }],
    });
    expect(result('A customer cannot track the parcel of someone else')?.badge).toEqual({ text: '⚠ possible leak · out of scope', intention: 'failed' });
  });

  it('says the scenarios no run played: 8 of the 13 of shipping, the model playing 5', async () => {
    const view = await session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: '', ranking: 'all', filters: {} });
    const status = view.facets.find((facet) => facet.group === 'status');

    expect(status?.values).toContainEqual({ value: 'notPlayed', label: 'never played', count: 8, picked: false });
    expect(status?.values).toContainEqual({ value: 'passed', label: 'passed', count: 5, picked: false });
  });

  // The run measured one event published and one label asked of the carrier, both in the scenario of the confirmation delivered
  // twice, and a shipment written in the one of the confirmed order.
  it('offers the effects the act had in the last run, each with the scenarios whose When had it', async () => {
    const view = await session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: '', ranking: 'all', filters: {} });
    const effects = view.facets.find((facet) => facet.group === 'effect');

    expect(effects).toMatchObject({ label: 'Effect of the When', enabled: true });
    expect(effects?.values).toEqual([
      { value: 'ExternalApi', label: 'Calls an external API', count: 1, picked: false },
      { value: 'MessageBus', label: 'Publishes a message', count: 1, picked: false },
      { value: 'SqlDatabase', label: 'Writes in a database', count: 1, picked: false },
    ]);
  });

  it('keeps the scenarios whose When had the effect picked', async () => {
    const view = await session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: '', ranking: 'all', filters: { effect: ['MessageBus'] } });

    expect(view.results.map((result) => result.scenario.text)).toEqual(['A confirmation delivered twice ships the order once']);
  });

  // The event shipping publishes is checked by no Then: only the When that published it stands out, the Givens and the Then
  // on the shipments dimmed.
  it('opens a scenario found on an effect with its When highlighted, and the Thens that check a system of that kind', async () => {
    const view = await session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: '', ranking: 'all', filters: { effect: ['MessageBus'] } });

    expect(view.results[0]?.scenario.link?.arguments[0]).toMatchObject({ highlightedLines: [17], dimmedLines: [15, 16, 18] });
  });

  // The shipment the When wrote is checked by the Thens at 11 and 12; the Given at 9 poses an answer of customers.
  it('highlights with the When the Thens that check a system of the kind of the effect picked, the Givens dimmed', async () => {
    const view = await session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: '', ranking: 'all', filters: { effect: ['SqlDatabase'] } });

    expect(view.results.map((result) => result.scenario.text)).toEqual(['A confirmed order gets a shipment to prepare']);
    expect(view.results[0]?.scenario.link?.arguments[0]).toMatchObject({ highlightedLines: [10, 11, 12], dimmedLines: [9] });
  });

  it('runs the scenarios it found, from the Testing view', async () => {
    const view = await search();

    expect(view.run).toEqual({ title: 'Run these', command: 'semanticCucumber.runScenarios', arguments: [{ targets: [`${TRACK}:9`, `${TRACK}:15`] }] });
  });
});

describe('a feature edited since the run', () => {
  const hintsOf = (file: string) =>
    session.request<InlayHint[]>('textDocument/inlayHint', { textDocument: { uri: uriOf(file) }, range: { start: { line: 0, character: 0 }, end: { line: 40, character: 0 } } });
  const edited = async <Read>(edit: (text: string) => string, read: () => Promise<Read>): Promise<Read> => {
    const written = fs.readFileSync(trackParcel, 'utf8');
    session.change(uriOf(trackParcel), 2, edit(written));
    try {
      return await read();
    } finally {
      session.change(uriOf(trackParcel), 3, written);
    }
  };

  it('keeps for each scenario its run when a line added above moved it', async () => {
    const hints = await edited((text) => `\n${text}`, () => hintsOf(trackParcel));

    expect(hints).toContainEqual(expect.objectContaining({ position: expect.objectContaining({ line: 9 }), label: '✓ nominal · in scope' }));
    expect(hints).toContainEqual(expect.objectContaining({ position: expect.objectContaining({ line: 15 }), label: '⚠ possible leak · out of scope' }));
  });

  it('opens the Box of a scenario a line added above moved, at its new line', async () => {
    const target = 'test/integration/features/shipping/track-parcel.feature:10';
    const opened = await edited((text) => `\n${text}`, () => session.request<BoxView>('semanticCucumber/box', { target }));

    expect(opened).toMatchObject({ title: 'A customer tracks the parcel of their order' });
  });

  it('gives no run to a scenario renamed since, the other keeping its own', async () => {
    const hints = await edited((text) => text.replace('Scenario: A customer tracks the parcel of their order', 'Scenario: A customer follows their parcel'), () => hintsOf(trackParcel));

    expect(hints.map((hint) => hint.label)).toEqual(['⚠ possible leak · out of scope']);
  });
});

describe('the Box of a scenario', () => {
  it('opens from each scenario the last run played, and only those', async () => {
    const lenses = await session.request<{ range: { start: { line: number } }; command?: { title: string; command: string; arguments?: unknown[] } }[]>('textDocument/codeLens', {
      textDocument: { uri: uriOf(prepareShipment) },
    });
    const boxes = lenses.filter((lens) => lens.command?.title === 'Box');

    expect(boxes.map((lens) => lens.range.start.line)).toEqual([8, 14, 20]);
    expect(boxes[0]?.command).toEqual({ title: 'Box', command: 'semanticCucumber.openView', arguments: [{ kind: 'box', target: 'test/integration/features/shipping/prepare-shipment.feature:9' }] });
  });

  describe('opens only from the scenarios a run played, not from those its model merely knows', () => {
    const UNPLAYED = 'prepare-shipment.feature:21|A customer without address gets a shipment missing one';
    const OLDER_RUN_AT = new Date('2026-10-01');
    const olderModel = () => path.join(project, 'reports/stacks/postgres/demo-shop-shipping.model.json');
    const played = () => newestRun('possibleLeak');
    const knownOnly = () => {
      const { [UNPLAYED]: _unplayed, ...stillPlayed } = played().execution.byScenario;
      return { ...played(), execution: { ...played().execution, byScenario: stillPlayed } };
    };
    const boxLines = async () =>
      (await session.request<{ range: { start: { line: number } }; command?: { title: string } }[]>('textDocument/codeLens', { textDocument: { uri: uriOf(prepareShipment) } }))
        .filter((lens) => lens.command?.title === 'Box')
        .map((lens) => lens.range.start.line);
    const written = (file: string, model: object, at: Date) => {
      fs.writeFileSync(file, JSON.stringify(model));
      fs.utimesSync(file, at, at);
      session.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: uriOf(file), type: 2 }] });
    };
    const lensesAre = (lines: readonly number[]) => vi.waitFor(async () => expect(await boxLines()).toEqual(lines));
    const later = (date: Date) => new Date(date.getTime() + 60_000);
    const restored = async () => {
      written(olderModel(), olderRun, OLDER_RUN_AT);
      written(newestModel(), played(), NEWEST_RUN_AT);
      await lensesAre([8, 14, 20]);
    };

    it('none over a scenario the newest model knows and no run played, as a run of one scenario leaves the others', async () => {
      try {
        written(newestModel(), knownOnly(), later(NEWEST_RUN_AT));
        await lensesAre([8, 14]);
      } finally {
        await restored();
      }
    });

    it('one over a scenario an older run played, though the newest model only knows it', async () => {
      const olderPlaying = { ...olderRun, scenarios: [...olderRun.scenarios, played().scenarios[2]], scenariosWithOneAct: [...olderRun.scenarios, played().scenarios[2]], execution: { byScenario: { ...olderRun.execution.byScenario, [UNPLAYED]: { status: 'passed' } } } };
      try {
        written(olderModel(), olderPlaying, later(OLDER_RUN_AT));
        written(newestModel(), knownOnly(), later(NEWEST_RUN_AT));
        await lensesAre([8, 14, 20]);
        written(olderModel(), olderRun, OLDER_RUN_AT);
        await lensesAre([8, 14]);
      } finally {
        await restored();
      }
    });
  });
});

describe('the cases of a use case', () => {
  it('are counted above its declaration, each case to pick, a covered one leading to its scenarios', async () => {
    const useCases = path.join(project, 'test/integration/semantics/domains/shipping/use-cases.ts');
    const line = fs.readFileSync(useCases, 'utf8').split('\n').findIndex((written) => written.includes('export const trackParcel'));
    const lenses = await session.request<{ range: { start: { line: number } }; command?: { title: string; command: string; arguments?: unknown[] } }[]>('textDocument/codeLens', {
      textDocument: { uri: uriOf(useCases) },
    });
    const cases = lenses.find((lens) => lens.range.start.line === line && lens.command?.title.startsWith('cases'));

    expect(cases?.command).toEqual({
      title: 'cases 1/2: ✓ nominal  ✗ forbidden · run of 2026-10-16 14:03',
      command: 'semanticCucumber.pick',
      arguments: [
        {
          title: 'Cases of “Track the parcel of an order”',
          placeholder: 'A covered case opens its scenarios',
          items: [
            {
              label: '✓ nominal',
              description: '1 scenario',
              intention: 'covered',
              then: {
                title: 'nominal',
                command: 'semanticCucumber.showLocations',
                arguments: [{ locations: [{ uri: uriOf(trackParcel), range: { start: { line: 8, character: 0 }, end: { line: 8, character: 0 } } }], empty: 'No scenario covers it.' }],
              },
            },
            { label: '✗ forbidden', description: 'not tested', intention: 'uncovered' },
          ],
        },
      ],
    });
  });
});

describe('the Box of a scenario', () => {
  const lineIn = (relative: string, text: string) => fs.readFileSync(path.join(project, relative), 'utf8').split('\n').findIndex((written) => written.includes(text));
  const reveal = (relative: string, line: number) => ({
    title: '',
    command: 'semanticCucumber.reveal',
    arguments: [{ location: { uri: uriOf(path.join(project, relative)), range: { start: { line, character: 0 }, end: { line, character: 0 } } } }],
  });
  const box = (target: string) => session.request<BoxView>('semanticCucumber/box', { target });

  it('draws what the last run measured: triggers, inputs, the use case, outputs, exchanges and steps', async () => {
    const feature = 'test/integration/features/shipping/track-parcel.feature';
    const step = (keyword: string, text: string) => ({ keyword, text: { text, link: reveal(feature, lineIn(feature, text)) }, status: { text: 'passed', intention: 'passed' }, plain: false });
    const customerActor = 'test/integration/semantics/actors/customer.actor.ts';
    const shipments = 'test/integration/semantics/domains/shipping/views/shipments.db.ts';
    const useCases = 'test/integration/semantics/domains/shipping/use-cases.ts';

    expect(await box(`${feature}:9`)).toEqual({
      title: 'A customer tracks the parcel of their order',
      run: { status: { text: 'passed', intention: 'passed' }, duration: '16 ms', date: 'Last run 2026-10-16 14:03' },
      triggers: [{ name: { text: 'Customer', link: reveal(customerActor, lineIn(customerActor, 'export class Customer')) }, kind: 'human actor', intention: 'actorHuman', payloads: [] }],
      inputs: [
        {
          name: { text: 'db:shipments', link: reveal(shipments, lineIn(shipments, 'export const shipmentsDb')) },
          kind: 'SQL database',
          systemKind: 'SqlDatabase',
          label: 'shipmentsDb',
          intention: 'system',
          payloads: [JSON.stringify(JSON.parse(PARCEL_ROW), null, 2)],
        },
      ],
      useCase: { title: { text: 'Track the parcel of an order', link: reveal(useCases, lineIn(useCases, 'export const trackParcel')) }, subtitle: 'A customer tracks the parcel of their order', alsoPerforms: [] },
      outputs: [],
      outcomes: ['200'],
      labels: {
        box: 'Box',
        sequence: 'Sequence',
        close: 'Esc to close',
        inputs: 'Inputs',
        outputs: 'Outputs',
        noInput: 'no input',
        noOutput: 'no side effect',
        noTrigger: 'unknown actor',
        useCase: 'USE CASE',
        showSteps: 'Gherkin',
        payload: 'payload',
        request: 'request',
        response: 'response',
      },
      sections: {
        requests: { heading: 'Requests', requests: [{ title: 'GET /orders/o-2/shipment', status: { text: '200', intention: 'passed' }, response: JSON.stringify(PARCEL_VIEW, null, 2) }] },
        steps: {
          heading: 'Steps',
          steps: [
            step('Given', 'the parcel of the order "o-2" of "Alice" left with "TRK-2"'),
            step('Given', 'Alice is a customer'),
            step('When', 'Alice tracks the parcel of the order "o-2"'),
            step('Then', 'Alice receives 200'),
            step('And', 'Alice is shown the tracking number "TRK-2"'),
          ],
        },
      },
    });
  });

  it('says the stubs never called, apart', async () => {
    const view = await box('test/integration/features/shipping/prepare-shipment.feature:9');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.sections.uncalledStubs).toEqual({ heading: 'Stubs never called', stubs: ['customers:delivery addresses:readDeliveryAddress'] });
  });

  it('says on its tile an input put down that the act never met (d27)', async () => {
    const view = await box('test/integration/features/shipping/prepare-shipment.feature:9');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.inputs.find((part) => part.name.text === 'carrier:labels')).toMatchObject({ label: '⚡ down · never met', intention: 'failed' });
  });

  it('draws among the outputs a system put down that is neither an input nor an output of the scenario (d27)', async () => {
    const view = await box('test/integration/features/shipping/prepare-shipment.feature:9');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.outputs.find((part) => part.name.text === 'mail:outbox')).toMatchObject({ label: '⚡ down', intention: 'failed' });
  });

  // A command the act sent read as a query among the inputs.
  it('never draws a command the act sent among its inputs', async () => {
    const view = await box('test/integration/features/shipping/prepare-shipment.feature:15');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.inputs.map((input) => input.name.text)).toEqual([]);
  });

  it('brings the answer of a stubbed command back from its output, with the status the run saw and the exchange', async () => {
    const view = await box('test/integration/features/shipping/prepare-shipment.feature:15');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.outputs.find((part) => part.name.text === 'carrier:labels')).toMatchObject({
      answer: { label: '201', down: false, title: ANSWER_TITLE },
      payloads: [JSON.stringify(JSON.parse(LABEL_EXCHANGE), null, 2)],
    });
  });

  it('carries on its output the failure of a stubbed command put down, its answer coming back down', async () => {
    const view = await box('test/integration/features/shipping/prepare-shipment.feature:21');
    if ('unavailable' in view) throw new Error(view.unavailable);

    expect(view.inputs.map((input) => input.name.text)).toEqual([]);
    expect(view.outputs.find((part) => part.name.text === 'carrier:labels')).toMatchObject({ label: '⚡ down', intention: 'failed', answer: { label: 'down', down: true, title: ANSWER_TITLE } });
  });

  it('says a scenario of a feature removed since not played', async () => {
    expect(await box('test/integration/features/shipping/removed.feature:3')).toEqual({ unavailable: 'No run has played this scenario yet: run it, then open its Box again.' });
  });

  it('says a scenario no run played yet', async () => {
    expect(await box('test/integration/features/shipping/prepare-shipment.feature:26')).toEqual({ unavailable: 'No run has played this scenario yet: run it, then open its Box again.' });
  });
});

describe('the sequence of a scenario', () => {
  const sequence = (target: string) => session.request<SequenceView>('semanticCucumber/sequence', { target });

  it('draws the exchanges the instrumented run recorded, in their order, each with its detail', async () => {
    const request = { heading: 'Request received by shipping', text: '—' };
    const response = { heading: 'Response of shipping', text: JSON.stringify(PARCEL_VIEW, null, 2) };
    const entry = { title: 'GET /orders/:orderId/shipment — GET /orders/o-2/shipment', blocks: [request, response] };

    expect(await sequence('test/integration/features/shipping/track-parcel.feature:9')).toEqual({
      title: 'A customer tracks the parcel of their order',
      participants: [
        { label: 'Customer', intention: 'actorHuman', shape: 'actor' },
        { label: 'shipping', intention: 'useCase', shape: 'sut' },
        { label: 'db:shipments', intention: 'system', shape: 'db' },
      ],
      arrows: [
        { kind: 'call', category: 'http.in', from: 0, to: 1, label: 'GET /orders/:orderId/shipment', detail: entry },
        {
          kind: 'oneway',
          category: 'db',
          from: 1,
          to: 2,
          label: 'INSERT shipments',
          detail: { title: 'INSERT shipments', blocks: [{ heading: '1 row written — the real values of this INSERT', table: { columns: ['id', 'status'], rows: [['s-o-2', 'HANDED_OVER']] } }] },
        },
        { kind: 'return', category: 'http.in', from: 1, to: 0, label: 'GET /orders/:orderId/shipment', detail: entry },
      ],
      foot: "2 exchanges of the use case, in the application's real order (time flows down). Click an arrow for its details.",
    });
  });

  it('names the caller of a scenario without actor in the editor\'s language', async () => {
    const shown = await sequence('test/integration/features/shipping/prepare-shipment.feature:21');

    expect('participants' in shown ? shown.participants.map((participant) => participant.label) : []).toEqual(['Caller', 'shipping']);
  });

  it('says a scenario whose run was not instrumented', async () => {
    expect(await sequence('test/integration/features/shipping/prepare-shipment.feature:9')).toEqual({
      unavailable: 'No sequence for this scenario: it appears after a run of the application under OpenTelemetry (setting sequenceTrace).',
    });
  });
});

describe('a new run', () => {
  it('is watched for, through the client', async () => {
    await vi.waitFor(() => expect(session.registrations.get('workspace/didChangeWatchedFiles')).toEqual({ watchers: [{ globPattern: '**/*.model.json' }] }));
  });

  it('replaces what the last one found', async () => {
    await session.diagnostics(uriOf(trackParcel), (all) => fromLastRun(all).length > 0);
    fs.writeFileSync(newestModel(), JSON.stringify(newestRun('forbiddenCovered')));
    session.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: uriOf(newestModel()), type: 2 }] });

    expect(fromLastRun(await session.diagnostics(uriOf(trackParcel), (all) => fromLastRun(all).length === 0))).toEqual([]);
  });
});
