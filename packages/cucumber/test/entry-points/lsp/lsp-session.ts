import path from 'node:path';
import { PassThrough } from 'node:stream';
import { pathToFileURL } from 'node:url';
import {
  createProtocolConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type Diagnostic,
  type InitializeResult,
  type ProtocolConnection,
} from 'vscode-languageserver-protocol/node';
import { startServer } from '../../../src/entry-points/lsp/server';
import { REPOSITORY_ROOT } from '../../package-paths';

export const CUSTOMERS = path.join(REPOSITORY_ROOT, 'apps/demo-shop/customers');

export const uriOf = (file: string) => pathToFileURL(file).href;
export const inCustomers = (relative: string) => uriOf(path.join(CUSTOMERS, relative));

/** A client speaking to the server over the protocol, in this process, with no IDE. */
export interface LspSession {
  readonly initialized: InitializeResult;
  request<R>(method: string, params: unknown): Promise<R>;
  open(uri: string, text: string): void;
  change(uri: string, version: number, text: string): void;
  /** The document closed in the editor: the server reads the disk again. */
  closeDocument(uri: string): void;
  notify(method: string, params: unknown): void;
  /** The settings under `semanticCucumber` the client now answers, told to the server as a change. */
  configure(settings: object): void;
  /** The capabilities the server registered with the client after starting, by method. */
  readonly registrations: ReadonlyMap<string, unknown>;
  /** The diagnostics the server publishes for a document, once `accept` takes them. */
  diagnostics(uri: string, accept?: (diagnostics: readonly Diagnostic[]) => boolean): Promise<readonly Diagnostic[]>;
  shutdown(): Promise<void>;
}

export async function openSession(root = CUSTOMERS, locale = 'en'): Promise<LspSession> {
  const toServer = new PassThrough();
  const toClient = new PassThrough();
  startServer(new StreamMessageReader(toServer), new StreamMessageWriter(toClient));
  const connection: ProtocolConnection = createProtocolConnection(new StreamMessageReader(toClient), new StreamMessageWriter(toServer));

  const published = new Map<string, readonly Diagnostic[]>();
  const waiters: { uri: string; accept: (diagnostics: readonly Diagnostic[]) => boolean; resolve: (d: readonly Diagnostic[]) => void }[] = [];
  connection.onNotification('textDocument/publishDiagnostics', ({ uri, diagnostics }: { uri: string; diagnostics: Diagnostic[] }) => {
    // A publication replaces every diagnostic of the document, whatever their source.
    published.set(uri, diagnostics);
    for (const waiter of [...waiters]) {
      if (waiter.uri === uri && waiter.accept(diagnostics)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(diagnostics);
      }
    }
  });
  const registrations = new Map<string, unknown>();
  connection.onRequest('client/registerCapability', ({ registrations: registered }: { registrations: { method: string; registerOptions?: unknown }[] }) => {
    for (const { method, registerOptions } of registered) registrations.set(method, registerOptions);
    return null;
  });
  let settings: object = {};
  connection.onRequest('workspace/configuration', ({ items }: { items: { section?: string }[] }) => items.map((item) => (item.section === 'semanticCucumber' ? settings : {})));
  connection.listen();

  const initialized = await connection.sendRequest<InitializeResult>('initialize', {
    processId: null,
    locale,
    rootUri: uriOf(root),
    workspaceFolders: [{ uri: uriOf(root), name: path.basename(root) }],
    capabilities: { workspace: { configuration: true, didChangeWatchedFiles: { dynamicRegistration: true } } },
  });
  await connection.sendNotification('initialized', {});

  return {
    initialized,
    request: (method, params) => connection.sendRequest(method, params),
    notify: (method, params) => void connection.sendNotification(method, params),
    configure: (next) => {
      settings = next;
      void connection.sendNotification('workspace/didChangeConfiguration', { settings: null });
    },
    registrations,
    open: (uri, text) => void connection.sendNotification('textDocument/didOpen', { textDocument: { uri, languageId: uri.endsWith('.feature') ? 'feature' : 'typescript', version: 1, text } }),
    change: (uri, version, text) => void connection.sendNotification('textDocument/didChange', { textDocument: { uri, version }, contentChanges: [{ text }] }),
    closeDocument: (uri) => void connection.sendNotification('textDocument/didClose', { textDocument: { uri } }),
    diagnostics: (uri, accept = () => true) => {
      const known = published.get(uri);
      if (known !== undefined && accept(known)) return Promise.resolve(known);
      return new Promise((resolve, reject) => {
        waiters.push({ uri, accept, resolve });
        setTimeout(() => reject(new Error(`No diagnostics accepted for ${uri}; last: ${JSON.stringify(published.get(uri))}`)), 8000);
      });
    },
    shutdown: async () => {
      await connection.sendRequest('shutdown');
      connection.dispose();
    },
  };
}
