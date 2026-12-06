/** Where notifications reads what the other services announce, whatever the broker. */
export interface EventFeed {
  /** Hands every announcement to `handle`; a failed one is delivered again. Resolves once consuming. */
  start(handle: (message: string) => Promise<void>): Promise<void>;
}
