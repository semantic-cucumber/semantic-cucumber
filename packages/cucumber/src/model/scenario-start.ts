/** Who starts a scenario: the actors playing its use case, else the event it receives (`startedByOf`). */
export type StartedBy = { readonly actors: readonly string[] } | { readonly event: string };

/** The actors a view names as starting the scenario; none for one an event starts. */
export function startingActorsOf(scenario: { readonly startedBy?: StartedBy }): readonly string[] {
  return scenario.startedBy !== undefined && 'actors' in scenario.startedBy ? scenario.startedBy.actors : [];
}

/** A scenario no use case or event starts (a front one) is its own core: naming it « use case » would bring back the act pillar. */
export function isItsOwnCore(scenario: { readonly actions?: readonly unknown[]; readonly events?: readonly unknown[] }): boolean {
  return (scenario.actions ?? []).length === 0 && (scenario.events ?? []).length === 0;
}

/** The event that starts the scenario, when no actor plays its use case. */
export function startingEventOf(scenario: { readonly startedBy?: StartedBy }): string | undefined {
  return scenario.startedBy !== undefined && 'event' in scenario.startedBy ? scenario.startedBy.event : undefined;
}
