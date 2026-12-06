// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Operator } from './actors/operator.actor';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    operator: InstanceType<typeof Operator>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
