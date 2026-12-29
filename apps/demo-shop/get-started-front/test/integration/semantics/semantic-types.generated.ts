// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Actors as LibraryFrontActors } from '@semantic-cucumber/cucumber/front';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    visitor: InstanceType<typeof LibraryFrontActors.Anonymous>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
