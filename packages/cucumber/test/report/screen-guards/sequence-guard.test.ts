import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../src/report/pages/run-report/document/render-report';
import { openPage } from './page-reading';
import { ScreenGuard } from './screen-guard';

// The guard of the sequence. The bench traces no service: a sequence is put on one of its scenarios,
// so the diagram, each arrow, each detail and the technical calls are drawn; each stage of the setup guide too.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const model = JSON.parse(fs.readFileSync(path.join(here, 'models/demo-shop-orders.model.json'), 'utf8')) as ReportModel & {
  scenarios: { key?: string; feature: string; scenario: string }[];
  execution: { byScenario: Record<string, object> };
};
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) => scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;
const KEY = runKeyOf(model.scenarios[0]!);
const TRACED = {
  requests: [{ method: 'POST', path: '/orders', request: '{"items":3}', response: '{"id":1}' }],
  silentEffects: [{ system: 'db:audit', samples: ['{"id":1}'] }],
  sequence: {
    steps: [
      { category: 'http.in', name: 'POST', status: 'ok', attributes: { 'url.path': '/orders' } },
      { category: 'db', name: 'INSERT', status: 'ok', startUnixNano: '1700000000000000000', endUnixNano: '1700000000012345678', attributes: {} },
      { category: 'http.out', name: 'POST', target: 'carrier', status: 'error', attributes: { 'http.status': '503' } },
      { category: 'messaging.publish', name: 'publish', status: 'ok', attributes: { 'messaging.message.body': '{"type":"OrderPlaced"}' } },
      { category: 'http.out', name: 'GET', status: 'ok', attributes: {} },
    ],
  },
  sequenceView: {
    participants: [
      { name: 'customer', label: 'customer', kind: 'actor' },
      { name: 'orders', label: 'orders service with a long name', kind: 'sut' },
      { name: 'db', label: 'orders-db', kind: 'db' },
      { name: 'carrier', label: 'carrier:api', kind: 'api' },
      { name: 'bus', label: 'orders.placed', kind: 'bus' },
    ],
    messages: [
      { from: 0, to: 1, label: 'POST /orders', category: 'http.in', step: 0, answered: 201, detail: { kind: 'entry', request: 0 } },
      { from: 1, to: 2, label: 'insert order with a label far too long for its room', category: 'db', step: 1, effect: 'silent', detail: { kind: 'rows', rows: [{ id: 1, total: 30 }] } },
      { from: 1, to: 3, label: 'POST /pickups', category: 'http.out', step: 2, answered: 503, detail: { kind: 'span', declared: { system: 'carrier:api', description: 'Books a pickup' } } },
      { from: 1, to: 4, label: 'OrderPlaced', category: 'messaging.publish', step: 3, detail: { kind: 'message', direction: 'emitted', topic: 'orders.placed' } },
      { from: 1, to: 1, label: 'validate', category: 'other', step: 1, detail: { kind: 'span' } },
    ],
    rows: [
      { kind: 'call', message: 0 },
      { kind: 'oneway', message: 1 },
      { kind: 'roundtrip', message: 2 },
      { kind: 'oneway', message: 3 },
      { kind: 'self', message: 4 },
      { kind: 'return', message: 0 },
    ],
    technical: [{ step: 4, path: '/token' }],
  },
};
const SETUP = { configFile: 'semantic-cucumber.json', declarationLine: '"sequenceTrace": true', installCommand: 'npm i -D @semantic-cucumber/otel', startCommand: 'node --import x' };
const STAGES = [{ stage: 'declare' }, { stage: 'install', packageFound: true, startedByCompose: true }, { stage: 'instrument' }, { stage: 'untraced' }, { stage: 'other-sdk' }];
const NOT_TEXT = [/^kind$/, /\.(kind|key|state|message|from|to|category|silent|back|tone|warn|percent)$/];
const DETAIL_NOT_TEXT = [/(^|\.)kind$/, /\.(headers|transposed)/];
type Viewed = Element & { shownView?: unknown };

async function scenarioOpened(page: string, view: 'sequence'): Promise<{ document: Document; settle: () => Promise<void>; close: () => Promise<void> }> {
  const opened = await openPage(page);
  const { document, settle } = opened;
  document.querySelector<HTMLElement>('#exploreSwitch [data-view="scenario"]')?.click();
  await settle();
  (document.defaultView as unknown as { openScenarioByKey: (key: string) => void }).openScenarioByKey(KEY);
  await settle();
  document.querySelector<HTMLElement>(`#ucViewSwitch [data-view="${view}"]`)?.click();
  await settle();
  return opened;
}

describe('the guard of the sequence: the page shows the screens, all of them, and nothing else', () => {
  it('holds on a traced scenario: the diagram and each detail', async () => {
    const screen = new ScreenGuard({ notText: NOT_TEXT });
    const detail = new ScreenGuard({ notText: DETAIL_NOT_TEXT });
    const traced = { ...model, execution: { ...model.execution, byScenario: { ...model.execution.byScenario, [KEY]: { ...model.execution.byScenario[KEY], ...TRACED } } } };
    const { document, settle, close } = await scenarioOpened(renderFromModel(traced as unknown as ReportModel, { locale: 'en' }), 'sequence');
    const box = document.getElementById('usecaseBox') as Viewed;
    const dialog = document.getElementById('ucPayloadDlg') as Viewed;
    screen.inspect('diagram', box, box.shownView);
    for (const hit of Array.from(box.querySelectorAll<HTMLElement>('.seq-hit, .seq-tech-item'))) {
      hit.dispatchEvent(new (document.defaultView as unknown as typeof globalThis).Event('click', { bubbles: true }));
      await settle();
      if ((dialog.shownView as { kind?: string } | undefined)?.kind !== undefined) detail.inspect(`detail of ${hit.dataset.i ?? hit.dataset.ti}`, dialog, dialog.shownView);
      (dialog as unknown as HTMLDialogElement).close();
    }
    await close();
    expect({ screen: screen.verdict(), detail: detail.verdict() }).toEqual({ screen: { misses: [], strays: [], unshown: [] }, detail: { misses: [], strays: [], unshown: [] } });
  }, 120_000);

  it('holds on every stage of the setup guide, and without a sequence', async () => {
    const screen = new ScreenGuard({ notText: NOT_TEXT });
    for (const stage of [...STAGES.map((each) => ({ ...SETUP, ...each })), undefined]) {
      const { document, close } = await scenarioOpened(renderFromModel(model, { locale: 'en', ...(stage ? { sequenceDiagnosis: stage } : {}) } as never), 'sequence');
      const box = document.getElementById('usecaseBox') as Viewed;
      screen.inspect(`stage ${stage?.stage ?? 'none'}`, box, box.shownView);
      await close();
    }
    expect(screen.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 120_000);
});
