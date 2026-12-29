// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Client } from './actors/client.actor';
import type { Newcomer } from './actors/newcomer.actor';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    client: InstanceType<typeof Client>;
    newcomer: InstanceType<typeof Newcomer>;
  }

  interface SemanticMessageFactories {
    calibrator: true;
    auditor: true;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
