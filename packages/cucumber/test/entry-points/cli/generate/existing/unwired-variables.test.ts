import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describeUnwired, unwiredVariables } from '../../../../../src/entry-points/cli/generate/existing/unwired-variables';

const en = createTranslator(CATALOGS.en, 'en');
const BACK = ['baseUrl', 'database', 'broker', 'mock', 'cache'] as const;

describe('unwiredVariables', () => {
  it('ranges a bus variable init.ts does not use under withBus', () => {
    const unwired = unwiredVariables(
      [{ name: 'TEST_KAFKA_BROKER' }, { name: 'KAFKA_TOPIC_PREFIX', fallback: 'staging.shop' }],
      { baseUrl: '${BASE}', broker: 'kafka://${TEST_KAFKA_BROKER}' },
      BACK,
    );

    expect(unwired.groups).toEqual([{ method: 'withBus', variables: [{ name: 'KAFKA_TOPIC_PREFIX', fallback: 'staging.shop' }] }]);
    expect(unwired.unknown).toEqual([]);
  });

  it('never signals a variable a connection already reads', () => {
    const unwired = unwiredVariables([{ name: 'TEST_DB_HOST' }, { name: 'TEST_DB_PORT' }], { baseUrl: 'x', database: 'mysql://${TEST_DB_HOST}:${TEST_DB_PORT}/' }, BACK);

    expect(unwired).toEqual({ groups: [], unknown: [] });
  });

  it('puts a variable no connection name points to on the final line', () => {
    const unwired = unwiredVariables([{ name: 'TEST_USER_PASSWORD' }], { baseUrl: 'x' }, BACK);

    expect(unwired.unknown).toEqual([{ name: 'TEST_USER_PASSWORD' }]);
  });

  it('only ranges under the connections the suite can have: a front has no bus', () => {
    const unwired = unwiredVariables([{ name: 'KAFKA_TOPIC_PREFIX' }], { baseUrl: 'x' }, ['baseUrl', 'mock']);

    expect(unwired.groups).toEqual([]);
    expect(unwired.unknown).toEqual([{ name: 'KAFKA_TOPIC_PREFIX' }]);
  });
});

describe('describeUnwired', () => {
  it('names the variable, its default, the options of the connection and an example that uses them', () => {
    const lines = describeUnwired(
      { groups: [{ method: 'withBus', variables: [{ name: 'KAFKA_TOPIC_PREFIX', fallback: 'staging.shop' }] }], unknown: [] },
      en,
    ).join('\n');

    expect(lines).toContain('withBus configuration may be incomplete');
    expect(lines).toContain("KAFKA_TOPIC_PREFIX   (default 'staging.shop')");
    expect(lines).toContain('withBus accepts: topicPrefix, groupId, clientId, exchange (AMQP)');
    expect(lines).toContain(".withBus({ url: …, topicPrefix: env.KAFKA_TOPIC_PREFIX ?? 'staging.shop' })");
  });

  it('says nothing when everything the suite reads is wired', () => {
    expect(describeUnwired({ groups: [], unknown: [] }, en)).toEqual([]);
  });
});
