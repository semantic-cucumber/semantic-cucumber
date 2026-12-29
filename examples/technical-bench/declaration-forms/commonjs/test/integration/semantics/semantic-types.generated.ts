// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Shopper } from './actors/shopper.actor';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    shopper: InstanceType<typeof Shopper>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
