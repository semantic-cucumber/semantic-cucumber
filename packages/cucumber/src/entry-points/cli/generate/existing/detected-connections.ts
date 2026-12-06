import type { DetectedFamily, SystemProposal } from '../detection/system-detection';
import type { Connections, SuiteVariable } from './connections';

export interface DetectedConnections {
  readonly connections: Connections;
  /** The variables `init.ts` reads them from, with a local default, as the suite's own would. */
  readonly variables: readonly SuiteVariable[];
}

const DATABASE_PREFERENCE: readonly DetectedFamily[] = ['mysql', 'postgres', 'mongo'];
const BUS_PREFERENCE: readonly DetectedFamily[] = ['kafka', 'rabbitmq'];

export function detectedConnections(proposals: readonly SystemProposal[], project: string): DetectedConnections {
  const ticked = new Set(proposals.filter((proposal) => proposal.ticked).map((proposal) => proposal.family));
  const database = DATABASE_PREFERENCE.find((family) => ticked.has(family));
  const bus = BUS_PREFERENCE.find((family) => ticked.has(family));
  const variables: SuiteVariable[] = [
    ...(database === undefined ? [] : [{ name: 'DATABASE_URL', fallback: databaseAddress(database, project) }]),
    ...(bus === undefined ? [] : [{ name: 'BROKER_URL', fallback: bus === 'kafka' ? 'kafka://localhost:9092' : 'amqp://localhost:5672' }]),
    ...(ticked.has('redis') ? [{ name: 'REDIS_URL', fallback: 'redis://localhost:6379' }] : []),
  ];
  return {
    connections: {
      ...(database === undefined ? {} : { database: '${DATABASE_URL}' }),
      ...(bus === undefined ? {} : { broker: '${BROKER_URL}' }),
      ...(ticked.has('redis') ? { cache: '${REDIS_URL}' } : {}),
    },
    variables,
  };
}

function databaseAddress(family: DetectedFamily, project: string): string {
  if (family === 'postgres') return `postgres://postgres@localhost:5432/${project}`;
  if (family === 'mongo') return `mongodb://localhost:27017/${project}`;
  return `mysql://root@localhost:3306/${project}`;
}
