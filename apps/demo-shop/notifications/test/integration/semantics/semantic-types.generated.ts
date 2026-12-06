// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Actors as LibraryActors } from '@semantic-cucumber/cucumber';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    visitor: InstanceType<typeof LibraryActors.Anonymous>;
  }

  interface SemanticMessageFactories {
    envelope: true;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
