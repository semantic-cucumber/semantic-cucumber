import { withoutMachineFolders } from '../../../src/support/text/machine-folders';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sequenceNotStartedLine, sequenceStartedLine } from '@semantic-cucumber/sequence-format';
import { REDACTED } from '@semantic-cucumber/system/internal';
import { emptyTraceBeforeRun, emptyTraceKeepingLastStart, maskTraceInPlace } from '../../../src/model/sequence/trace-file';

const SPAN = '{"formatVersion":1,"span":{"traceId":"t1"}}\n';

const withoutFolders = withoutMachineFolders({ project: '/home/alice/shop', home: '/home/alice' });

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

describe('a trace file once the run has read it', () => {
  let folder: string;
  let trace: string;
  const spanLine = (attributes: Record<string, unknown>) => `${JSON.stringify({ formatVersion: 1, span: { traceId: 't1', spanId: 's1', attributes } })}\n`;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-file-'));
    trace = path.join(folder, 'sequence.ndjson');
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('loses the values bound to a statement that names a sensitive column, and keeps the statement', () => {
    const statement = 'INSERT INTO customers (id, email, password_hash) VALUES (?, ?, ?)';
    fs.writeFileSync(trace, spanLine({ 'db.query.text': statement, 'db.query.parameters': '["c-1","carol@demo-shop.test","scrypt$salt$hash"]' }));

    maskTraceInPlace(trace, withoutFolders);

    expect(fs.readFileSync(trace, 'utf8')).toBe(spanLine({ 'db.query.text': statement, 'db.query.parameters': REDACTED }));
  });

  it('loses the secrets of any attribute, as the run publishes them', () => {
    fs.writeFileSync(trace, spanLine({ 'url.full': 'http://inventory:3000/stock?token=opaque-1', 'messaging.message.body': '{"email":"a","password":"correct horse"}' }));

    maskTraceInPlace(trace, withoutFolders);

    expect(fs.readFileSync(trace, 'utf8')).toBe(spanLine({ 'url.full': `http://inventory:3000/stock?token=${REDACTED}`, 'messaging.message.body': `{"email":"a","password":"${REDACTED}"}` }));
  });

  it('loses the folders of the machine, whatever attribute names them', () => {
    fs.writeFileSync(trace, spanLine({ 'exception.stacktrace': 'at pay (/home/alice/shop/src/pay.ts:3:4)' }));

    maskTraceInPlace(trace, withoutFolders);

    expect(fs.readFileSync(trace, 'utf8')).toBe(spanLine({ 'exception.stacktrace': 'at pay (src/pay.ts:3:4)' }));
  });

  it('keeps the path of a call, which joins its span to what the scenario sent', () => {
    const written = spanLine({ 'url.path': '/home/alice/shop/42', 'http.route': '/home/alice/shop/:id' });
    fs.writeFileSync(trace, written);

    maskTraceInPlace(trace, withoutFolders);

    expect(fs.readFileSync(trace, 'utf8')).toBe(written);
  });

  it('keeps as written the lines that hold no secret, the start of the service among them', () => {
    const written = `${sequenceStartedLine(2)}${spanLine({ 'db.query.text': 'SELECT id FROM orders WHERE id = ?', 'db.query.parameters': '["o-1"]' })}`;
    fs.writeFileSync(trace, written);

    maskTraceInPlace(trace, withoutFolders);

    expect(fs.readFileSync(trace, 'utf8')).toBe(written);
  });

  it('loses the secrets of a line cut short by the end of the service, which is no JSON', () => {
    fs.writeFileSync(trace, '{"formatVersion":1,"span":{"attributes":{"messaging.message.body":"{\\"email\\":\\"a\\"","url.full":"http://inventory:3000/stock?token=opaque-1');

    maskTraceInPlace(trace, withoutFolders);

    expect(fs.readFileSync(trace, 'utf8')).toBe(`{"formatVersion":1,"span":{"attributes":{"messaging.message.body":"{\\"email\\":\\"a\\"","url.full":"http://inventory:3000/stock?token=${REDACTED}\n`);
  });

  it('is left as written, saying why, when it cannot be written back', () => {
    const written = spanLine({ 'url.full': 'http://inventory:3000/stock?token=opaque-1' });
    fs.writeFileSync(trace, written);
    fs.chmodSync(trace, 0o444);

    const masking = maskTraceInPlace(trace, withoutFolders);

    expect([masking.unmaskedBecause, fs.readFileSync(trace, 'utf8')]).toEqual([expect.stringContaining('EACCES'), written]);
  });

  // A service may hold the very file, mounted alone into its container: replacing it would leave the service writing to the old one.
  it('stays the same file once masked', () => {
    fs.writeFileSync(trace, spanLine({ 'url.full': 'http://inventory:3000/stock?token=opaque-1' }));
    const before = fs.statSync(trace).ino;

    maskTraceInPlace(trace, withoutFolders);

    expect(fs.statSync(trace).ino).toBe(before);
  });
});
