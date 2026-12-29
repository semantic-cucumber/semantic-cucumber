export interface UnmockedGapReading {
  readonly unmockedQueries?: readonly { readonly operation: string }[];
  readonly receivedEvents?: readonly unknown[];
}

/**
 * The queries a scenario is reproached with calling without a mock. None for a scenario an event triggers: several
 * handlers may hear the event, and the call may be another's. Read on the run alone, so that the report, the console of
 * a run without it and the editor say the same.
 */
export function unmockedQueriesOwedBy(run: UnmockedGapReading | undefined): string[] {
  if (run === undefined || (run.receivedEvents ?? []).length > 0) return [];
  return (run.unmockedQueries ?? []).map((query) => query.operation);
}
