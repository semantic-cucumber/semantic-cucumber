// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameBanners } from '../../../../../src/report/pages/run-report/frame/FrameBanners';
import type { FrameScreen } from '../../../../../src/report/pages/run-report/frame/frame-view';
import { pageContextOf } from '../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../src/report/shell/start/take-over';
import { spokenRunMoment } from '../../../../../src/report/ui/text/run-moment';

const english = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);
const say = createTranslator(CATALOGS.en, 'en') as unknown as (key: string, params?: Record<string, unknown>) => string;

function drawn(view: FrameScreen): string {
  document.body.innerHTML = `<div id="frameBanners" data-screen="frame"></div><script type="application/json" id="frameView">${JSON.stringify(view)}</script>`;
  takeOverScreens({ frame: FrameBanners }, document, english);
  return document.getElementById('frameBanners')!.innerHTML;
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('the banners of the frame', () => {
  it('draws nothing when the run is whole and its sources unchanged', () => {
    expect(drawn({ banners: [] })).toBe('');
  });

  it('says that the sources changed since the run, and leads to the analysis', () => {
    const view: FrameScreen = {
      banners: [
        {
          id: 'sourcesChangedBanner',
          title: { key: 'report.sourcesChanged.title' },
          note: { key: 'report.sourcesChanged.note' },
          link: { text: { key: 'report.sourcesChanged.analysis' }, href: '/projects/shop/analysis' },
        },
      ],
    };

    expect(drawn(view)).toBe(
      `<div id="sourcesChangedBanner" role="note" class="frame-banner" data-shown="banners.0.note"><b data-shown="banners.0.title">${say('report.sourcesChanged.title')}</b>. ${say('report.sourcesChanged.note')} <a href="/projects/shop/analysis" data-shown="banners.0.link.text">${say('report.sourcesChanged.analysis')}</a></div>`,
    );
  });

  it('says when a partial run happened, at the reader time, and leads to no complete run when there is none', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-31T20:00:00Z'));
    const at = Date.parse('2026-10-31T17:00:00Z');
    const view: FrameScreen = {
      banners: [
        {
          id: 'partialRunBanner',
          title: { key: 'report.partialRun.title', params: { count: 3, played: 3, total: 9 } },
          at,
          note: { key: 'report.partialRun.note' },
          link: null,
        },
      ],
    };
    const title = say('report.partialRun.title', {
      count: 3,
      played: 3,
      total: 9,
      date: spokenRunMoment(new Date(at), new Date('2026-10-31T20:00:00Z'), 'en'),
    });

    expect(drawn(view)).toBe(
      `<div id="partialRunBanner" role="note" class="frame-banner" data-shown="banners.0.note"><b data-shown="banners.0.title" data-shown-as="date">${title}</b>. ${say('report.partialRun.note')}</div>`,
    );
  });
});
