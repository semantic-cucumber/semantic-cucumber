// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Customer } from './actors/customer.actor';
import type { Actors as LibraryActors } from '@semantic-cucumber/cucumber';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    customer: InstanceType<typeof Customer>;
    visitor: InstanceType<typeof LibraryActors.Anonymous>;
  }

  interface SemanticMessageFactories {
    relay: true;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
