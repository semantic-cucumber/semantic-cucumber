import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RUN_CONFIG_SCHEMA } from '../../../../src/configuration/project/schema/run-config-schema';
import { schemaViolations } from '../../../../src/support/json-schema/schema-violations';
import { REPOSITORY_ROOT } from '../../../package-paths';

const configurations = execFileSync('git', ['ls-files', '*semantic-cucumber.json'], { cwd: REPOSITORY_ROOT, encoding: 'utf8' }).split('\n').filter((file) => file !== '');

describe('the schema of semantic-cucumber.json', () => {
  it.each(configurations)('accepts %s', (file) => {
    const configuration: unknown = JSON.parse(fs.readFileSync(path.join(REPOSITORY_ROOT, file), 'utf8'));

    expect(schemaViolations(configuration, RUN_CONFIG_SCHEMA)).toEqual([]);
  });
});
