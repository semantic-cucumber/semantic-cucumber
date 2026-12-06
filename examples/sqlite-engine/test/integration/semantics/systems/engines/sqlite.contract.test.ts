import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { sqlEngineContract } from '@semantic-cucumber/system';
import { beforeAll, describe, it } from 'vitest';

import { sqlite, sqliteClient } from './sqlite.ts';

// The contract table, in SQLite's own DDL: the guide leaves it to the engine's author.
const url = `sqlite://${join(mkdtempSync(join(tmpdir(), 'sqlite-contract-')), 'contract.db')}`;

describe('the SQLite engine against the SQL contract', () => {
  beforeAll(async () => {
    const client = sqliteClient(url);
    await client.query('CREATE TABLE contract_rows (id INTEGER PRIMARY KEY, label TEXT, payload TEXT, moment DATETIME)', []);
    await client.close();
  });

  for (const check of sqlEngineContract({ engine: sqlite, url })) {
    it(check.name, () => check.run());
  }
});
