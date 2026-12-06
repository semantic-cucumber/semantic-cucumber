import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { initSemantics } from '@semantic-cucumber/cucumber';
import { back, Engines } from '@semantic-cucumber/system';

import { sqlite, sqlitePathOf } from './systems/engines/sqlite.ts';
import { Library } from '../../../service/library.ts';
import { Member } from './actors/member.actor';

// The engine joins before the infra: the infra reads the scheme of the URL.
Engines.register(sqlite);

const dataDirectory = fileURLToPath(new URL('../../../.data/', import.meta.url));
mkdirSync(dataDirectory, { recursive: true });
const databaseUrl = process.env['DATABASE_URL'] ?? `sqlite://${dataDirectory}library.db`;

// The service under test runs in this process, behind the transport: see service/library.ts.
const library = new Library(sqlitePathOf(databaseUrl));

// An in-process service answers no headers.
const infra = back({ send: async (request) => ({ headers: {}, ...(await library.handle(request)) }) }).withDatabase({ url: databaseUrl });

initSemantics({
  actors: { member: Member },
  infra,
});
