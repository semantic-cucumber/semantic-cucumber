import { describe, expect, it } from 'vitest';
import { proposeConnections, readSuiteVariables, templateExpression, templateVariables } from '../../../../../src/entry-points/cli/generate/existing/connections';

// The forms the support files of a back service use.
const REAL_SUITE_SUPPORT = [
  "const TEST_API_BASE_URL = process.env.TEST_API_BASE_URL ?? 'http://localhost:8080';",
  "const MOCK_BASE_URL = process.env.MOCK_BASE_URL ?? 'http://localhost:9090';",
  "host: process.env.TEST_DB_HOST ?? 'localhost', port: parseInt(process.env.TEST_DB_PORT ?? '3306'),",
  "database: process.env.TEST_DB_NAME ?? 'orders', user: process.env.TEST_DB_USER ?? 'root', password: process.env.TEST_DB_PASSWORD ?? 'root',",
  "const BROKER = process.env.TEST_KAFKA_BROKER ?? 'localhost:9094';",
  "host: process.env['TEST_REDIS_HOST'] || 'localhost', port: parseInt(process.env.TEST_REDIS_PORT ?? '6379', 10),",
];

describe('readSuiteVariables', () => {
  it('reads the variables of a suite and their defaults, in all their forms', () => {
    const variables = readSuiteVariables(REAL_SUITE_SUPPORT);

    expect(variables).toContainEqual({ name: 'TEST_API_BASE_URL', fallback: 'http://localhost:8080' });
    expect(variables).toContainEqual({ name: 'TEST_DB_PORT', fallback: '3306' });
    expect(variables).toContainEqual({ name: 'TEST_REDIS_HOST', fallback: 'localhost' });
  });

  it('keeps each variable only once, with the first default found', () => {
    expect(readSuiteVariables(['process.env.X', "process.env.X ?? 'a'", "process.env.X ?? 'b'"])).toEqual([{ name: 'X', fallback: 'a' }]);
  });
});

describe('proposeConnections', () => {
  const baseUrlOf = (...lines: string[]) => proposeConnections(readSuiteVariables(lines), []).baseUrl;

  it('proposes the address a suite reads as the one of its service', () => {
    expect(baseUrlOf('process.env.SERVICE_URL')).toBe('${SERVICE_URL}');
    expect(baseUrlOf('process.env.TEST_SERVICE_URL')).toBe('${TEST_SERVICE_URL}');
    expect(baseUrlOf('process.env.E2E_SERVER_URL')).toBe('${E2E_SERVER_URL}');
    expect(baseUrlOf('process.env.INTEGRATION_APPLICATION_URL')).toBe('${INTEGRATION_APPLICATION_URL}');
  });

  it('prefers the address of the application to the one of the service, wherever each is read', () => {
    expect(baseUrlOf('process.env.SERVICE_URL', 'process.env.APP_BASE_URL')).toBe('${APP_BASE_URL}');
  });

  it('takes no address of a service the application depends on for its own', () => {
    expect(baseUrlOf('process.env.PAYMENT_SERVICE_URL')).toBeUndefined();
  });

  it('proposes a real suite’s connections from the names of its variables alone', () => {
    expect(proposeConnections(readSuiteVariables(REAL_SUITE_SUPPORT), ['mysql2'])).toEqual({
      baseUrl: '${TEST_API_BASE_URL}',
      database: 'mysql://${TEST_DB_USER}:${TEST_DB_PASSWORD}@${TEST_DB_HOST}:${TEST_DB_PORT}/${TEST_DB_NAME}',
      broker: 'kafka://${TEST_KAFKA_BROKER}',
      mock: '${MOCK_BASE_URL}',
      cache: 'redis://${TEST_REDIS_HOST}:${TEST_REDIS_PORT}',
    });
  });

  it('takes a full URL when the suite reads one, and the engine from its dependencies', () => {
    expect(proposeConnections([{ name: 'DATABASE_URL' }], ['pg']).database).toBe('${DATABASE_URL}');
    expect(proposeConnections([{ name: 'DB_HOST' }], ['pg']).database).toBe('postgres://${DB_HOST}/');
  });

  it('proposes nothing no variable suggests', () => {
    expect(proposeConnections([{ name: 'LOG_LEVEL' }], [])).toEqual({});
  });
});

describe('templateExpression', () => {
  const variables = [{ name: 'HOST', fallback: 'localhost' }, { name: 'PORT' }];

  it('renders a lone variable as a read with the suite’s default', () => {
    expect(templateExpression('${HOST}', variables)).toBe("env.HOST ?? 'localhost'");
  });

  it('renders a composed URL as a template that reads each variable', () => {
    expect(templateExpression('redis://${HOST}:${PORT}', variables)).toBe("`redis://${env.HOST ?? 'localhost'}:${env.PORT}`");
  });

  it('renders a URL without variable as a string', () => {
    expect(templateExpression('http://localhost:8080', variables)).toBe("'http://localhost:8080'");
  });

  it('lists the variables of a template', () => {
    expect(templateVariables('mysql://${U}@${H}/app')).toEqual(['U', 'H']);
  });
});
