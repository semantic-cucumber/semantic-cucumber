import { Window } from '../../../page-window';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../src/model/check';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import { renderFromModel, type RenderOptions } from '../../../../../src/report/pages/run-report/document/render-report';
import { placed, reportOf, runOf } from '../../../../model/judgements/project/run/partly-played-suite';

const model = buildReportModel({ models: [], actions: [], featureFiles: 0, stepFiles: 0 } as unknown as CheckResult);
const RUN_AT = new Date('2026-10-20T09:15:00Z');

async function banners(options: RenderOptions, readerLocale?: string, shown = model): Promise<{ partial?: string; partialLink?: string | null; sources?: string; sourcesLink?: string | null }> {
  const window = new Window({ url: 'http://localhost/' });
  if (readerLocale !== undefined) window.localStorage.setItem('semantic-cucumber.locale', readerLocale);
  window.document.write(renderFromModel(shown, options));
  await window.happyDOM.waitUntilComplete();
  const partial = window.document.getElementById('partialRunBanner');
  const sources = window.document.getElementById('sourcesChangedBanner');
  const found = {
    partial: partial?.textContent ?? undefined,
    partialLink: partial?.querySelector('a')?.getAttribute('href'),
    sources: sources?.textContent ?? undefined,
    sourcesLink: sources?.querySelector('a')?.getAttribute('href'),
  };
  await window.happyDOM.close();
  return found;
}

describe('the frame of a report: the banners above it', () => {
  it('tells a partial run, what its figures stand for, and where the last complete one is', async () => {
    const shown = await banners({ partialRun: { played: 1, total: 2, at: RUN_AT, completeAddress: '/projects/back/execution' } });

    expect(shown.partial).toMatch(/^Partial run · 1 scenario of 2 · .+\. The coverage figures of this run stand for the whole suite, while the run played only part of it\. They are therefore lower than those of a complete run\. See the last complete run$/);
    expect(shown.partialLink).toBe('/projects/back/execution');
  });

  it('leaves the link out when no complete run exists', async () => {
    const shown = await banners({ partialRun: { played: 3, total: 9, at: RUN_AT } });

    expect({ link: shown.partialLink, ends: shown.partial?.endsWith('those of a complete run.') }).toEqual({ link: undefined, ends: true });
  });

  it('tells the sources changed since the run, and leads to the analysis that shows them', async () => {
    const shown = await banners({ sourcesChanged: { analysisAddress: '/projects/back/analyse' } });

    expect(shown.sources).toBe('Files of the suite were saved after this run. This report shows the run as it was played. If their content changed, run the suite again to see those changes. See the analysis of the sources as they are');
    expect(shown.sourcesLink).toBe('/projects/back/analyse');
  });

  it('shows no banner for a complete run whose sources did not change', async () => {
    expect(await banners({})).toEqual({ partial: undefined, partialLink: undefined, sources: undefined, sourcesLink: undefined });
  });

  it('speaks the reader’s language, not the run’s, in a report written as a file', async () => {
    const shown = await banners({ locale: 'fr', partialRun: { played: 1, total: 2, at: RUN_AT } }, 'en');

    expect(shown.partial).toMatch(/^Partial run · 1 scenario of 2 · /);
  });

  it('tells a run of a part chosen by hand from its own word, saying what its coverage is computed on', async () => {
    // The suite of the bench holds seven scenarios, of which this run played one.
    const run = { ...runOf(placed), endedAt: RUN_AT.getTime() };

    const shown = await banners({}, undefined, reportOf([run]));

    expect(shown.partial).toMatch(/^Partial run · 1 scenario of 7 · .+\. The coverage figures of this run are computed on the use cases played, with all the cases they expect\.$/);
  });
});
