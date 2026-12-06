// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Visitor } from './actors/visitor.actor';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    visitor: InstanceType<typeof Visitor>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
