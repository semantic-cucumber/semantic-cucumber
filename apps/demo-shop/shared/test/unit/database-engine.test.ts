import { describe, expect, it } from 'vitest';

import { databaseEngineOf } from '../../src/database-engine.ts';

describe('choosing the database engine from its URL', () => {
  it('reads mysql from a mysql:// URL', () => {
    expect(databaseEngineOf('mysql://root:root@mysql:3306/shop')).toBe('mysql');
  });

  it('reads postgres from both postgres:// and postgresql:// URLs', () => {
    expect(databaseEngineOf('postgres://shop:shop@postgres:5432/shop')).toBe('postgres');
    expect(databaseEngineOf('postgresql://shop:shop@postgres:5432/shop')).toBe('postgres');
  });

  it('refuses an unknown scheme, listing the supported ones', () => {
    expect(() => databaseEngineOf('mongodb://localhost:27017/shop')).toThrow(
      'Unsupported database URL scheme "mongodb://": expected one of mysql://, postgres://, postgresql://.',
    );
  });

  it('refuses a value that is not a URL', () => {
    expect(() => databaseEngineOf('localhost:3306')).toThrow();
    expect(() => databaseEngineOf('not a url')).toThrow('Invalid database URL: "not a url".');
  });
});
