import { isDeepStrictEqual } from 'node:util';
import { heldByRank } from './stub-ranks';
import { matchesJsonPath } from './body-match';
import { bindingsOf, routePattern } from './route-template';
import { rememberCache } from './caches';
import { recordedRequest, type ExternalApiDriver, type RecordedRequest, type StubDefinition } from './external-api.driver';
import type { WiremockAdminClient } from './wiremock-admin-client';
import { factsOfServedFile, type ServedFileFacts } from './served-file';
import { JournalObservable } from '../core/journal';

/**
 * The project's static mappings and body files (`bodyFileName`), already read: the filesystem lives in the reader
 * `Drivers.wiremock` builds, so the driver stays testable with a fake reader.
 */
export interface BaselineData {
  readonly mappings: readonly unknown[];
  readonly files: readonly { readonly name: string; readonly content: string | Uint8Array<ArrayBuffer> }[];
}

/** Called when the baseline loads, not at import. */
export type BaselineReader = () => BaselineData;

/** A journal by nature: within a scenario a mock never forgets what it received, so the delta of a When costs a counter and stays exact. */
export class WiremockDriver implements ExternalApiDriver {
  private readonly ids = new Map<string, string>();

  /** Apart from `ids`, which name the project's baseline mocks: a scenario overrides those, never replaces them. */
  private readonly placedIds = new Map<string, string>();

  /** What `prev` gives back, so `succeedsWith(200, prev => …)` accumulates without module state; forgotten each scenario. */
  private readonly placedBodies = new Map<string, unknown>();

  // The journal's body of a binary answer is the bytes misread as text: the file is told by the mapping that served it.
  private readonly placedFiles = new Map<string, ServedFileFacts>();
  private lastPlacing: Promise<void> = Promise.resolve();

  /** What each placed mock was asked to be: an answer after a write rewrites the mocks it takes over from. */
  private readonly placedStubs = new Map<string, StubDefinition>();

  /** @internal */
  static of(client: WiremockAdminClient, readBaseline?: BaselineReader): WiremockDriver {
    return new WiremockDriver(client, readBaseline);
  }

  get address(): string | undefined {
    return this.client.address;
  }

  private constructor(
    private readonly client: WiremockAdminClient,
    private readonly readBaseline?: BaselineReader,
  ) {
    // The library owns the lifecycle of the mocks it placed, so the project never writes a `deleteDynamicMappings()`.
    rememberCache(() => this.forgetScenario());
  }

  /**
   * Called once before the first scenario. Body files go before mappings, which reference them by `bodyFileName`.
   * A no-op without a configured baseline, so a project that loads its mappings otherwise is left alone.
   */
  async loadBaseline(): Promise<void> {
    if (this.readBaseline === undefined) return;

    const { mappings, files } = this.readBaseline();
    await this.client.deleteJson('/__admin/mappings');
    await Promise.all(files.map((file) => this.client.putText(`/__admin/files/${file.name}`, file.content)));
    await Promise.all(mappings.map((mapping) => this.client.postJson('/__admin/mappings', mapping)));
  }

  /** By the name the project wrote, not WireMock's id, which changes on every reload. */
  async recorded(stub: string): Promise<RecordedRequest[]> {
    const journal = await this.client.getJson<{ requests?: JournalEntry[] }>(
      `/__admin/requests?matchingStub=${await this.idOf(stub)}`,
    );

    // WireMock returns newest first, but a `JournalObservable` is append-only (`since` = `slice(mark)`): without this
    // `reverse`, `since` returns the old tail, an earlier call, instead of the new one.
    return (journal.requests ?? []).map((entry) => this.recordedOf(entry)).reverse();
  }

  /**
   * An operation then picks its calls by its pattern: one mock may serve several interactions. Shared: every operation
   * marks at the start of a `When` block, and thirty would otherwise make thirty round trips for the same answer.
   */
  everything(): Promise<RecordedRequest[]> {
    if (this.pending !== undefined) return this.pending;

    const shared = this.fetchEverything().finally(() => {
      // Released on the next tick: otherwise a Then waiting for async processing would always see the same answer.
      // Only itself: a read fetched before the calls were forgotten must not release the one that replaced it.
      setTimeout(() => {
        if (this.pending === shared) this.pending = undefined;
      }, 0);
    });
    this.pending = shared;
    return shared;
  }

