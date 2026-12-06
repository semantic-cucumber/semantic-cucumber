import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { runProgressTextOf } from '../../../../../src/report/pages/project/console/run-progress-view';
import { NO_PROGRESS, progressAfter, type ProgressBar, type ProgressEvent } from '../../../../../src/report/pages/project/console/run-progress-state';

const words = runProgressTextOf(createTranslator(CATALOGS.en, 'en'));
const known = { phases: ['up', 'scenarios', 'down'], expected: { up: 120_000, scenarios: 50_000, down: 10_000 } };
const after = (events: readonly [ProgressEvent, number][]): ProgressBar =>
  events.reduce((bar, [event, now]) => progressAfter(bar, event, now, words), NO_PROGRESS);
const segment = (bar: ProgressBar, phase: string) => bar.segments.find((each) => each.phase === phase);

describe('the state of the bar of a run', () => {
  it('holds nothing and shows nothing before the run says what it will go through', () => {
    expect(NO_PROGRESS).toMatchObject({ run: null, segments: [], shown: false, ticking: false, said: null });
    expect(
      after([
        [{ kind: 'phase', start: { phase: 'up' } }, 0],
        [{ kind: 'tick' }, 10],
      ]),
    ).toEqual(NO_PROGRESS);
  });

  it('shows one segment per phase, sized by its usual duration, and starts ticking', () => {
    const bar = after([[{ kind: 'plan', plan: known }, 0]]);

    expect(bar.segments.map(({ phase, share }) => [phase, share])).toEqual([
      ['up', 120_000],
      ['scenarios', 50_000],
      ['down', 10_000],
    ]);
    expect(bar).toMatchObject({ shown: true, ticking: true, stopped: false });
    expect(bar.segments.every((each) => each.width === null && !each.pulse && each.ended === null)).toBe(true);
  });

  it('fills the phase going on with time, and says it and the time left', () => {
    const bar = after([
      [{ kind: 'plan', plan: known }, 0],
      [{ kind: 'phase', start: { phase: 'up' } }, 0],
      [{ kind: 'tick' }, 60_000],
    ]);

    expect(segment(bar, 'up')?.width).toBe('50%');
    expect(bar.said).toEqual({ caption: 'Raising the environment…', left: '~2 min left' });
  });

  it('completes the phases a new one leaves behind', () => {
    const bar = after([
      [{ kind: 'plan', plan: known }, 0],
      [{ kind: 'phase', start: { phase: 'up' } }, 0],
      [{ kind: 'phase', start: { phase: 'down' } }, 10_000],
    ]);

    expect([segment(bar, 'up')?.width, segment(bar, 'scenarios')?.width]).toEqual(['100%', '100%']);
  });

  it('stops on a failure in amber, keeping its caption when it has no other, and draws no more', () => {
    const bar = after([
      [{ kind: 'plan', plan: known }, 0],
      [{ kind: 'phase', start: { phase: 'up' } }, 0],
      [{ kind: 'fail' }, 30_000],
      [{ kind: 'tick' }, 90_000],
    ]);

    expect(segment(bar, 'up')).toMatchObject({ pulse: false, ended: 'failed', width: '25%' });
    expect(bar.said).toEqual({ caption: 'Raising the environment…', left: 'stopped after 30 s of ~3 min expected' });
    expect(bar.stopped).toBe(true);
    expect(bar.ticking).toBe(true);
  });

  it('halts in grey on request, stops ticking, and its caption goes', () => {
    const bar = after([
      [{ kind: 'plan', plan: known }, 0],
      [{ kind: 'phase', start: { phase: 'up' } }, 0],
      [{ kind: 'halt' }, 60_000],
    ]);

    expect(segment(bar, 'up')?.ended).toBe('halted');
    expect(bar.said).toEqual({ caption: '', left: 'stopped after 1 min' });
    expect(bar.ticking).toBe(false);
  });

  it('fills every phase once the run is over, saying nothing more', () => {
    const bar = after([
      [{ kind: 'plan', plan: known }, 0],
      [{ kind: 'phase', start: { phase: 'up' } }, 0],
      [{ kind: 'finish' }, 5_000],
    ]);

    expect(bar.segments.map((each) => each.width)).toEqual(['100%', '100%', '100%']);
    expect(bar.said).toEqual({ caption: '', left: '' });
    expect(bar.ticking).toBe(false);
  });

  it('pulses, without a time left, a phase no history sized', () => {
    const bar = after([
      [{ kind: 'plan', plan: { phases: ['up', 'scenarios', 'down'], expected: {} } }, 0],
      [{ kind: 'phase', start: { phase: 'up' } }, 0],
      [{ kind: 'tick' }, 5_000],
    ]);

    expect(segment(bar, 'up')).toMatchObject({ pulse: true, width: '0%' });
    expect(bar.said?.left).toBe('');
  });

  it('is hidden when a new run is entered, keeping what it drew', () => {
    const drawn = after([[{ kind: 'plan', plan: known }, 0]]);
    const hidden = progressAfter(drawn, { kind: 'hide' }, 0, words);

    expect(hidden).toEqual({ ...drawn, shown: false });
  });
});
