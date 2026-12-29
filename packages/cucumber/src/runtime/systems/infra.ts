import type { TransportsConfig } from './transports';
import type { BackInfra, FrontInfra } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';

// back() and front() leave their wiring out of their published types: a project is offered what it writes, nothing else.
export interface Infra extends TransportsConfig {
  /**
   * Registers only, never connects: the lifecycle (Chromium, Kafka/Mongo connections, `loadBaseline`) stays in the
   * library's hooks, which is what makes calling it inside `initSemantics` legal.
   */
  activate(): void;
}

export type DeclaredInfra = Infra | BackInfra | FrontInfra<Adapters.BrowserSurface>;