  private pending?: Promise<RecordedRequest[]>;

  async mappings(): Promise<readonly Readonly<Record<string, unknown>>[]> {
    const { mappings = [] } = await this.client.getJson<{ mappings?: Readonly<Record<string, unknown>>[] }>('/__admin/mappings');
    return mappings;
  }

  private async fetchEverything(): Promise<RecordedRequest[]> {
    const journal = await this.client.getJson<{ requests?: JournalEntry[] }>('/__admin/requests');

    // Same reason as in `recorded`.
    return (journal.requests ?? []).map((entry) => this.recordedOf(entry)).reverse();
  }

  /** For the scenario; its priority overrides the baseline mock, which stays in place. */
  async stub(stub: StubDefinition): Promise<void> {
    if (stub.after?.rule !== undefined) throw ruleRefused(stub.name);
    const ranked = heldByRank(this.placedStubs, stub);
    await this.placeMapping(ranked, ranked.keepsPlace);
    if (stub.after === undefined) return;
    for (const related of this.placedStubs.values()) {
      if (related.name === stub.after.replaces || writeBringsIn(related, stub) || this.needsNarrowing(related, stub)) await this.placeMapping(related, true);
    }
    for (const later of this.posedAfterNarrowed(stub)) await this.placeMapping(later);
  }

  /** The mocks of the route posed since the write: the narrowed mapping is newer than them, so each is posed again. */
  private posedAfterNarrowed(follower: StubDefinition): readonly StubDefinition[] {
    const held = [...this.placedStubs.values()];
    const narrowed = held.findIndex((write) => this.needsNarrowing(write, follower));
    if (narrowed === -1) return [];
    return held.slice(narrowed + 1).filter((other) => other.after === undefined && sameRoute(other, held[narrowed]!));
  }

  /** A mock of any params serves the awaited write without moving the state: a second mapping of it, narrowed, does. */
  private needsNarrowing(write: StubDefinition, follower: StubDefinition): boolean {
    const awaited = follower.after?.write;
    if (awaited === undefined || !acceptsAwaitedWrite(write, follower) || writeBringsIn(write, follower)) return false;
    return Object.entries(awaited.where ?? {}).every(([name, value]) => (write.where?.[name] ?? value) === value);
  }

  private async placeNarrowed(write: StubDefinition, keepsPlace: boolean): Promise<void> {
    const followers = [...this.placedStubs.values()].filter((placed) => this.needsNarrowing(write, placed));
    if (followers.length === 0) return;
    if (followers.length > 1 || this.statesOfBroughtBy(write) !== undefined) throw oneStatePerWrite(write.name);
    const follower = followers[0]!;
    const narrowed = { ...write, where: { ...write.where, ...follower.after!.write.where } };
    const mapping = { ...this.mappingOf(narrowed), scenarioName: follower.name, newScenarioState: 'after' };
    await this.place(`${write.name}:awaited:${follower.name}`, mapping, keepsPlace);
  }

  private statesOfBroughtBy(write: StubDefinition): StubDefinition | undefined {
    return [...this.placedStubs.values()].find((placed) => writeBringsIn(write, placed));
  }

  /** In WireMock's states: the accepted write moves to `after`, the answer after waits for it, the first one gives way. */
  private statesOf(stub: StubDefinition): object {
    if (stub.after !== undefined) return { scenarioName: stub.name, requiredScenarioState: 'after' };
    const followers = [...this.placedStubs.values()].filter((placed) => placed.after !== undefined);
    const replacing = followers.find((placed) => placed.after?.replaces === stub.name);
    if (replacing !== undefined) return { scenarioName: replacing.name, requiredScenarioState: 'Started' };
    const brought = followers.filter((placed) => writeBringsIn(stub, placed));
    if (brought.length > 1) throw oneStatePerWrite(stub.name);
    return brought[0] === undefined ? {} : { scenarioName: brought[0].name, newScenarioState: 'after' };
  }

