import { describe, expect, it } from 'vitest';
import { mountPathProblem, normalizedMountPath } from '../../../src/authoring/planning/mount-path';

describe('the path the person types after the address of the mocks, for an API', () => {
  it('is what follows the slash the question already shows', () => {
    expect(normalizedMountPath('catalog')).toBe('/catalog');
    expect(normalizedMountPath(' api/catalog ')).toBe('/api/catalog');
  });

  it('is kept without its slashes around, as the library compares it', () => {
    expect(normalizedMountPath('/api/catalog/')).toBe('/api/catalog');
  });

  // Asked to copy it from the test configuration, the person may well copy the whole address.
  it('is the path of a whole address pasted in its place', () => {
    expect(normalizedMountPath('http://wiremock:8080/catalog/')).toBe('/catalog');
    expect(normalizedMountPath('https://localhost:4200/api/catalog')).toBe('/api/catalog');
  });

  it('is none when the answer is empty, a slash alone or an address without a path', () => {
    expect([normalizedMountPath(''), normalizedMountPath('  '), normalizedMountPath('/'), normalizedMountPath('http://wiremock:8080')]).toEqual(['', '', '', '']);
  });

  it('is refused when it is no path', () => {
    for (const typed of ['cat alog', 'api?version=1', 'http://wiremock:8080/api?version=1', 'api#top', './catalog', '..', 'api//catalog']) {
      expect(mountPathProblem('catalog', typed, {})).toEqual({ kind: 'notAPath' });
    }
  });

  it('is accepted beside the paths of the other APIs', () => {
    expect(mountPathProblem('payments', 'api/payments', { catalog: '/api/catalog' })).toBeUndefined();
  });

  // A call under /api/payments would then be read by both APIs: neither could tell it is not its own.
  it('is refused when it holds the path of another API, or another holds it', () => {
    expect(mountPathProblem('payments', 'api/payments', { catalog: '/api' })).toEqual({ kind: 'nested', other: 'catalog', otherPath: '/api' });
    expect(mountPathProblem('catalog', 'api', { payments: '/api/payments' })).toEqual({ kind: 'nested', other: 'payments', otherPath: '/api/payments' });
    expect(mountPathProblem('payments', 'api/catalog', { catalog: '/api/catalog' })).toEqual({ kind: 'nested', other: 'catalog', otherPath: '/api/catalog' });
  });

  it('is not compared with an API that has a mock server of its own', () => {
    expect(mountPathProblem('payments', 'api/payments', { catalog: 'http://localhost:9092/api' })).toBeUndefined();
  });
});
