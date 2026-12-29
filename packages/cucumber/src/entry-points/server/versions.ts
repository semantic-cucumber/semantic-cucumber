import { CONTROL_PROTOCOL } from './access/server-proof';

/** A version as semver writes it: what the comparisons need of it. */
interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  /** `1.2.0-beta.1` comes before `1.2.0`. */
  readonly prerelease: boolean;
}

function parse(text: string): Version {
  const match = /^(\d+)\.(\d+)\.(\d+)(-.*)?$/.exec(text.trim());
  if (match === null) return { major: 0, minor: 0, patch: 0, prerelease: true };
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease: match[4] !== undefined };
}

/**
 * Whether one server may serve projects on both versions: the same major from 1.0 on; before it, the same
 * minor — in semver, every 0.x minor may break.
 */
export function compatibleVersions(a: string, b: string): boolean {
  const first = parse(a);
  const second = parse(b);
  if (first.major !== second.major) return false;
  return first.major > 0 || first.minor === second.minor;
}

/** Whether a server may serve a project: a protocol another version of the library speaks, neither side would follow. */
export function servesVersion(server: { readonly protocol: number; readonly version: string }, version: string): boolean {
  return server.protocol === CONTROL_PROTOCOL && compatibleVersions(server.version, version);
}

/** Whether `a` is more recent than `b`: a version reads what an older one writes, not the other way round. */
export function newerVersion(a: string, b: string): boolean {
  const first = parse(a);
  const second = parse(b);
  for (const part of ['major', 'minor', 'patch'] as const) {
    if (first[part] !== second[part]) return first[part] > second[part];
  }
  return !first.prerelease && second.prerelease;
}
