import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { declareSequenceTrace } from '../../../../src/entry-points/cli/commands/declare-sequence-trace';

let project: string;
beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'declare-sequence-trace-'));
});
afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

const configFile = () => path.join(project, 'semantic-cucumber.json');

describe('declaring the sequence trace in semantic-cucumber.json', () => {
  it('creates the file when the project has none', () => {
    const written = declareSequenceTrace(project, 'reports/sequence.ndjson');

    expect(written).toBe(configFile());
    expect(fs.readFileSync(configFile(), 'utf8')).toBe('{\n  "sequenceTrace": "reports/sequence.ndjson"\n}\n');
  });

  it('adds the line after the last key, in the indentation of the file, leaving the rest as written', () => {
    fs.writeFileSync(configFile(), '{\n    "root": "test",\n    "stacks": { "mysql": { "vars": { "PROFILES": ["mysql"] } } },\n    "reports": "out"\n}\n');

    declareSequenceTrace(project, 'out/sequence.ndjson');

    expect(fs.readFileSync(configFile(), 'utf8')).toBe(
      '{\n    "root": "test",\n    "stacks": { "mysql": { "vars": { "PROFILES": ["mysql"] } } },\n    "reports": "out",\n    "sequenceTrace": "out/sequence.ndjson"\n}\n',
    );
  });

  it('declares the trace in an empty object', () => {
    fs.writeFileSync(configFile(), '{}\n');

    declareSequenceTrace(project, 'reports/sequence.ndjson');

    expect(JSON.parse(fs.readFileSync(configFile(), 'utf8'))).toEqual({ sequenceTrace: 'reports/sequence.ndjson' });
  });

  it('replaces a declared trace where it stands', () => {
    fs.writeFileSync(configFile(), '{ "sequenceTrace": "old.ndjson", "root": "test" }');

    declareSequenceTrace(project, 'reports/sequence.ndjson');

    expect(fs.readFileSync(configFile(), 'utf8')).toBe('{ "sequenceTrace": "reports/sequence.ndjson", "root": "test" }');
  });

  it('refuses a file that does not parse, names it, and leaves it untouched', () => {
    fs.writeFileSync(configFile(), '{ "root": ');

    expect(() => declareSequenceTrace(project, 'reports/sequence.ndjson')).toThrow(configFile());
    expect(fs.readFileSync(configFile(), 'utf8')).toBe('{ "root": ');
  });

  it('refuses a file that is not an object', () => {
    fs.writeFileSync(configFile(), '[]');

    expect(() => declareSequenceTrace(project, 'reports/sequence.ndjson')).toThrow('not a JSON object');
  });
});
