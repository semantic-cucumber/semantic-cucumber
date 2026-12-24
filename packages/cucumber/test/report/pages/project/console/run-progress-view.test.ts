import { Window } from '../../../page-window';
import { h } from 'preact';
import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { RunProgress } from '../../../../../src/report/pages/project/console/RunProgress';
import { NO_PROGRESS, progressAfter, type ProgressEvent } from '../../../../../src/report/pages/project/console/run-progress-state';
import { runProgressTextOf } from '../../../../../src/report/pages/project/console/run-progress-view';

const text = runProgressTextOf(createTranslator(CATALOGS.en, 'en'));

interface Progress {
  refresh(): void;
  plan(plan: unknown): void;
  phase(start: unknown): void;
  scenario(name: string): void;
  fail(): void;
  halt(): void;
  finish(): void;
}

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

/** The bar alone, on a clock the test moves: what the run says, and the bar drawn after each word. */
async function bar(): Promise<{ progress: Progress; at: (ms: number) => void; document: Document }> {
  window = new Window({ url: 'http://localhost/' });
  let clock = 0;
  let state = NO_PROGRESS;
  const told = (event: ProgressEvent) => {
    state = progressAfter(state, event, clock, text);
    window.document.body.innerHTML = render(h(RunProgress, { bar: state }));
  };
  told({ kind: 'hide' });
  const progress: Progress = {
    refresh: () => told({ kind: 'tick' }),
    plan: (plan) => told({ kind: 'plan', plan: plan as never }),
    phase: (start) => told({ kind: 'phase', start: start as never }),
    scenario: (name) => told({ kind: 'scenario', name }),
    fail: () => told({ kind: 'fail' }),
    halt: () => told({ kind: 'halt' }),
    finish: () => told({ kind: 'finish' }),
  };
  return { progress, at: (ms) => (clock = ms), document: window.document as unknown as Document };
}

const width = (document: Document, phase: string): string => (document.querySelector(`[data-phase="${phase}"] .fill`) as HTMLElement).style.width;
const words = (document: Document): string => `${document.querySelector('.progress-phase')?.textContent} | ${document.querySelector('.progress-left')?.textContent}`;

const known = { phases: ['up', 'scenarios', 'down'], expected: { up: 120_000, scenarios: 50_000, down: 10_000 } };

describe('the bar of a run on its project’s page', () => {
  it('sizes each phase by its usual duration', async () => {
    const { progress, document } = await bar();

    progress.plan(known);

    const sizes = Array.from(document.querySelectorAll('.segment')).map((segment) => (segment as HTMLElement).style.flexGrow);
    expect(sizes).toEqual(['120000', '50000', '10000']);
    expect((document.getElementById('runProgress') as HTMLElement).hidden).toBe(false);
  });

  it('advances the start with time, and says the time left', async () => {
    const { progress, at, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'up' });

    at(60_000);
    progress.refresh();

    expect(width(document, 'up')).toBe('50%');
    expect(words(document)).toBe('Raising the environment… | ~2 min left');
  });

  it('halts in grey where a run stopped on request: nothing failed', async () => {
    const { progress, at, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'up' });

    at(60_000);
    progress.halt();

    expect(document.querySelector('[data-phase="up"]')?.className).toBe('segment halted');
    expect(words(document)).toBe(' | stopped after 1 min');
  });

  it('never says a run stopped after 0 s', async () => {
    const { progress, at, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'up' });

    at(300);
    progress.halt();

    expect(words(document)).toBe(' | stopped after < 1 s');
  });

  it('joined late, counts the time from when the run started, not from when the page heard of it', async () => {
    const { progress, at, document } = await bar();
    at(70_000);

    progress.plan({ ...known, at: 10_000 });
    progress.phase({ phase: 'up', at: 10_000 });

    expect(width(document, 'up')).toBe('50%');
    expect(words(document)).toBe('Raising the environment… | ~2 min left');
  });

  it('advances the scenarios by their weight, not their count', async () => {
    const { progress, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'up' });
    progress.phase({ phase: 'scenarios', total: 2, weights: { long: 40_000, short: 10_000 }, fallback: 25_000, expectedMs: 50_000 });

    progress.scenario('long');

    expect(width(document, 'up')).toBe('100%');
    expect(width(document, 'scenarios')).toBe('80%');
    expect(words(document)).toBe('Scenarios 1 / 2 | ~20 s left');
  });

  it('never goes back when a phase lasts longer than expected', async () => {
    const { progress, at, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'up' });

    at(500_000);
    progress.refresh();

    expect(width(document, 'up')).toBe('95%');
  });

  it('says a start longer than usual while it goes on', async () => {
    const { progress, at, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'up' });

    at(200_000);
    progress.refresh();

    expect(words(document)).toContain('longer than usual');
  });

  it('only pulses, without a time left, on a first run', async () => {
    const { progress, at, document } = await bar();
    progress.plan({ phases: ['up', 'scenarios'], expected: {} });
    progress.phase({ phase: 'up' });
    at(30_000);
    progress.refresh();

    expect(document.querySelector('[data-phase="up"]')?.classList.contains('pulse')).toBe(true);
    expect(words(document)).toBe('Raising the environment… | ');

    progress.phase({ phase: 'scenarios', total: 4, weights: {} });
    progress.scenario('a');
    expect(width(document, 'scenarios')).toBe('25%');
  });

  it('stops where the run stopped, in amber, after how long of how long expected', async () => {
    const { progress, at, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'up' });
    at(100_000);

    progress.fail();
    progress.phase({ phase: 'down' });
    progress.finish();

    expect(document.querySelector('[data-phase="up"]')?.classList.contains('failed')).toBe(true);
    expect(width(document, 'down')).not.toBe('100%');
    expect(document.querySelector('.progress-left')?.textContent).toBe('stopped after 1 min 40 of ~3 min expected');
  });

  it('fills every phase once the run is over', async () => {
    const { progress, document } = await bar();
    progress.plan(known);
    progress.phase({ phase: 'scenarios', total: 1, weights: {} });

    progress.finish();

    expect(['up', 'scenarios', 'down'].map((phase) => width(document, phase))).toEqual(['100%', '100%', '100%']);
  });
});
