import { describe, expect, it } from 'vitest';
import type { JsonSchema } from '../../../src/support/json-schema/json-schema';
import { schemaViolations } from '../../../src/support/json-schema/schema-violations';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    root: { type: 'string' },
    plan: { type: 'string', enum: ['coverage', 'exhaustive'] },
    env: { type: 'object', additionalProperties: false, properties: { up: { type: 'string' }, health: { type: 'string' }, seconds: { type: 'number' } } },
    vars: { type: 'object', additionalProperties: { type: ['string', 'array'], items: { type: 'string' } } },
    points: { type: 'object', additionalProperties: { type: 'object', required: ['at'], additionalProperties: false, properties: { at: { type: 'string' } } } },
    watched: { type: 'boolean' },
  },
} as const satisfies JsonSchema;

describe('schemaViolations', () => {
  it('finds nothing in a value the schema describes', () => {
    const value = { root: 'test', plan: 'coverage', env: { up: 'start', seconds: 3 }, vars: { ENGINE: 'mysql', PROFILES: ['mysql', 'kafka'] }, points: { catalog: { at: '/catalog' } }, watched: false };

    expect(schemaViolations(value, SCHEMA)).toEqual([]);
  });

  it('names an unknown key with where it stands and the closest key accepted there', () => {
    expect(schemaViolations({ env: { helth: 'http://localhost' } }, SCHEMA)).toEqual([{ kind: 'unknownKey', path: ['env', 'helth'], closest: 'health', accepted: ['up', 'health', 'seconds'] }]);
  });

  it('suggests nothing for a short key two edits away from an accepted one', () => {
    expect(schemaViolations({ host: 'local' }, SCHEMA)).toEqual([{ kind: 'unknownKey', path: ['host'], accepted: ['root', 'plan', 'env', 'vars', 'points', 'watched'] }]);
  });

  it('gives the keys accepted there when none is close to the unknown one', () => {
    expect(schemaViolations({ env: { timeout: 3 } }, SCHEMA)).toEqual([{ kind: 'unknownKey', path: ['env', 'timeout'], accepted: ['up', 'health', 'seconds'] }]);
  });

  it('takes any key where the user chooses the names', () => {
    expect(schemaViolations({ vars: { anything: 'x' }, points: { payment: { at: '/payment' } } }, SCHEMA)).toEqual([]);
  });

  it.each([
    [{ root: 5 }, { path: ['root'], expected: ['string'], found: 'number' }],
    [{ root: null }, { path: ['root'], expected: ['string'], found: 'null' }],
    [{ env: [] }, { path: ['env'], expected: ['object'], found: 'array' }],
    [{ vars: { PORT: 3001 } }, { path: ['vars', 'PORT'], expected: ['string', 'array'], found: 'number' }],
    [{ vars: { PROFILES: ['mysql', 3] } }, { path: ['vars', 'PROFILES', '1'], expected: ['string'], found: 'number' }],
    [{ points: { catalog: null } }, { path: ['points', 'catalog'], expected: ['object'], found: 'null' }],
    [{ watched: 'false' }, { path: ['watched'], expected: ['boolean'], found: 'string' }],
    [null, { path: [], expected: ['object'], found: 'null' }],
  ])('names the wrong type in %j, what was expected and what was found', (value, violation) => {
    expect(schemaViolations(value, SCHEMA)).toEqual([{ kind: 'wrongType', ...violation }]);
  });

  // `trace: process.env.TRACE` in a configuration written in code: the variable unset, the option is not given.
  it('takes a key held undefined as a key left out', () => {
    expect(schemaViolations({ root: undefined }, SCHEMA)).toEqual([]);
    expect(schemaViolations({ points: { catalog: { at: undefined } } }, SCHEMA)).toEqual([{ kind: 'missingKey', path: ['points', 'catalog', 'at'] }]);
  });

  it('names a value outside those listed', () => {
    expect(schemaViolations({ plan: 'all' }, SCHEMA)).toEqual([{ kind: 'unlistedValue', path: ['plan'], listed: ['coverage', 'exhaustive'], found: 'all' }]);
  });

  it('names a required key left out', () => {
    expect(schemaViolations({ points: { catalog: {} } }, SCHEMA)).toEqual([{ kind: 'missingKey', path: ['points', 'catalog', 'at'] }]);
  });
});
