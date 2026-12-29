import { Actors, type Credentials } from '@semantic-cucumber/cucumber';

export class Customer extends Actors.Human {
  // The nominal scope, read statically: scenarios without `ActorHasRoles` are
  // filed under it, and a wrong default shows in the token and breaks the test.
  protected roles = ['customer'];

  // Built at each request, so roles set by a Given after the actor was created
  // still reach the token.
  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${token({ sub: this.name, roles: this.roles })}` } };
  }
}

function token(claims: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(claims)).toString('base64');
}
