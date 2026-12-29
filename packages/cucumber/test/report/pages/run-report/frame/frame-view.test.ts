import { describe, expect, it } from 'vitest';
import { frameScreenOf } from '../../../../../src/report/pages/run-report/frame/frame-view';
import { partialRunShownOf } from '../../../../../src/report/pages/run-report/frame/partial-run-banner';


const partial = { played: 3, total: 40, at: new Date('2026-10-29T08:15:00Z') };

describe('the banners of the frame (frame)', () => {
  it('shows no banner when the run is complete and the sources unchanged', () => {
    expect(frameScreenOf(undefined, undefined)).toEqual({ banners: [] });
  });

  it('says a partial run with its scenarios, its moment and where the complete run is', () => {
    expect(frameScreenOf({ ...partial, completeAddress: '/projects/orders/' }, undefined)).toEqual({
  banners: [
    {
      id: 'partialRunBanner',
      title: { key: 'report.partialRun.title', params: { count: 3, played: 3, total: 40 } },
      at: 1793261700000,
      note: { key: 'report.partialRun.note' },
      link: { text: { key: 'report.partialRun.complete' }, href: '/projects/orders/' },
    },
  ],
});
  });

  it('says of a run of a part chosen by hand that its coverage is that of the use cases it played', () => {
    expect(frameScreenOf({ ...partial, countsThePlayedPart: 'back' }, undefined).banners.map((banner) => banner.note)).toEqual([{ key: 'report.partialRun.noteOfAPart' }]);
  });

  it('adds for a front that what is measured on its pages is shown after a complete run only', () => {
    expect(frameScreenOf({ ...partial, countsThePlayedPart: 'front' }, undefined).banners.map((banner) => banner.note)).toEqual([{ key: 'report.partialRun.noteOfAPartOfAFront' }]);
  });

  it('knows a front by the pages it declares, a back declaring none', () => {
    const run = { execution: { suitePlayed: 'part' as const } };

    expect(partialRunShownOf(partial, { ...run, pages: [{ kind: 'page' }] })?.countsThePlayedPart).toBe('front');
    expect(partialRunShownOf(partial, run)?.countsThePlayedPart).toBe('back');
    expect(partialRunShownOf(partial, { execution: { suitePlayed: 'narrowerStack' as const }, pages: [{ kind: 'page' }] })?.countsThePlayedPart).toBeUndefined();
  });

  it('says an interrupted run with the scenarios Cucumber started, after the banner of a part, before that of the sources', () => {
    const interrupted = { started: 2, total: 3, at: new Date('2026-10-29T08:15:00Z'), completeAddress: '/projects/orders/' };

    expect(frameScreenOf(partial, { analysisAddress: '/projects/orders/analyse' }, interrupted).banners.map((banner) => [banner.id, banner.title, banner.note])).toEqual([
      ['partialRunBanner', { key: 'report.partialRun.title', params: { count: 3, played: 3, total: 40 } }, { key: 'report.partialRun.note' }],
      ['interruptedRunBanner', { key: 'report.interruptedRun.title', params: { count: 2, started: 2, total: 3 } }, { key: 'report.interruptedRun.note' }],
      ['sourcesChangedBanner', { key: 'report.sourcesChanged.title' }, { key: 'report.sourcesChanged.note' }],
    ]);
    expect(frameScreenOf(undefined, undefined, interrupted).banners.map((banner) => banner.link)).toEqual([{ text: { key: 'report.partialRun.complete' }, href: '/projects/orders/' }]);
  });

  it('says on the banner of an interrupted run of a front what is left to a complete run', () => {
    const interrupted = { started: 2, total: 3, at: new Date('2026-10-29T08:15:00Z'), frontMeasuresLeftOut: true as const };

    expect(frameScreenOf(undefined, undefined, interrupted).banners.map((banner) => banner.note)).toEqual([{ key: 'report.interruptedRun.noteOfAFront' }]);
  });

  it('says what the run could not observe before the changed sources, in the words the end of the run used', () => {
    const text = { key: 'effects.busLate' as const, params: { count: 1, boundMs: 500, scenarios: 'Cancel an order' } };

    expect(frameScreenOf(undefined, { analysisAddress: '/projects/orders/analyse' }, undefined, [{ reason: 'busLate', text }]).banners.map(({ id, title, note, link }) => ({ id, title, note, link }))[0]).toEqual({ id: 'unobserved-busLate', title: { key: 'report.unobserved.title' }, note: text, link: null });
  });

  it('gives no link to a complete run when there is none', () => {
    expect(frameScreenOf(partial, undefined).banners.map((banner) => banner.link)).toEqual([null]);
  });

  it('says sources changed since the run with a link to their analysis, after the partial run', () => {
    expect(frameScreenOf(partial, { analysisAddress: '/projects/orders/analyse' })).toEqual({
  banners: [
    {
      id: 'partialRunBanner',
      title: { key: 'report.partialRun.title', params: { count: 3, played: 3, total: 40 } },
      at: 1793261700000,
      note: { key: 'report.partialRun.note' },
      link: null,
    },
    {
      id: 'sourcesChangedBanner',
      title: { key: 'report.sourcesChanged.title' },
      note: { key: 'report.sourcesChanged.note' },
      link: { text: { key: 'report.sourcesChanged.analysis' }, href: '/projects/orders/analyse' },
    },
  ],
});
  });
});
