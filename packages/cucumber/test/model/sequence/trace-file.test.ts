import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sequenceNotStartedLine, sequenceStartedLine } from '@semantic-cucumber/sequence-format';
import { emptyTraceBeforeRun, emptyTraceKeepingLastStart } from '../../../src/model/sequence/trace-file';

const SPAN = '{"formatVersion":1,"span":{"traceId":"t1"}}\n';

describe('a trace file', () => {
  let folder: string;
  let trace: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-file-'));
    trace = path.join(folder, 'sequence.ndjson');
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('is emptied of its spans before a run, keeping only the last start of the service', () => {
    fs.writeFileSync(trace, `${sequenceNotStartedLine('sdk-already-started', 1)}${SPAN}${sequenceStartedLine(2)}${SPAN}${SPAN}`);

    emptyTraceKeepingLastStart(trace);

    expect(fs.readFileSync(trace, 'utf8')).toBe(sequenceStartedLine(2));
  });

  it('is emptied of all its lines when the service told nothing of its start', () => {
    fs.writeFileSync(trace, `${SPAN}${SPAN}`);

    emptyTraceKeepingLastStart(trace);

    expect(fs.readFileSync(trace, 'utf8')).toBe('');
  });

  // A service may hold the very file, mounted alone into its container: replacing it would leave the service writing to the old one.
  it('stays the same file once emptied', () => {
    fs.writeFileSync(trace, `${sequenceStartedLine(2)}${SPAN}`);
    const before = fs.statSync(trace).ino;

    emptyTraceKeepingLastStart(trace);

    expect(fs.statSync(trace).ino).toBe(before);
  });

  it('is not created when the service has not written it yet', () => {
    emptyTraceKeepingLastStart(trace);

    expect(fs.existsSync(trace)).toBe(false);
  });

  it('is emptied before the run when the project declares it, the formatter of the run being given none', () => {
    fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ sequenceTrace: 'sequence.ndjson' }));
    fs.writeFileSync(trace, `${sequenceStartedLine(2)}${SPAN}`);

    emptyTraceBeforeRun(undefined, folder, []);

    expect(fs.readFileSync(trace, 'utf8')).toBe(sequenceStartedLine(2));
  });

  it('is emptied before the run when the formatter is given it', () => {
    fs.writeFileSync(trace, `${SPAN}`);

    emptyTraceBeforeRun('sequence.ndjson', folder, []);

    expect(fs.readFileSync(trace, 'utf8')).toBe('');
  });

  it('is left as it is by a dry run, which plays nothing and may run beside a real one', () => {
    fs.writeFileSync(trace, `${SPAN}`);

    emptyTraceBeforeRun('sequence.ndjson', folder, ['--dry-run']);

    expect(fs.readFileSync(trace, 'utf8')).toBe(SPAN);
  });
});
