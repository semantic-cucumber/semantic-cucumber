import type { HistoryPanel, PanelPeriod } from '../../../../workspace/history/trends/history-panel';
import { catalogText, type CatalogText } from '../../../../support/view-text';

export interface HistoryTrackChoice {
  readonly label: CatalogText;
  readonly compare: CatalogText;
  readonly options: readonly {
    readonly value: string;
    readonly label: string | CatalogText;
  }[];
}

/** The fixed part of the History panel, drawn by the server before the panel is opened. */
export interface HistorySectionView {
  readonly back: string;
  readonly title: CatalogText;
  readonly periods: readonly {
    readonly period: PanelPeriod;
    readonly label: CatalogText;
  }[];
  readonly tracks: HistoryTrackChoice | null;
  readonly domainOnly: CatalogText;
  readonly wholeProject: CatalogText;
  readonly changesTitle: CatalogText;
  readonly overTime: CatalogText;
  readonly domainsSorted: CatalogText;
}

const PERIODS: readonly PanelPeriod[] = ['month', 'quarter', 'all'];

export function historySectionViewOf(panel: HistoryPanel, owner: string): HistorySectionView {
  return {
    back: owner,
    title: catalogText('splash.history.title'),
    periods: PERIODS.map((period) => ({ period, label: catalogText(`splash.history.period.${period}`) })),
    tracks: trackChoiceOf(panel),
    domainOnly: catalogText('splash.history.domainOnly'),
    wholeProject: catalogText('splash.history.wholeProject'),
    changesTitle: catalogText('splash.changes.title'),
    overTime: catalogText('splash.changes.overTime'),
    domainsSorted: catalogText('splash.history.domainsSorted'),
  };
}

function trackChoiceOf(panel: HistoryPanel): HistoryTrackChoice | null {
  if (panel.tracks.length < 2) return null;
  return {
    label: catalogText('splash.history.track'),
    compare: catalogText('splash.history.compare'),
    options: panel.tracks.map((track) => ({
      value: track.name,
      label: track.filter === undefined ? track.name : catalogText('splash.history.filteredTrack', { track: track.name, tags: track.filter }),
    })),
  };
}
