import type { HistoryPanel } from '../../../../workspace/history/trends/history-panel';
import type { HistoryData } from './history-chart-view';
import { historySectionViewOf, type HistorySectionView } from './history-section-view';

/** What the History panel is drawn from: its fixed part, the measures the server worked out, where it asks what changed. */
export interface HistoryScreenView {
  readonly section: HistorySectionView;
  readonly data: HistoryData;
  readonly changesAddress: string | null;
}

/** A panel's measures as the panel reads them; a project's has no services joining, which only an application's tells. */
export function historyDataOf(panel: HistoryPanel): HistoryData {
  const { joins: _, ...measures } = panel;
  return measures;
}

export function historyScreenViewOf(panel: HistoryPanel, owner: string, data: HistoryData, changesAddress?: string): HistoryScreenView {
  return { section: historySectionViewOf(panel, owner), data, changesAddress: changesAddress ?? null };
}
