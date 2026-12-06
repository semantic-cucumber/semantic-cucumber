import { isMerchandiser, type SignedIn } from './session';

/** Who may open a screen: anyone, any signed-in person, or the merchandisers alone. */
export type Audience = 'everyone' | 'signed-in' | 'merchandisers';

export const UNAUTHORIZED_PATH = '/unauthorized';
export const FORBIDDEN_PATH = '/forbidden';

/** Where the router sends someone instead of the screen they asked for, or null when they may see it. */
export function refusalFor(audience: Audience, signedIn: SignedIn | null): string | null {
  if (audience === 'everyone') return null;
  if (signedIn === null) return UNAUTHORIZED_PATH;
  if (audience === 'merchandisers' && !isMerchandiser(signedIn)) return FORBIDDEN_PATH;
  return null;
}
