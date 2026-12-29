import { Actors, type Credentials } from '@semantic-cucumber/cucumber';

import { customerToken } from '../../support/tokens';

export class Customer extends Actors.Human {
  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${customerToken(`${this.name.toLowerCase()}@shop.test`)}` } };
  }
}
