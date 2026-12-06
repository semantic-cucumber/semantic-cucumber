// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Customer } from './actors/customer.actor';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    customer: InstanceType<typeof Customer>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