  private async placeMapping(stub: StubDefinition, keepsPlace = false): Promise<void> {
    await this.place(stub.name, { ...this.mappingOf(stub), ...this.statesOf(stub) }, keepsPlace);
    await this.placeNarrowed(stub, keepsPlace);
    this.placedBodies.set(stub.name, stub.response.body);
    if (stub.response.file === undefined) this.placedFiles.delete(stub.name);
    else this.placedFiles.set(stub.name, factsOfServedFile(stub.response.file));
  }

  private mappingOf(stub: StubDefinition): object {
    const bindings = bindingsOf(stub.match.path, stub.where ?? {});
    const queryParameters = Object.entries(bindings.query);

    return {
      name: stub.name,
      // The answer after a write stands above the mocks it takes over from, whenever they are posed, as in the browser.
      priority: (stub.priority ?? 1) - (stub.after === undefined ? 0 : 2),
      request: {
        method: stub.match.method,
        urlPathPattern: routePattern(stub.match.path, bindings.path),
        // A bound parameter the path does not name is a query parameter: the caller need not know which is which.
        ...(queryParameters.length === 0
          ? {}
          : { queryParameters: equalTo(Object.fromEntries(queryParameters)) }),
        ...(stub.match.headers === undefined ? {} : { headers: equalTo(stub.match.headers) }),
        // The same declaration recognises the call and simulates it, so a mock can refuse only some request bodies.
        ...(stub.match.body === undefined ? {} : { bodyPatterns: bodyPatterns(stub.match.body) }),
      },
      response: responseMappingOf(stub.response),
    };
  }

  /** `undefined` when nothing placed it yet: the caller then falls back on its base. */
  placed(name: string): unknown {
    return this.placedBodies.get(name);
  }

  /**
   * Replaces a mapping of the same name: two mappings of equal priority on one pattern would let insertion order decide.
   * WireMock keeps the rank of a mapping it edits, so one that must become the last posed is removed and posted again,
   * under its id: the calls it served stay recorded under it.
   */
  // One after the other: two replacements of a name would both remove it and post its id twice, and ranks follow the calls.
  private place(name: string, mapping: object, keepsPlace: boolean): Promise<void> {
    const placing = this.lastPlacing.then(() => this.replaceMapping(name, mapping, keepsPlace));
    this.lastPlacing = placing.catch(() => undefined);
    return placing;
  }

  private async replaceMapping(name: string, mapping: object, keepsPlace: boolean): Promise<void> {
    const placedId = this.placedIds.get(name);

    if (placedId !== undefined) {
      try {
        if (keepsPlace) {
          await this.client.putJson(`/__admin/mappings/${placedId}`, mapping);
          return;
        }
        await this.client.deleteJson(`/__admin/mappings/${placedId}`);
      } catch {
        // The project may have reset its mocks behind our back: placing it again beats failing on admin detail.
        this.placedIds.delete(name);
      }
    }

    const created = await this.client.postJson<{ id?: string }>('/__admin/mappings', placedId === undefined ? mapping : { ...mapping, id: placedId });
    if (created?.id !== undefined) this.placedIds.set(name, created.id);
  }

  journal(stub: string): JournalObservable<RecordedRequest> {
    return new StubJournal(`http:${stub}`, () => this.recorded(stub));
  }

  /** To call when the project reloads its mocks: WireMock gives them new ids, only the name survives. */
  forget(): void {
    this.placedStubs.clear();
    this.ids.clear();
    this.placedIds.clear();
    this.placedBodies.clear();
    this.placedFiles.clear();
  }

  /**
   * Removes only the mocks a scenario placed. The resolved baseline ids are forgotten too: a suite reloading its
   * mappings between scenarios gives them new ids, and a stale one would read an empty journal.
   */
  async resetPlaced(): Promise<void> {
    for (const id of this.placedIds.values()) {
      try {
        await this.client.deleteJson(`/__admin/mappings/${id}`);
      } catch {
        // Already removed elsewhere.
      }
    }

    this.placedIds.clear();
    this.placedBodies.clear();
    this.placedFiles.clear();
    this.ids.clear();
    const usedStates = [...this.placedStubs.values()].some((stub) => stub.after !== undefined);
    this.placedStubs.clear();
    if (usedStates) await this.client.postJson('/__admin/scenarios/reset', {});
  }

