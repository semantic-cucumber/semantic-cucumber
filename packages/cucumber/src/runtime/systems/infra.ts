import type { TransportsConfig } from './transports';

/**
 * Hides the driver/transport split from the corpus: `activate()` registers the drivers, the transports are
 * carried along. `activate()` lives in the adapter package, the only one allowed to import `system`; cucumber only
 * calls it, and the builder's object fits `Infra` by structural typing, so no import goes the wrong way.
 */
export interface Infra extends TransportsConfig {
  /**
   * Registers only, never connects: the lifecycle (Chromium, Kafka/Mongo connections, `loadBaseline`) stays in the
   * library's hooks, which is what makes calling it inside `initSemantics` legal.
   */
  activate(): void;
}
