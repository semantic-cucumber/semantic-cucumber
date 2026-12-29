/**
 * A repository's URL, or git's words that quote one, without the credentials a CI clone carries
 * (`https://gitlab-ci-token:<token>@…`). Up to the last `@` before the host: a password may hold one.
 */
export function withoutCredentials(text: string): string {
  return text.replace(/(https?:\/\/)[^/\s'"]*@/gi, '$1');
}

/**
 * Where a clone comes from, as its colleagues reach it: neither who cloned it nor how they signed in. None for a
 * repository on this machine's disk, whose path means nothing elsewhere.
 */
export function sharedAddressOf(remote: string): string | undefined {
  if (/^(?:file:|[/.~\\]|[A-Za-z]:[\\/])/.test(remote)) return undefined;
  return withoutCredentials(remote).replace(/^((?:git\+)?ssh:\/\/)?(?!git@)[^@/\s]+@/i, '$1');
}