  private async forgetScenario(): Promise<void> {
    await this.resetPlaced();
    // Every reading scans the whole journal: kept across scenarios, it would make each one slower than the last.
    await this.forgetCalls();
  }

  async forgetCalls(): Promise<void> {
    await this.client.deleteJson('/__admin/requests');
    this.pending = undefined;
  }

  private recordedOf(entry: JournalEntry): RecordedRequest {
    const file = entry.stubMapping?.name === undefined ? undefined : this.placedFiles.get(entry.stubMapping.name);
    return file === undefined ? toRecorded(entry) : toRecorded({ ...entry, response: { ...entry.response, body: undefined } }, file);
  }

  private async idOf(stub: string): Promise<string> {
    const known = this.ids.get(stub);
    if (known !== undefined) return known;

    const { mappings = [] } = await this.client.getJson<{ mappings?: Stub[] }>('/__admin/mappings');
    const found = mappings.find((mapping) => mapping.name === stub);

    if (found?.id === undefined) throw unknownStub(stub, mappings);

    this.ids.set(stub, found.id);
    return found.id;
  }
}

class StubJournal extends JournalObservable<RecordedRequest> {
  readonly semanticFamily = 'call' as const;

  /** For the cross-cutting views: this leaves the system. */
  readonly kind = 'RequestSent';

  constructor(
    readonly name: string,
    private readonly read: () => Promise<RecordedRequest[]>,
  ) {
    super();
  }

  protected entries(): Promise<readonly RecordedRequest[]> {
    return this.read();
  }
}

interface JournalEntry {
  readonly request?: { readonly url?: string; readonly method?: string; readonly body?: unknown; readonly headers?: Readonly<Record<string, string>> };
  readonly response?: { readonly status?: number; readonly body?: unknown; readonly headers?: Readonly<Record<string, string>> };
  readonly stubMapping?: { readonly id?: string; readonly name?: string };
  readonly wasMatched?: boolean;
}

/** A journal entry, projected to what a scenario reads: the request, and the served response. */
function toRecorded(entry: JournalEntry, responseFile?: ServedFileFacts): RecordedRequest {
  const host = headerOf(entry.request?.headers, 'host');
  const contentType = headerOf(entry.request?.headers, 'content-type');
  const responseContentType = headerOf(entry.response?.headers, 'content-type');
  const servedBy = entry.stubMapping?.id === undefined ? undefined : { id: entry.stubMapping.id, ...(entry.stubMapping.name === undefined ? {} : { name: entry.stubMapping.name }) };
  return recordedRequest({
    url: entry.request?.url ?? '',
    method: entry.request?.method ?? '',
    bodyText: bodyOf(entry.request?.body),
    ...(entry.request?.headers === undefined ? {} : { headers: entry.request.headers }),
    ...(contentType === undefined ? {} : { contentType }),
    ...(host === undefined ? {} : { host }),
    ...(entry.wasMatched === undefined ? {} : { matched: entry.wasMatched }),
    ...(servedBy === undefined ? {} : { servedBy }),
    ...(entry.response?.status === undefined ? {} : { responseStatus: entry.response.status }),
    ...(entry.response?.body === undefined || entry.response.body === null
      ? {}
      : { responseBodyText: bodyOf(entry.response.body), ...(responseContentType === undefined ? {} : { responseContentType }) }),
    ...(responseFile === undefined ? {} : { responseFile }),
  });
}

// HTTP header names are case-insensitive, and the journal keeps them as the client wrote them.
// A mock given no body answers none: an invented `{}` would hide a 404 and a 503 behind the same body.
function responseMappingOf(response: StubDefinition['response']): object {
  if (response.file !== undefined) {
    return { status: response.status, headers: { 'Content-Type': response.file.contentType }, base64Body: Buffer.from(response.file.bytes).toString('base64') };
  }
  if (response.body === undefined) return { status: response.status };
  return { status: response.status, headers: { 'Content-Type': 'application/json' }, jsonBody: response.body };
}

