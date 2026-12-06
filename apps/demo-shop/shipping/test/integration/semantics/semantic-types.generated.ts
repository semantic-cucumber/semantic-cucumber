// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Carrier } from './actors/carrier.actor';
import type { Customer } from './actors/customer.actor';
import type { WarehouseOperator } from './actors/warehouse-operator.actor';
import type { Actors as LibraryActors } from '@semantic-cucumber/cucumber';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    'warehouse operator': InstanceType<typeof WarehouseOperator>;
    customer: InstanceType<typeof Customer>;
    carrier: InstanceType<typeof Carrier>;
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
