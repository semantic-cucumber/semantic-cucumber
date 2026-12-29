import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

/** A member of the library, recognised at the desk by name. */
export class Member extends Actors.Human {
  protected credentials(): Credentials {
    return { headers: { 'X-Member': this.name } };
  }
}
