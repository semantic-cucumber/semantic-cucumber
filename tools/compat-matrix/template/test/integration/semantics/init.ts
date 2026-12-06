import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { initSemantics } from '@semantic-cucumber/cucumber';
import { back, Engines } from '@semantic-cucumber/system';

import { sqlite, sqlitePathOf } from './systems/engines/sqlite.ts';
import { Library } from '../../../service/library.ts';
import { Member } from './actors/member.actor.ts';

// The engine joins before the infra: the infra reads the scheme of the URL.
Engines.register(sqlite);

// The working directory, not import.meta: this file must load as CommonJS as well as ESM.
const dataDirectory = join(process.cwd(), '.data/');
mkdirSync(dataDirectory, { recursive: true });
const databaseUrl = process.env['DATABASE_URL'] ?? `sqlite://${dataDirectory}library.db`;

// The service under test runs in this process, behind the transport: see service/library.ts.
const library = new Library(sqlitePathOf(databaseUrl));

const infra = back({ send: (request) => library.handle(request) }).withDatabase({ url: databaseUrl });

initSemantics({
  actors: { member: Member },
  infra,
});
