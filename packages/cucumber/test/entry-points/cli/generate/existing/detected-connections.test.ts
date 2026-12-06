import { describe, expect, it } from 'vitest';
import { detectedConnections } from '../../../../../src/entry-points/cli/generate/existing/detected-connections';
import type { SystemProposal } from '../../../../../src/entry-points/cli/generate/detection/system-detection';

const ticked = (family: SystemProposal['family'], driver: string): SystemProposal => ({ family, driver, through: [], proofs: [], ticked: true });

describe('the connections an existing suite gets from the systems its project shows', () => {
  it('reads each one from the environment, on a local default of its engine', () => {
    const { connections, variables } = detectedConnections([ticked('postgres', 'pg'), ticked('kafka', 'kafkajs'), ticked('redis', 'redis')], 'shop');

    expect(connections).toEqual({ database: '${DATABASE_URL}', broker: '${BROKER_URL}', cache: '${REDIS_URL}' });
    expect(variables).toEqual([
      { name: 'DATABASE_URL', fallback: 'postgres://postgres@localhost:5432/shop' },
      { name: 'BROKER_URL', fallback: 'kafka://localhost:9092' },
      { name: 'REDIS_URL', fallback: 'redis://localhost:6379' },
    ]);
  });

  it('takes the first database an SQL engine shows, MongoDB only without one', () => {
    expect(detectedConnections([ticked('mongo', 'mongodb'), ticked('mysql', 'mysql2')], 'shop').variables).toEqual([
      { name: 'DATABASE_URL', fallback: 'mysql://root@localhost:3306/shop' },
    ]);
    expect(detectedConnections([ticked('mongo', 'mongodb')], 'shop').variables).toEqual([{ name: 'DATABASE_URL', fallback: 'mongodb://localhost:27017/shop' }]);
  });

  it('reaches RabbitMQ on its own address', () => {
    expect(detectedConnections([ticked('rabbitmq', 'amqplib')], 'shop').variables).toEqual([{ name: 'BROKER_URL', fallback: 'amqp://localhost:5672' }]);
  });

  it('leaves out what is proposed unticked', () => {
    const unconfirmed: SystemProposal = { family: 'redis', driver: 'ioredis', through: ['@acme/kit'], proofs: [], ticked: false };

    expect(detectedConnections([unconfirmed], 'shop')).toEqual({ connections: {}, variables: [] });
  });
});
