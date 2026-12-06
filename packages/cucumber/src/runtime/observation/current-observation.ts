import { ScenarioObservation } from './observation';

/**
 * A single access point, like `CurrentActors`: `performs` reaches it without a dependency passed on each call, and
 * scenarios run sequentially since Cucumber isolates parallelism in separate processes.
 *
 * Inert by default: until a `Then` observes a system, `watch` was never called, `idle` is true and `performs` costs
 * one test. The import replacement must cost nothing until something is asked of it.
 */
export const currentObservation = new ScenarioObservation();
