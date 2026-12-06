import { StreamMessageReader, StreamMessageWriter } from 'vscode-languageserver/node';
import { startServer } from './server';

/** `semantic-cucumber lsp --stdio`: the server speaks on the standard streams, until the editor says exit. */
export function serveOverStdio(): Promise<number> {
  return new Promise((resolve) => {
    startServer(new StreamMessageReader(process.stdin), new StreamMessageWriter(process.stdout)).onExit(() => resolve(0));
  });
}
