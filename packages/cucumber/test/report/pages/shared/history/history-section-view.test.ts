import { describe, expect, it } from "vitest";
import type { HistoryPanel } from "../../../../../src/workspace/history/trends/history-panel";
import { historySectionViewOf as historySectionViewInKeys, type HistorySectionView } from "../../../../../src/report/pages/shared/history/history-section-view";
import { inEnglish } from "../../run-report/back/home/in-english";

/** The fixed part of the panel as an English reader reads it. */
const historySectionViewOf = (panel: HistoryPanel, owner: string): HistorySectionView => inEnglish(historySectionViewInKeys(panel, owner)) as HistorySectionView;

const panel = (tracks: HistoryPanel["tracks"]): HistoryPanel => ({
  tracks,
  metrics: ["cases"],
  releases: [],
});

describe("the fixed part of the History panel", () => {
  it("names the panel, its periods and, from two tracks, each track to show or compare", () => {
    expect(
      historySectionViewOf(
        panel([
          { name: "feat/refund", points: [] },
          { name: "feat/refund · postgres", points: [], filter: "@migrated" },
        ]),
        "orders",
      ),
    ).toEqual({
      back: "orders",
      title: "History",
      periods: [
        { period: "month", label: "1 month" },
        { period: "quarter", label: "3 months" },
        { period: "all", label: "All" },
      ],
      tracks: {
        label: "Track",
        compare: "Compared with",
        options: [
          { value: "feat/refund", label: "feat/refund" },
          {
            value: "feat/refund · postgres",
            label: "feat/refund · postgres (plays @migrated only)",
          },
        ],
      },
      domainOnly: "Domain:",
      wholeProject: "Whole project",
      changesTitle: "What changed",
      overTime: "Over time",
      domainsSorted: "sorted by change",
    });
  });

  it("offers no choice of track to a single one", () => {
    expect(
      historySectionViewOf(
        panel([{ name: "main", points: [] }]),
        "shop",
      ).tracks,
    ).toEqual(null);
  });
});
