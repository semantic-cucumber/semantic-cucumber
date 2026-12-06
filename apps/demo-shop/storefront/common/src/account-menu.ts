import { isMerchandiser, type SignedIn } from './session';

export interface AccountMenuEntry {
  readonly label: string;
  readonly href: string;
}

/** The pages the account menu leads to, before signing out: catalog management only for a merchandiser. */
export function accountMenuEntries(signedIn: SignedIn): AccountMenuEntry[] {
  const entries = [
    { label: 'My orders', href: '/orders' },
    { label: 'My account', href: '/account' },
  ];
  return isMerchandiser(signedIn) ? [...entries, { label: 'Catalog management', href: '/admin' }] : entries;
}
