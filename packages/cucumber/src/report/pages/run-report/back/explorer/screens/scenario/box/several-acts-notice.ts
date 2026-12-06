import type { CatalogText } from '../../../../../../../../support/view-text';

/** The views of a scenario that show several acts faithfully: each act in its turn, nothing merged. */
export type FaithfulView = 'sequence' | 'replay';

/** What stands in place of the Box: its acts, why there is no Box, the remedy, and where to see the acts played. */
export interface SeveralActsNotice {
  readonly title: CatalogText;
  readonly acts: readonly string[];
  readonly why: CatalogText;
  readonly remedy: CatalogText;
  readonly example: { readonly bad: CatalogText; readonly ok: CatalogText };
  readonly views: readonly FaithfulView[];
}

/** Null for a scenario of one act: its Box shows it. */
export function severalActsNoticeOf(
  scenario: { readonly playedActs?: readonly string[] },
  recorded: { readonly sequence: boolean; readonly replay: boolean },
): SeveralActsNotice | null {
  const acts = scenario.playedActs;
  if (acts === undefined || acts.length < 2) return null;
  return {
    title: { key: 'box.severalActs.title', params: { count: acts.length } },
    acts,
    why: { key: 'box.severalActs.why' },
    remedy: { key: 'incomplete.explain.severalActs' },
    example: { bad: { key: 'incomplete.example.severalActs.bad' }, ok: { key: 'incomplete.example.severalActs.ok' } },
    views: (['sequence', 'replay'] as const).filter((view) => recorded[view]),
  };
}
