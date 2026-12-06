/** What a way forward on a project's home asks to do, in the order the home offers them. */
export type TrackKind =
  | 'broken'
  | 'migrationBroken'
  | 'divergent'
  | 'cases'
  | 'holes'
  | 'routes'
  | 'incomplete'
  | 'shallow'
  | 'unplayed'
  | 'migrationReady';

/** Defects first, then what the suite leaves untested: counts of routes, cases and scenarios do not weigh alike. */
const TRACK_ORDER: readonly TrackKind[] = ['broken', 'migrationBroken', 'divergent', 'cases', 'holes', 'routes', 'incomplete', 'shallow', 'unplayed', 'migrationReady'];

const DEFECTS: readonly TrackKind[] = ['broken', 'migrationBroken', 'divergent'];

export type TrackCounts = Readonly<Partial<Record<TrackKind, number>>>;

export interface Track {
  readonly kind: TrackKind;
  readonly n: number;
  readonly defect: boolean;
}

/** The ways forward a project has, in their order: none for what counts nothing. */
export function homeTracks(counts: TrackCounts): Track[] {
  return TRACK_ORDER.flatMap((kind) => {
    const n = counts[kind] ?? 0;
    return n > 0 ? [{ kind, n, defect: DEFECTS.includes(kind) }] : [];
  });
}

/**
 * The expected cases no scenario writes, those of a dependency or an event down included: what the questions draw from.
 * A case written but not proven by this run is no case to write; a model frozen before it counted only the covered.
 */
export function uncoveredCases(score: { readonly coveredCases: number; readonly totalCases: number; readonly writtenCases?: number } | null | undefined): number {
  return score === null || score === undefined ? 0 : score.totalCases - (score.writtenCases ?? score.coveredCases);
}

/** The first ways forward shown, the others folded under « and N others » rather than cut without a word. */
export function shownTracks<T>(tracks: readonly T[], limit = 3): { readonly shown: readonly T[]; readonly folded: readonly T[] } {
  return { shown: tracks.slice(0, limit), folded: tracks.slice(limit) };
}

