/**
 * What the library forgets between scenarios: what it remembers for itself (ids a driver keeps, dynamic mocks it set)
 * and the trace a scenario leaves on a server it drives (the WireMock journal of calls). Never the project's memory
 * (table rows, baseline mocks): erasing a fixture someone believed stable is not a favor. Drivers register themselves,
 * the only way for the library to know its instances without the project declaring them.
 */
const caches = new Set<() => void | Promise<void>>();

/** @internal — called by the library's drivers. */
export function rememberCache(forget: () => void | Promise<void>): void {
  caches.add(forget);
}

export async function forgetCaches(): Promise<void> {
  for (const forget of caches) await forget();
}
