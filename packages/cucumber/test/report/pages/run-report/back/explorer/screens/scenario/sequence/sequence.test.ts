// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { h, render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { NO_NAVIGATION, type PageCommands } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';
import { Sequence, type SequenceRun, type SequenceSetupState } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/sequence/Sequence';

// The sequence of a scenario (the explorer's block): drawn from the run it is given, its details sent to the
// payload's dialog.
const translate = createTranslator(CATALOGS.en, 'en') as Translate;
// Between the second lifeline and the fourth, 420 pixels: room for 67 characters.
const CARRIER_LABEL = `POST /${'shipments/'.repeat(10)}`;

const run = {
  status: 'passed',
  requests: [{ method: 'POST', path: '/orders', request: '{"items":3}', response: '{"id":1}' }],
  sequence: {
    steps: [
      { category: 'http.in', name: 'POST', status: 'ok' },
      { category: 'db', name: 'INSERT', status: 'ok' },
      { category: 'http.out', name: 'POST', target: 'carrier', status: 'error' },
      { category: 'other', name: 'cache.get', status: 'ok' },
    ],
  },
  sequenceView: {
    participants: [
      { kind: 'actor', label: 'Customer' },
      { kind: 'sut', label: 'orders' },
      { kind: 'db', label: 'db:orders' },
      { kind: 'api', label: 'carrier' },
    ],
    messages: [
      { label: 'POST /orders', from: 0, to: 1, category: 'http.in', step: 0, answered: 201, detail: { kind: 'entry', request: 0 } },
      { label: 'INSERT orders', from: 1, to: 2, category: 'db', step: 1, detail: { kind: 'span' } },
      { label: CARRIER_LABEL, from: 1, to: 3, category: 'http.out', step: 2, answered: 503, detail: { kind: 'span' } },
    ],
    rows: [
      { kind: 'roundtrip', message: 0 },
      { kind: 'call', message: 1 },
      { kind: 'call', message: 2 },
      { kind: 'return', message: 2 },
    ],
    technical: [{ step: 3, path: 'cache' }],
  },
} as unknown as SequenceRun;

const diagnosis = {
  stage: 'declare',
  configFile: 'semantic-cucumber.json',
  declarationLine: '"trace": true',
  installCommand: 'npm i',
  startCommand: 'npm start',
};
let details: { kind: string; sub?: string | null; title?: unknown }[] = [];

afterEach(() => {
  render(null, document.getElementById('usecaseBox')!);
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve));
};

function sequenceOf(given: SequenceRun | undefined, setup: SequenceSetupState = { diagnosis: null, declarationAddress: null }): HTMLElement {
  details = [];
  document.body.innerHTML = '<div id="usecaseBox" data-screen="sequence" data-screen-model></div>';
  const commands: PageCommands = { showSequenceDetail: (detail) => details.push(detail as never) };
  const screen = ({ view }: { view: Parameters<typeof Sequence>[0] }) => h(Sequence, view);
  takeOverScreens({ sequence: screen as Screen<never> }, document, pageContextOf('en', translate, {}, undefined, { navigation: NO_NAVIGATION, commands }), {
    run: given,
    project: 'orders',
    setup,
  });
  return document.getElementById('usecaseBox')!;
}

describe('the sequence of a scenario', () => {
  it('draws a lifeline for each participant, a column apart, the tested application marked', () => {
    const box = sequenceOf(run);

    expect(Array.from(box.querySelectorAll('.seq-life')).map((line) => line.getAttribute('x1'))).toEqual(['115', '325', '535', '745']);
    expect(Array.from(box.querySelectorAll('.seq-head')).map((head) => head.classList.contains('seq-head-sut'))).toEqual([false, true, false, false]);
  });

  it('draws a round trip as a call and its dashed answer, a call alone as one arrow', () => {
    const box = sequenceOf(run);
    const rows = Array.from(box.querySelectorAll('.seq-hit'));

    expect(rows.slice(0, 2).map((row) => [row.querySelectorAll('.seq-msg').length, row.querySelectorAll('.seq-ret').length])).toEqual([
      [1, 1],
      [1, 0],
    ]);
  });

  it('cuts a label to the room between its lifelines, its title keeping it whole, and colours an answer by the meaning of its code', () => {
    const box = sequenceOf(run);
    const call = box.querySelectorAll('.seq-hit')[2]!.querySelector('.seq-lbl')!;
    const answer = box.querySelectorAll('.seq-hit')[3]!.querySelector('.seq-lbl')!;

    expect([call.firstChild?.textContent, call.querySelector('title')?.textContent]).toEqual([`${CARRIER_LABEL.slice(0, 66)}…`, CARRIER_LABEL]);
    expect(answer.classList.contains('http-caution')).toBe(true);
  });

  it('opens what an exchange carried, and the span of a technical call, in the payload dialog', () => {
    const box = sequenceOf(run);

    for (const row of Array.from(box.querySelectorAll('.seq-hit')).slice(0, 2)) row.dispatchEvent(new Event('click', { bubbles: true }));
    (box.querySelector('.seq-tech-item') as HTMLElement).click();

    expect(details.map((detail) => [detail.kind, detail.kind === 'entry' ? detail.sub : detail.title])).toEqual([
      ['entry', 'POST /orders'],
      ['span', { key: 'sequence.detail.title', params: { category: 'db', name: 'INSERT' } }],
      ['span', { key: 'sequence.detail.title', params: { category: 'other', name: 'cache.get' } }],
    ]);
  });

  it('says there is no sequence when the run traced nothing and no setup is known', () => {
    const box = sequenceOf({ status: 'passed' } as SequenceRun);

    expect(box.querySelector('.seq-empty')?.firstChild?.textContent).toBe('No sequence for this scenario.');
  });

  it('offers to add the trace only on a page its server answers, and says why the server refused', async () => {
    const onFile = sequenceOf(undefined, { diagnosis, declarationAddress: null }).querySelector('#seqDeclare');
    Object.assign(window, { fetch: () => Promise.resolve({ ok: false, status: 409, text: () => Promise.resolve('already declared') }) });
    const served = sequenceOf(undefined, { diagnosis, declarationAddress: '/declare' });

    (served.querySelector('#seqDeclare') as HTMLElement).click();
    await settle();

    expect([onFile, served.querySelector('#seqDeclareState')?.textContent]).toEqual([null, 'Could not add it: already declared']);
  });

  it('says a command was copied once the clipboard took it', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
    const box = sequenceOf(undefined, { diagnosis, declarationAddress: null });

    (box.querySelector('.seq-copy') as HTMLElement).click();
    await settle();

    expect(box.querySelector('.seq-copy')?.textContent).toBe('Copied');
  });
});