function headerOf(headers: Readonly<Record<string, string>> | undefined, name: string): string | undefined {
  const found = Object.keys(headers ?? {}).find((key) => key.toLowerCase() === name);
  return found === undefined ? undefined : headers?.[found];
}

interface Stub {
  readonly id?: string;
  readonly name?: string;
}

type BodyPattern =
  | { matchesJsonPath: string }
  | { equalToJson: Record<string, unknown>; ignoreArrayOrder: true };

function bodyPatterns(body: {
  matches?: readonly Record<string, unknown>[];
  equals?: Record<string, unknown>;
}): BodyPattern[] {
  const patterns: BodyPattern[] = [];

  // `matchesJsonPath` handles a field's scalar equality, not "the body is `{ skus: [sku] }`".
  if (body.equals !== undefined) {
    patterns.push({ equalToJson: body.equals, ignoreArrayOrder: true });
  }

  for (const motif of body.matches ?? []) patterns.push({ matchesJsonPath: matchesJsonPath(motif) });

  return patterns;
}

function equalTo(values: Readonly<Record<string, string>>): Record<string, { equalTo: string }> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, { equalTo: value }]),
  );
}

/** WireMock returns a JSON body already parsed; back to text. */
function bodyOf(body: unknown): string {
  if (typeof body === 'string') return body;

  return body === undefined || body === null ? '' : JSON.stringify(body);
}

/** An accepted call of this mock is the write the follower waits for: same route, at least the values and the body it names. */
function writeBringsIn(write: StubDefinition, follower: StubDefinition): boolean {
  return acceptsAwaitedWrite(write, follower) && Object.entries(follower.after!.write.where ?? {}).every(([name, value]) => write.where?.[name] === value);
}

function acceptsAwaitedWrite(write: StubDefinition, follower: StubDefinition): boolean {
  const awaited = follower.after?.write;
  if (awaited === undefined || write.after !== undefined) return false;
  if (write.response.status < 200 || write.response.status >= 300) return false;
  return sameRoute(write, awaited) && mayServeBody(write.match.body, awaited.match.body);
}

function sameRoute(mock: { readonly match: StubDefinition['match'] }, other: { readonly match: StubDefinition['match'] }): boolean {
  return mock.match.method.toUpperCase() === other.match.method.toUpperCase() && mock.match.path === other.match.path;
}

// A WireMock state moves on every call its mapping serves, whatever its body: a mapping asking for another body than
// the awaited one must not move it. One filtering no body does, as it may well serve the awaited write.
function mayServeBody(asked: StubDefinition['match']['body'], awaited: StubDefinition['match']['body']): boolean {
  const conditions = conditionsOf(asked);
  return conditions.length === 0 || conditionsOf(awaited).every((needed) => conditions.some((condition) => holdsFields(condition, needed)));
}

function conditionsOf(body: StubDefinition['match']['body']): readonly unknown[] {
  return [...(body?.equals === undefined ? [] : [body.equals]), ...(body?.matches ?? [])];
}

function holdsFields(condition: unknown, needed: unknown): boolean {
  if (typeof needed !== 'object' || needed === null || Array.isArray(needed)) return isDeepStrictEqual(condition, needed);
  if (typeof condition !== 'object' || condition === null) return false;
  return Object.entries(needed).every(([field, value]) => holdsFields((condition as Record<string, unknown>)[field], value));
}

function ruleRefused(stub: string): Error {
  return new Error(
    `${stub}: the WireMock server cannot compute an answer from a write it received. Give after() a fixed answer under WireMock, or play the scenario in the browser.`,
  );
}

function oneStatePerWrite(stub: string): Error {
  return new Error(`${stub}: under WireMock, an accepted write brings in one answer only, and two wait for it here.`);
}

function unknownStub(stub: string, mappings: readonly Stub[]): Error {
  const known = mappings
    .map((mapping) => mapping.name)
    .filter((name): name is string => name !== undefined);

  return new Error(
    `No mock named "${stub}". Loaded mocks: ${known.join(' · ') || 'none'}. ` +
      'The name is the one the project gives its stub mapping, not the identifier WireMock assigns to it.',
  );
}
