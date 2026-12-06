import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { refusalFor, type Audience } from '../../../common/src/access';
import { Session } from './session.service';

/** The router's access control: a refusal is a page of its own (401 or 403), never a silent bounce. */
export function guardFor(audience: Audience): CanActivateFn {
  return () => {
    const session = inject(Session);
    session.refresh();
    const refusal = refusalFor(audience, session.signedIn());
    return refusal === null ? true : inject(Router).parseUrl(refusal);
  };
}
