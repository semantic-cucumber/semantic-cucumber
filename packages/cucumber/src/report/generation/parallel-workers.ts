// The observation lives in the process that plays the steps: under --parallel the workers keep it, and the
// formatter, in the coordinator, would write a report with nothing measured and not a word about it.

/** Does this Cucumber runtime configuration play its scenarios in parallel workers? */
export function configuresWorkers(runtime: { readonly parallel?: number }): boolean {
  return (runtime.parallel ?? 0) > 0;
}

/** Was this scenario started by a parallel worker rather than by the formatter's own process? */
export function startedInWorker(started: { readonly workerId?: string }): boolean {
  return started.workerId !== undefined;
}
