export const STREAM_OPEN = 1;
export const STREAM_CLOSED = 2;

/** What the page reads of a run. */
export interface RunStream {
  readonly readyState: number;
  onmessage: ((event: { readonly data: string }) => void) | null;
  onerror: (() => void) | null;
  /** The server lets this page follow no run: nothing is known of the one going on. */
  onrefusal: (() => void) | null;
  addEventListener(name: string, listener: (event: { readonly data: string }) => void): void;
  close(): void;
}
