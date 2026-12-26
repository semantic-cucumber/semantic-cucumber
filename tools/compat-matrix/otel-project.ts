import type { Cell } from './cells';
import type { Packs, ProjectFile } from './project';

const SERVICE_PORT = 4710;
// The MySQL of drivers/docker-compose.yml: the service writes there, and the suite observes it there.
const DATABASE_URL = 'mysql://root:compat@localhost:3317/compat';
export const SEQUENCE_TRACE = 'reports/sequence.ndjson';
const SERVICE_ENTRY = 'service/server.js';

/**
 * OpenTelemetry at the bottom of the range @semantic-cucumber/otel takes as peers, or anywhere in it — the
 * package manager then picks the highest. The service's own packages, express and mysql2, are those a project
 * would have; mysql2 is also the client the library instruments itself.
 */
export const OTEL_VERSIONS = {
  lowest: { '@opentelemetry/api': '1.4.1', '@opentelemetry/core': '2.0.0', express: '^4', mysql2: '3.0.0' },
  highest: { '@opentelemetry/api': '>=1.4.1 <1.11.0', '@opentelemetry/core': '^2.0.0 || ^3.0.0', express: 'latest', mysql2: 'latest' },
  // The service's own SDK, a few minors behind the library's: in 0.x, each side keeps its own copy. It is of OpenTelemetry
  // 2, whose SDK takes no API past 1.9: the newest of that major, which `highest` no longer installs.
  alongside: {
    '@opentelemetry/api': '>=1.4.1 <1.10.0',
    '@opentelemetry/core': '^2.0.0',
    '@opentelemetry/sdk-node': '0.205.0',
    '@opentelemetry/auto-instrumentations-node': '0.64.0',
    express: 'latest',
    mysql2: 'latest',
  },
} as const;

/** What an otel cell installs beside the library: the instrumentation, OpenTelemetry and the service's packages. */
export function otelDependencies(cell: Cell, packs: Packs): Record<string, string> {
  if (cell.otel === undefined) return {};
  return { '@semantic-cucumber/otel': `file:${packs.otel}`, ...OTEL_VERSIONS[cell.otel] };
}

const SERVICE_BODY = `
const pool = mysql.createPool(process.env.DATABASE_URL);
const app = express();
app.use(express.json());

app.get('/health', (_request, response) => response.json({ ok: true }));

// The lending desk of service/library.ts, over HTTP and MySQL: a book is lent to one member at a time.
app.post('/loans', async (request, response) => {
  const member = request.get('X-Member');
  if (!member) return response.status(401).json({ error: 'Who is borrowing?' });
  const book = request.body?.book;
  if (typeof book !== 'string' || book === '') return response.status(400).json({ error: 'Which book?' });
  const [lent] = await pool.query('SELECT id FROM loans WHERE book = ?', [book]);
  if (lent.length > 0) return response.status(409).json({ error: \`"\${book}" is already lent.\` });
  const [recorded] = await pool.query('INSERT INTO loans (book, member, details) VALUES (?, ?, ?)', [book, member, JSON.stringify({ desk: 'main', weeks: 3 })]);
  return response.status(201).json({ id: recorded.insertId });
});

pool
  .query('CREATE TABLE IF NOT EXISTS loans (id INT AUTO_INCREMENT PRIMARY KEY, book VARCHAR(100) NOT NULL, member VARCHAR(100) NOT NULL, details JSON)')
  .then(() => app.listen(${SERVICE_PORT}));
`;

/**
 * The service as the project writes it, in the project's own module system: that is what decides whether the
 * hook the instrumentation registers patches it (ESM) or require-in-the-middle does (CommonJS).
 */
export function serviceFor(cell: Cell): ProjectFile {
  const imports =
    cell.module === 'esm'
      ? "import express from 'express';\nimport mysql from 'mysql2/promise';\n"
      : "const express = require('express');\nconst mysql = require('mysql2/promise');\n";
  return { path: SERVICE_ENTRY, content: `${imports}${SERVICE_BODY}` };
}

const PROJECT_TELEMETRY = 'service/telemetry.cjs';

/**
 * The service's own OpenTelemetry, started the way its documentation says for production: its SDK and every
 * auto-instrumentation, exporting to a collector the test does not run.
 */
export function projectTelemetryFor(cell: Cell): ProjectFile[] {
  if (cell.otel !== 'alongside') return [];
  const content = [
    "const { NodeSDK } = require('@opentelemetry/sdk-node');",
    "const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');",
    '',
    "new NodeSDK({ serviceName: 'loans', instrumentations: [getNodeAutoInstrumentations()] }).start();",
    '',
  ].join('\n');
  return [{ path: PROJECT_TELEMETRY, content }];
}

/** The run starts the instrumented service, waits for it, and hands the trace it writes to the report. */
export function semanticConfigFor(cell: Cell): ProjectFile {
  const ownTelemetry = cell.otel === 'alongside' ? ` --require ./${PROJECT_TELEMETRY}` : '';
  const config = {
    sequenceTrace: SEQUENCE_TRACE,
    env: {
      start: `node${ownTelemetry} --import @semantic-cucumber/otel/register ${SERVICE_ENTRY}`,
      health: `http://localhost:${SERVICE_PORT}/health`,
      healthTimeoutSeconds: 60,
      vars: { DATABASE_URL },
    },
  };
  return { path: 'semantic-cucumber.json', content: `${JSON.stringify(config, null, 2)}\n` };
}

const IN_PROCESS_SERVICE = `// The service under test runs in this process, behind the transport: see service/library.ts.
const library = new Library(sqlitePathOf(databaseUrl));

const infra = back({ send: (request) => library.handle(request), extraEngines: [sqlite] }).withDatabase({ url: databaseUrl });`;

/** init.ts of an otel cell: the suite calls the service over HTTP, the way it calls any service it does not host. */
export function withServiceOverHttp(initSource: string): string {
  if (!initSource.includes(IN_PROCESS_SERVICE)) throw new Error('init.ts no longer builds its infra the way the otel cells expect.');
  return initSource.replace(IN_PROCESS_SERVICE, `const infra = back({ baseUrl: 'http://localhost:${SERVICE_PORT}', extraEngines: [sqlite] }).withDatabase({ url: databaseUrl });`);
}
