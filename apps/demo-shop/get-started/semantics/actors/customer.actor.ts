import { Actors, type Credentials } from '@semantic-cucumber/cucumber';

import { tokenFor } from '../tokens';

export class Customer extends Actors.Human {
  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${tokenFor(`${this.name.toLowerCase()}@shop.test`)}` } };
  }
}
