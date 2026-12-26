import { spawnSync } from 'node:child_process';
import path from 'node:path';

/**
 * The integration tests that are skipped without a real service: `npm run test:services [-- vitest options]`.
 * Raises the engines of the compatibility matrix and a WireMock, plays the tests against them, then removes the
 * containers and their data, whatever the outcome.
 */

const root = path.resolve(import.meta.dirname, '../..');
const SERVICES = path.join(root, 'tools/compat-matrix/drivers/docker-compose.yml');
// A project of its own: taking it down never touches the containers of the matrix.
const COMPOSE = ['compose', '-p', 'semantic-cucumber-services', '-f', SERVICES, '--profile', 'mocks'];

const URLS = {
  CONTRACT_MYSQL_URL: 'mysql://root:compat@localhost:3317/compat',
  CONTRACT_POSTGRES_URL: 'postgres://compat:compat@localhost:5443/compat',
  CONTRACT_MONGO_URL: 'mongodb://localhost:27027/compat',
  CONTRACT_REDIS_URL: 'redis://localhost:6390',
  CONTRACT_KAFKA_URL: 'kafka://localhost:9105',
  CONTRACT_AMQP_URL: 'amqp://compat:compat@localhost:5683',
  WIREMOCK_URL: 'http://localhost:18089',
};

const TESTS = [
  'packages/system/test/drivers/engines.integration.test.ts',
  'packages/system/test/bus/clients/kafka.client.integration.test.ts',
  'packages/system/test/sql/clients/sql-dates.integration.test.ts',
  'packages/system/test/sql/clients/mysql-sign-in.integration.test.ts',
  'packages/system/test/http/body-match.integration.test.ts',
  'wiremock.integration.test',
];

function played(command: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): number {
  const { status, error } = spawnSync(command, args, { cwd: root, stdio: 'inherit', env });
  if (error !== undefined) console.error(error.message);
  return status ?? 1;
}

function main(options: readonly string[]): number {
  // Ctrl+C reaches the command being played; this process stays, to remove the containers.
  process.on('SIGINT', () => undefined);
  const outcome = playedOnServices(options);
  const removed = played('docker', [...COMPOSE, 'down', '--volumes']);
  if (removed !== 0) console.error(`The containers could not be removed: they may still hold their ports and data. To remove them: docker ${COMPOSE.join(' ')} down --volumes`);
  return outcome !== 0 ? outcome : removed;
}

function playedOnServices(options: readonly string[]): number {
  const raised = played('docker', [...COMPOSE, 'up', '-d', '--wait']);
  if (raised !== 0) return raised;
  // One file after another: they share the engines, and each empties the journal of WireMock.
  return played('npx', ['vitest', 'run', '--no-file-parallelism', ...TESTS, ...options], { ...process.env, ...URLS });
}

process.exitCode = main(process.argv.slice(2));
