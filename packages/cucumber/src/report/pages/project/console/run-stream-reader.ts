import { STREAM_CLOSED, STREAM_OPEN, type RunStream } from './run-stream';
import { serverReading } from '../../../shell/served/server-request';

type Listener = (event: { readonly data: string }) => void;

/**
 * The server-sent events of a run, read through a request: an `EventSource` carries no right, and what a run prints
 * may hold the secrets of its environment.
 */
export class RunStreamReader implements RunStream {
  readyState: number = STREAM_OPEN;
  onmessage: Listener | null = null;
  onerror: (() => void) | null = null;
  onrefusal: (() => void) | null = null;
  private readonly listeners = new Map<string, Listener>();
  private readonly closing = new AbortController();

  constructor(address: string, request: (address: string, init: RequestInit) => Promise<Response> = serverReading) {
    void this.read(request(address, { signal: this.closing.signal })).then(
      () => this.dropped(),
      () => this.dropped(),
    );
  }

  addEventListener(name: string, listener: Listener): void {
    this.listeners.set(name, listener);
  }

  close(): void {
    this.readyState = STREAM_CLOSED;
    this.closing.abort();
  }

  private async read(asked: Promise<Response>): Promise<void> {
    const response = await asked;
    if (response.status === 401) {
      this.close();
      this.onrefusal?.();
      return;
    }
    if (!response.ok || response.body === null) return;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const blocks = (pending + decoder.decode(value, { stream: true })).split('\n\n');
      pending = blocks.pop() ?? '';
      for (const block of blocks) this.tell(block);
    }
  }

  private tell(block: string): void {
    // Cut on the line feed alone: a line of a run may hold the other separators a pattern would stop at.
    const field = (name: string): string | undefined => block.split('\n').find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2);
    const data = field('data');
    if (data === undefined || this.readyState === STREAM_CLOSED) return;
    const name = field('event');
    if (name === undefined) this.onmessage?.({ data });
    else this.listeners.get(name)?.({ data });
  }

  private dropped(): void {
    if (this.readyState === STREAM_CLOSED) return;
    this.readyState = STREAM_CLOSED;
    this.onerror?.();
  }
}
