import type { HistoryScreenView } from '../shared/history/history-screen-view';
import type { HubPanelView } from '../shared/hub/hub-view';
import type { ProjectHomeView } from './project-home-view';

/** Where the page of a project leads, and whether a run of it was going on when it was asked. */
export interface ProjectPageFacts {
  readonly forgetId: string | null;
  readonly run: string;
  readonly runStream: string;
  readonly stop: string;
  readonly runLog: string | null;
  readonly backfill: string | null;
  readonly home: string;
  readonly runningAtLoad: boolean;
}

/** What the desk of a project's page is drawn from: its home, its shared repository, its History panel, where it leads. */
export interface ProjectPageView {
  readonly home: ProjectHomeView;
  readonly hub: HubPanelView | null;
  readonly history: HistoryScreenView | null;
  readonly page: ProjectPageFacts;
}

/** The addresses a page's facts take from its home's: those the run, its log and the past's rebuilding go through. */
export interface ProjectPageAddresses {
  readonly home: string;
  readonly run: string;
  readonly runStream: string;
  readonly stop: string;
  readonly runLog?: string;
  readonly backfill?: string;
}

export function projectPageFactsOf(addresses: ProjectPageAddresses, forgetId: string | null, runningAtLoad: boolean): ProjectPageFacts {
  return {
    forgetId,
    run: addresses.run,
    runStream: addresses.runStream,
    stop: addresses.stop,
    runLog: addresses.runLog ?? null,
    backfill: addresses.backfill ?? null,
    home: addresses.home,
    runningAtLoad,
  };
}
