/** Read by sub-patterns so key order does not matter. A missing `backend` is the common, backward-compatible case. */
export function systemIdentityOf(config: string): { name: string; backend?: string } | undefined {
  const name = /\bname\s*:\s*['"]([^'"]+)['"]/u.exec(config)?.[1];
  if (name === undefined) return undefined;
  const backend = /\bbackend\s*:\s*['"]([^'"]+)['"]/u.exec(config)?.[1];
  return backend === undefined ? { name } : { name, backend };
}

/**
 * `backend:name`, or `name` alone. Mirrors `systemKey` of the `system` package: the cucumber↔system boundary forbids
 * importing that runtime, and the rule is too simple for a shared module. Tests guard both sides.
 */
export function canonicalSystemKey(identity: { name: string; backend?: string }): string {
  return identity.backend === undefined ? identity.name : `${identity.backend}:${identity.name}`;
}

/** The key a declaration gives its system, `backend:name`; none without a `name`. */
export function declaredSystemKey(config: string): string | undefined {
  const identity = systemIdentityOf(config);
  return identity === undefined ? undefined : canonicalSystemKey(identity);
}
