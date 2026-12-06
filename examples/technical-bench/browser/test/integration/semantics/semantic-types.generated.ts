// Kept in step with init.ts by run, check and generate. Do not edit; commit it.
import type { Member } from './actors/member.actor';
import type { Newcomer } from './actors/newcomer.actor';

declare module '@semantic-cucumber/cucumber' {
  interface SemanticActors {
    member: InstanceType<typeof Member>;
    newcomer: InstanceType<typeof Newcomer>;
  }

  interface SemanticTypesLoaded {
    loaded: true;
  }
}

export {};
