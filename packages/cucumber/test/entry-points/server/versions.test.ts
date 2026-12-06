import { describe, expect, it } from 'vitest';
import { compatibleVersions, newerVersion } from '../../../src/entry-points/server/versions';

describe('the versions one server may serve', () => {
  it('shares a major from 1.0 on', () => {
    expect(compatibleVersions('1.2.0', '1.9.3')).toBe(true);
    expect(compatibleVersions('1.2.0', '2.0.0')).toBe(false);
  });

  it('shares a minor before 1.0, where every minor may break', () => {
    expect(compatibleVersions('0.1.0', '0.1.4')).toBe(true);
    expect(compatibleVersions('0.1.0', '0.2.0')).toBe(false);
  });

  it('knows the more recent, a prerelease coming before its release', () => {
    expect(newerVersion('1.4.0', '1.2.9')).toBe(true);
    expect(newerVersion('1.2.0', '1.2.0')).toBe(false);
    expect(newerVersion('1.2.0', '1.2.0-beta.1')).toBe(true);
    expect(newerVersion('1.2.0-beta.1', '1.2.0')).toBe(false);
  });
});
