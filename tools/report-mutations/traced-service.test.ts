import { describe, expect, it } from 'vitest';

import { composeFileOf, dependenciesOf, hostEnvironment, hostPortOf, servicePort, tracedConfiguration, type ComposeConfig } from './traced-service';

/** The shape `docker compose config --format json` gives of demo-shop, cut to what a traced run reads. */
const config: ComposeConfig = {
  services: {
    orders: {
      environment: { DATABASE_URL: 'mysql://root:root@mysql:3306/shop', BROKER_URL: 'kafka://kafka:9092', CATALOG_URL: 'http://partners:8080', PORT: '3001', ORDERS_TOPIC: 'shop.orders' },
      ports: [{ target: 3001, published: '3001' }],
      depends_on: {
        mysql: { condition: 'service_healthy' },
        partners: { condition: 'service_healthy' },
        'kafka-init': { condition: 'service_completed_successfully' },
        postgres: { condition: 'service_healthy' },
      },
    },
    mysql: { ports: [{ target: 3306, published: '3307' }] },
    partners: { ports: [{ target: 8080, published: '9091' }] },
    kafka: { ports: [{ target: 9095, published: '9095' }] },
    'kafka-init': {},
  },
};

describe('a service run on the host, instrumented', () => {
  it('reaches a container on the port it publishes for that port, else on its only published one', () => {
    expect(hostPortOf(config, 'mysql', 3306)).toBe('3307');
    expect(hostPortOf(config, 'kafka', 9092)).toBe('9095');
    expect(hostPortOf(config, 'kafka-init', 9092)).toBeUndefined();
  });

  it('rewrites every container address of its environment to the host, and leaves the rest as it is', () => {
    expect(hostEnvironment(config, 'orders')).toEqual({
      DATABASE_URL: 'mysql://root:root@localhost:3307/shop',
      BROKER_URL: 'kafka://localhost:9095',
      CATALOG_URL: 'http://localhost:9091',
      PORT: '3001',
      ORDERS_TOPIC: 'shop.orders',
    });
  });

  it('raises the containers it needs, the one-shot ones apart, and none the stack leaves out', () => {
    expect(dependenciesOf(config, 'orders')).toEqual({ running: ['mysql', 'partners'], once: ['kafka-init'] });
  });

  it('listens on the port compose publishes for it', () => {
    expect(servicePort(config, 'orders')).toBe('3001');
    expect(() => servicePort(config, 'mysql-less')).toThrow(/publishes no port/);
  });

  it('reads the compose file the service raises its stack with', () => {
    expect(composeFileOf('docker compose -f ../docker-compose.yml up -d --build --wait orders')).toBe('../docker-compose.yml');
    expect(() => composeFileOf('npm start')).toThrow(/names no compose file/);
  });

  it('replaces the environment of the run by the instrumented service, and keeps the rest of its configuration', () => {
    const original = { application: 'demo-shop', stacks: { mysql: {} }, env: { up: 'docker compose up orders', down: 'docker compose down --volumes' } };

    expect(
      tracedConfiguration(original, { tool: '/t/traced-service.ts', composeFile: '/c.yml', service: 'orders', serviceFolder: '/s', traceFile: '/r/sequence.ndjson', port: '3001' }),
    ).toEqual({
      application: 'demo-shop',
      stacks: { mysql: {} },
      env: {
        up: 'npx tsx /t/traced-service.ts up /c.yml orders',
        start: 'npx tsx /t/traced-service.ts start /c.yml orders /s /r/sequence.ndjson',
        health: 'http://localhost:3001/health',
        down: 'docker compose down --volumes',
      },
      sequenceTrace: '/r/sequence.ndjson',
    });
  });
});
