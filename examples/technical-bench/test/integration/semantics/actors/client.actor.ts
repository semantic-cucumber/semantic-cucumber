import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

/** A client application: its API key travels in the query, its name in a header. */
export class Client extends Actors.Human {
  protected credentials(): Credentials {
    return { query: 'api_key=bench-key', headers: { 'X-Client-Name': this.name } };
  }
}
