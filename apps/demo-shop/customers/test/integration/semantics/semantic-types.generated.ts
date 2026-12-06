// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Customer } from './actors/customer.actor';
import type { InternalService } from './actors/internal-service.actor';
import type { SupportAgent } from './actors/support-agent.actor';
import type { Actors as LibraryActors } from '@semantic-cucumber/cucumber';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    customer: InstanceType<typeof Customer>;
    'support agent': InstanceType<typeof SupportAgent>;
    visitor: InstanceType<typeof LibraryActors.Anonymous>;
    'internal service': InstanceType<typeof InternalService>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
