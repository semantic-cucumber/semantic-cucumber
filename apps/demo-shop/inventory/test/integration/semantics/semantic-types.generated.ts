// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { InternalService } from './actors/internal-service.actor';
import type { WarehouseOperator } from './actors/warehouse-operator.actor';
import type { Actors as LibraryActors } from '@semantic-cucumber/cucumber';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    'internal service': InstanceType<typeof InternalService>;
    'warehouse operator': InstanceType<typeof WarehouseOperator>;
    visitor: InstanceType<typeof LibraryActors.Anonymous>;
  }

  interface SemanticTypes {
    sku: string;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
