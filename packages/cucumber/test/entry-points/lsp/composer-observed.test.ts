import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../src/model/check';
import type { ComposedScenario, ComposedStepRef, ComposerView, WizardState } from '../../../src/entry-points/lsp/protocol';
import { buildReportModel } from '../../../src/model/judgements/project/model';
import { CUSTOMERS, openSession, uriOf, type LspSession } from './lsp-session';

const SHIPPING = path.resolve(CUSTOMERS, '../shipping');
const FEATURE = 'test/integration/features/shipping/track-parcel.feature';
const KEY = 'track-parcel.feature:9|A customer tracks the parcel of their order';

/** A run model written by hand as `run --observe` writes it: what each step of the scenario touched. */
const observedRun = () => ({
  ...buildReportModel({ models: [], actions: [], featureFiles: 0, stepFiles: 0 } as unknown as CheckResult),
  scenarios: [{ key: KEY, scenario: 'A customer tracks the parcel of their order', feature: 'features/shipping/track-parcel.feature', line: 9 }],
  execution: {
    byScenario: {
      [KEY]: {
        status: 'passed',
        observed: {
          steps: [
            {
              line: 7,
              text: 'the parcel of the order "o-2" of "Alice" left with "TRK-2"',
              phase: 'given',
              fromBackground: true,
              touched: [
                {
                  kind: 'row',
                  database: 'default',
                  table: 'shipments',
                  change: 'created',
                  key: { id: 's-o-2' },
                  after: { id: 's-o-2', order_id: 'o-2', tracking_number: 'TRK-2' },
                  systemKey: 'db:shipments',
                  part: 'shipments',
                },
              ],
            },
            { line: 10, text: 'Alice is a customer', phase: 'given', fromBackground: false, touched: [] },
            {
              line: 11,
              text: 'Alice tracks the parcel of the order "o-2"',
              phase: 'when',
              fromBackground: false,
              touched: [
                { kind: 'call', method: 'GET', path: '/carriers/TRK-2', count: 1, matched: true },
                {
                  kind: 'row',
                  database: 'default',
                  table: 'shipments',
                  change: 'updated',
                  key: { id: 's-o-2' },
                  before: { id: 's-o-2', status: 'LEFT', tracked_at: null },
                  after: { id: 's-o-2', status: 'TRACKED', tracked_at: '2026-10-18T10:00:05.000Z' },
                  systemKey: 'db:shipments',
                  part: 'shipments',
                },
              ],
            },
          ],
        },
      },
    },
  },
});

let project: string;
let session: LspSession;

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-composer-observed-'));
  fs.cpSync(path.join(SHIPPING, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(SHIPPING, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  fs.mkdirSync(path.join(project, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(project, 'reports/demo-shop-shipping.model.json'), JSON.stringify(observedRun()));
  session = await openSession(project);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

describe('the composer of a scenario a run observed, served', () => {
  it('places on the Background box what its Given touched, names its words tied to no field, and leaves what the act did to drop on a Then', async () => {
    const feature = path.join(project, FEATURE);
    const text = fs.readFileSync(feature, 'utf8').split('\n').slice(8, 13).join('\n');
    const composed = await session.request<ComposerView>('semanticCucumber/composer', { uri: uriOf(feature), line: 8, text } satisfies ComposedScenario);

    expect(composed.observation?.placed.map(({ line, fromBackground, items }) => [line, fromBackground, items.map((item) => [item.title, item.verb, item.system])])).toEqual([
      [6, true, [['shipments · row created', 'applyIn', { key: 'db:shipments', part: 'shipments' }]]],
    ]);
    expect(composed.observation?.unplaced.map(({ family, items }) => [family, items.map((item) => item.title)])).toEqual([
      ['db', ['shipments · row updated']],
      ['api', ['GET /carriers/TRK-2']],
    ]);
    expect(composed.observation?.placed[0]?.unlinkedWords).toEqual(['Alice']);
    expect(composed.steps.find((step) => step.fromBackground)?.badge).toEqual({ blocking: 1, proposed: 2 });
  });

  it('starts the definition of a Then made of the act’s call with the questions the run left: the external API, the description, the name', async () => {
    const feature = path.join(project, FEATURE);
    const text = [...fs.readFileSync(feature, 'utf8').split('\n').slice(8, 13), '    And the carrier is asked for the parcel "TRK-2"'].join('\n');
    const composed: ComposedStepRef = { uri: uriOf(feature), line: 8, text, assignments: [{ item: '2:0', line: 5 }], step: 5 };
    const state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', composed });

    expect(state.step).toMatchObject({ kind: 'choice', id: 'observedApi', question: 'Which external API answers GET /carriers/:carrierId?' });
  });

  it('starts the definition of a Then made of the row the act changed at how it is checked: the run told the rest', async () => {
    const feature = path.join(project, FEATURE);
    const text = [...fs.readFileSync(feature, 'utf8').split('\n').slice(8, 13), '    And the shipment "s-o-2" is tracked'].join('\n');
    const composed: ComposedStepRef = { uri: uriOf(feature), line: 8, text, assignments: [{ item: '2:1', line: 5 }], step: 5 };
    const state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'definition', composed });

    expect(state.step).toMatchObject({ id: 'observedForm', question: 'How does this Then check the row updated in shipments?' });
  });
});
