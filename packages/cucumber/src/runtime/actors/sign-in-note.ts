// An application that redirects to its identity provider once started does it after authenticate() returned: the
// next navigation collides with that redirect, and Playwright's error says nothing of the sign-in. The library cannot
// tell that cause from another one (an application not started), so the note is a condition, never a diagnosis.
const SIGN_IN_NOTE =
  'If this error comes from a redirect the application starts once loaded, as when it sends the user to its identity ' +
  'provider, authenticate() returned before the sign-in ended, and this navigation, made during or right after it, ' +
  'collided with that redirect. End authenticate() with await this.waitFor(…) on an element only a signed-in user sees.';

const noted = new WeakSet<Error>();

/** Adds the note after the error's own message, once however many gestures it crosses. */
export function noteTheSignIn(error: unknown): void {
  if (!(error instanceof Error) || noted.has(error)) return;
  noted.add(error);
  error.message = `${error.message}\n${SIGN_IN_NOTE}`;
}
