import { Actors } from '@semantic-cucumber/cucumber/front';

import { SessionPage } from '../pages/session.page';

/** Signs in through the page, as an OIDC login would: what the library keeps is what the sign-in left behind. */
export class Member extends Actors.Human {
  protected async authenticate(): Promise<void> {
    await this.open(SessionPage);
    await this.fill(SessionPage.name, this.name);
    await this.click(SessionPage.signIn);
  }
}
