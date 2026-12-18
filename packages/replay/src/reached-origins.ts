import { httpOriginOf } from './http-asset-fetch';

/**
 * The origins the browser itself reached during a capture, and the resources that wait for one: Node reaches what the
 * browser may not, the metadata service of a cloud machine or a service inside its network.
 */
export class ReachedOrigins {
  private readonly origins = new Set<string>();
  private readonly waiting = new Map<string, string>();

  admits(url: string): boolean {
    const origin = httpOriginOf(url);
    return origin !== undefined && this.origins.has(origin);
  }

  /** Keeps `resource` until the origin of `address` is reached; never, when it has none Node may download. */
  awaitOriginOf(address: string, resource: string): void {
    this.waiting.set(resource, httpOriginOf(address) ?? '');
  }

  /** Reaches the origin of `url`, and gives back the resources that waited for it. */
  reach(url: string): readonly string[] {
    const origin = httpOriginOf(url);
    if (origin === undefined || this.origins.has(origin)) return [];
    this.origins.add(origin);
    const released = [...this.waiting].filter(([, awaited]) => awaited === origin).map(([resource]) => resource);
    for (const resource of released) this.waiting.delete(resource);
    return released;
  }

  /** The resources still waiting, which the capture reports missing. */
  stillWaiting(): readonly string[] {
    return [...this.waiting.keys()];
  }
}
