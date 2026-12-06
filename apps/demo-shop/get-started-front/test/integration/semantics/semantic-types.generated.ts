// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Actors } from '@semantic-cucumber/cucumber';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    visitor: InstanceType<typeof Actors.Anonymous>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
