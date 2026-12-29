import type { CatalogText } from '../../../../support/view-text';
import type { PartialRunBanner } from './partial-run-banner';
import type { SourcesChangedBanner } from './sources-changed-banner';
import type { UnobservedNotice } from '../../../../model/judgements/project/run/unobserved/unobserved-notices';
import type { InterruptedRunBanner } from './interrupted-run-banner';

/** A banner of the served report's frame: the moment of a partial run is said by the page, at the reader's time. */
export interface FrameBanner {
  readonly id: 'partialRunBanner' | 'interruptedRunBanner' | 'sourcesChangedBanner' | `unobserved-${UnobservedNotice['reason']}`;
  readonly title: CatalogText;
  readonly at?: number;
  readonly note: CatalogText;
  readonly link: { readonly text: CatalogText; readonly href: string } | null;
}

export interface FrameScreen {
  readonly banners: readonly FrameBanner[];
}

export function frameScreenOf(partialRun: PartialRunBanner | undefined, sourcesChanged: SourcesChangedBanner | undefined, interrupted?: InterruptedRunBanner, unobserved: readonly UnobservedNotice[] = []): FrameScreen {
  return {
    banners: [
      ...(partialRun === undefined ? [] : [partialRunBannerOf(partialRun)]),
      ...(interrupted === undefined ? [] : [interruptedRunBannerOf(interrupted)]),
      ...unobserved.map(unobservedBannerOf),
      ...(sourcesChanged === undefined ? [] : [sourcesChangedBannerOf(sourcesChanged)]),
    ],
  };
}

function unobservedBannerOf({ reason, text }: UnobservedNotice): FrameBanner {
  return { id: `unobserved-${reason}`, title: { key: 'report.unobserved.title' }, note: text, link: null };
}

function interruptedRunBannerOf(interrupted: InterruptedRunBanner): FrameBanner {
  return {
    id: 'interruptedRunBanner',
    title: { key: 'report.interruptedRun.title', params: { count: interrupted.started, started: interrupted.started, total: interrupted.total } },
    at: interrupted.at.getTime(),
    note: { key: interrupted.frontMeasuresLeftOut === true ? 'report.interruptedRun.noteOfAFront' : 'report.interruptedRun.note' },
    link: interrupted.completeAddress === undefined ? null : { text: { key: 'report.partialRun.complete' }, href: interrupted.completeAddress },
  };
}

const PARTIAL_RUN_NOTES = { suite: 'report.partialRun.note', back: 'report.partialRun.noteOfAPart', front: 'report.partialRun.noteOfAPartOfAFront' } as const;

function partialRunBannerOf(partialRun: PartialRunBanner): FrameBanner {
  return {
    id: 'partialRunBanner',
    title: { key: 'report.partialRun.title', params: { count: partialRun.played, played: partialRun.played, total: partialRun.total } },
    at: partialRun.at.getTime(),
    note: { key: PARTIAL_RUN_NOTES[partialRun.countsThePlayedPart ?? 'suite'] },
    link: partialRun.completeAddress === undefined ? null : { text: { key: 'report.partialRun.complete' }, href: partialRun.completeAddress },
  };
}

function sourcesChangedBannerOf(sourcesChanged: SourcesChangedBanner): FrameBanner {
  return {
    id: 'sourcesChangedBanner',
    title: { key: 'report.sourcesChanged.title' },
    note: { key: 'report.sourcesChanged.note' },
    link: { text: { key: 'report.sourcesChanged.analysis' }, href: sourcesChanged.analysisAddress },
  };
}
