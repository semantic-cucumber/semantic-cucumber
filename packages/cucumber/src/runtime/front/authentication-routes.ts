// The standard routes of OpenID Connect and OAuth, whatever server serves them: a guess, never a claim, since a
// business route may bear one of these words as a whole segment.
const AUTHENTICATION_SEGMENTS: ReadonlySet<string> = new Set(['openid-connect', 'oauth', 'oauth2', 'authorize', 'token', 'userinfo', 'jwks', 'jwks.json']);
const WELL_KNOWN_DOCUMENTS: ReadonlySet<string> = new Set(['openid-configuration', 'oauth-authorization-server', 'jwks.json']);

export function seemsToAuthenticate(path: string): boolean {
  const segments = path.split('/').filter((segment) => segment !== '');
  return segments.some(
    (segment, at) => AUTHENTICATION_SEGMENTS.has(segment) || (segment === '.well-known' && WELL_KNOWN_DOCUMENTS.has(segments[at + 1] ?? '')),
  );
}
