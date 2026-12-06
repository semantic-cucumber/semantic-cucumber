import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { clientNewerThanTested, clientTooOld, floorOf, installedVersion, isBelow, majorOf, packageNameOf } from '../../src/drivers/client-versions';

describe('the package a client is imported from', () => {
  it('is the specifier without its subpath, a scope kept', () => {
    expect(packageNameOf('mysql2/promise')).toBe('mysql2');
    expect(packageNameOf('@confluentinc/kafka-javascript')).toBe('@confluentinc/kafka-javascript');
    expect(packageNameOf('pg')).toBe('pg');
  });
});

describe('the floor of a promised range', () => {
  it('is the version a >= range starts at, and nothing for another form of range', () => {
    expect(floorOf('>=8.0.3')).toBe('8.0.3');
    expect(floorOf('^8.0.3')).toBeUndefined();
    expect(floorOf('*')).toBeUndefined();
  });
});

describe('a version below a floor', () => {
  it('compares numerically, part by part', () => {
    expect(isBelow('8.0.2', '8.0.3')).toBe(true);
    expect(isBelow('8.0.10', '8.0.3')).toBe(false);
    expect(isBelow('0.9.9', '0.10.6')).toBe(true);
    expect(isBelow('9.0.0', '8.0.3')).toBe(false);
  });

  it('counts a prerelease of the floor itself as below it', () => {
    expect(isBelow('8.0.3-beta.1', '8.0.3')).toBe(true);
    expect(isBelow('8.0.3', '8.0.3')).toBe(false);
  });
});

describe('a client older than the library takes it', () => {
  it('is refused with the version found, the floor and the command that upgrades it', () => {
    expect(clientTooOld('pg', '8.0.0', '>=8.0.3')).toBe(
      'pg 8.0.0 is installed; semantic-cucumber needs 8.0.3 or later, earlier versions are known not to work with it. ' +
        'Upgrade it: npm i -D pg@latest.',
    );
  });

  it('is let through at the floor or above, and when no floor is known', () => {
    expect(clientTooOld('pg', '8.0.3', '>=8.0.3')).toBeUndefined();
    expect(clientTooOld('pg', '7.0.0', undefined)).toBeUndefined();
  });
});

describe('a client newer than the matrix played', () => {
  it('is warned of from the next major on, with the major tested and the version to fall back to', () => {
    expect(clientNewerThanTested('mysql2', '4.0.0', '3')).toBe(
      'mysql2 4.0.0 is installed; semantic-cucumber is tested up to mysql2 3.x. It may work. ' +
        'If this system fails where it should not, try mysql2@3.',
    );
    expect(clientNewerThanTested('mysql2', '4.0.0-rc.1', '3')).toBeDefined();
  });

  it('is let through within the tested major, whatever its minor, and when no ceiling is known', () => {
    expect(clientNewerThanTested('mysql2', '3.99.0', '3')).toBeUndefined();
    expect(clientNewerThanTested('amqplib', '0.10.6', '2')).toBeUndefined();
    expect(clientNewerThanTested('mysql2', '9.0.0', undefined)).toBeUndefined();
  });

  it('reads the major from the version, a prerelease included', () => {
    expect(majorOf('4.0.0-rc.1')).toBe(4);
    expect(majorOf('0.10.6')).toBe(0);
  });
});

describe('the version of an installed client', () => {
  it('is read from the manifest above the entry the import would resolve to', () => {
    const vitest = createRequire(import.meta.url)('vitest/package.json') as { version: string };

    expect(installedVersion('vitest')).toBe(vitest.version);
  });

  it('is unknown for a package that is not installed, and then nothing is checked', () => {
    expect(installedVersion('a-client-that-does-not-exist')).toBeUndefined();
  });
});
