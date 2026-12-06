import { spawn } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProtocolConnection, StreamMessageReader, StreamMessageWriter, type InitializeResult } from 'vscode-languageserver-protocol/node';
import { CUSTOMERS, uriOf } from './lsp-session';
import { PACKAGE_ROOT } from '../../package-paths';

const BINARY = path.join(PACKAGE_ROOT, 'bin/semantic-cucumber.js');

describe('semantic-cucumber lsp --stdio, as built', () => {
  it('answers an editor on its standard streams, then stops when told to exit', async () => {
    const server = spawn(process.execPath, [BINARY, 'lsp', '--stdio'], { cwd: CUSTOMERS, stdio: ['pipe', 'pipe', 'inherit'] });
    const exited = new Promise<number | null>((resolve) => server.on('exit', resolve));
    const connection = createProtocolConnection(new StreamMessageReader(server.stdout), new StreamMessageWriter(server.stdin));
    connection.listen();

    const initialized = await connection.sendRequest<InitializeResult>('initialize', { processId: null, rootUri: uriOf(CUSTOMERS), capabilities: {} });
    await connection.sendRequest('shutdown');
    await connection.sendNotification('exit');

    expect(initialized.capabilities.experimental).toEqual({ semanticCucumber: { protocol: 1 } });
    expect(await exited).toBe(0);
    connection.dispose();
  }, 20000);
});
