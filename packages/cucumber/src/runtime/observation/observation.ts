import { type Observable, type OutageStub } from '@semantic-cucumber/system';
import { OpenedPageScreen } from '../fact-checks/opened-page-screen';
import { isKeptByTheBrowser } from '../fact-checks/kept-by-the-browser';
import { movedLeavesBesides } from '../fact-checks/neighbour-facets';
import { descendantsOf, hasMoved, isChannelNotObserved, isComposite, outageStubs, readsWatchedSource, sourceOf, stubbedCommands, stubbedQueries } from '@semantic-cucumber/system/internal';
import type { ReceivedMessage } from '../systems/event-transport';
import type { WatchCost } from './watch-cost';
import type { OutageMet } from '../../model/facts/run/observed-run';
import { fingerprintOf, holeDeltaOf, SentinelFingerprints } from './sentinel-fingerprints';

const NOT_OBSERVED = Symbol('not observed');

interface FollowedOutage {
  readonly operation: AnyObservable;
  readonly system: string;
  readonly whole: boolean;
  readonly serves?: (call: unknown) => boolean;
}

export type AnyObservable = Observable<unknown, unknown>;

export interface Movement {
  readonly system: AnyObservable;
  readonly delta: unknown;
}

/** A stub the act called, with the kind its operation declares. */
export interface ConsumedMovement extends Movement {
  readonly kind: 'query' | 'command';
}

/**
 * The measuring window is the `When` group, not the act: a mark is taken on entering a run of action steps and the
 * following `Then` measure from it. `When A · Then X · When B · Then Y` is a sequence of arcs: `Then Y` does not see
 * again what `When A` produced and `Then X` asserted.
 *
 * Better than per-act measuring: a `When` running the same action five times gives one delta, where per-run slicing
 * would show only the last. And attribution stays honest: one act in the scenario owns the effect; several, nothing is
 * claimed. Attaching to the last act was a bet that could fail silently.
 *
 * Non-negotiable: the mark is taken after the `Given`. An email sent by a setup step is the effect of no act.
 */
export class ScenarioObservation {
  private watched: readonly AnyObservable[] = [];
  private marks = new Map<AnyObservable, unknown>();
  readonly openedPage = new OpenedPageScreen();
  private consulted = new Set<AnyObservable>();
  private movements: Movement[] = [];

  /**
   * The mirror of `movements`: what a phrase looked at, with the delta it saw, to show its payload. Per scenario, not
   * per group: the report speaks of the whole scenario.
   */
  private served = new Map<AnyObservable, unknown>();

  /** Told of every read, with what it returned — how the replay learns what a step looked at. */
  private readonly readListeners: ((system: AnyObservable, result: unknown) => void)[] = [];

  private readonly sentinels = new SentinelFingerprints();

  /**
   * The seed window: what the scenario's `Given` leaves in a watched state.
   *
   * `seedStates` are ALL watched states, not just the fingerprintable `sentinels`:
   * the seed diff reads rows via `mark`/`since` (a full read at the window's edges),
   * which needs no cheap change signal — a Mongo collection, which has no fingerprint,
   * seeds an input just as well as a SQL table. Coupling the seed to `sentinels` was
   * a bug: a Mongo cache seeded by a `Given` showed no input payload at all.
   *
   * `seedBaseline` holds each state's rows before the first `Given`; `seededDeltas`
   * the diff taken at the first act — the window's end. Shown as an input payload:
   * the precondition the scenario builds, the mirror of the effects it produces.
   */
  private seedStates: readonly AnyObservable[] = [];
  private seedBaseline = new Map<AnyObservable, unknown>();
  private seededDeltas = new Map<AnyObservable, unknown>();

  /**
   * The consumed-query window: what the app READ during the `When` block.
   *
   * The input mirror of the seed window, but the payload is a query's response,
   * not a seeded row. `consumedBaseline` marks each stubbed query at the act's
   * entry; `consumedDeltas` the diff read at the last step — what the application
   * actually consumed while it acted. Shown beside the seeded state.
   */
  private consumedBaseline = new Map<AnyObservable, unknown>();
  private consumedDeltas = new Map<AnyObservable, unknown>();
  /** Stubbed commands, marked and re-read like the queries: to tell one never called, and keep its answer. */
  private stubbedCommands = new Set<AnyObservable>();
  /** Each stubbed query marked at the step after the one that stubbed it, to see a `Given` read it. */
  private stubMarks = new Map<AnyObservable, unknown>();
  private calledBeforeAct = new Set<AnyObservable>();
  /** Stubs whose re-read failed: whether the act called them is unknown, so they are not named uncalled. */
  private unreadable = new Set<AnyObservable>();
  /**
   * The operations a whole system down answers with an error, by that system (d27). Measured like the stubs, never
   * named uncalled one by one: the act calls only what it needs of a system down.
   */
  private outages: FollowedOutage[] = [];

  /**
   * Every name a phrase consulted this scenario — the table AND its facets.
   *
   * A sentinel is a table (`db:shipping.shipment`), a phrase asserts a facet
   * (`db:shipping.shipment.created`). Kept for the whole scenario so a facet
   * asserted in any arc covers its table's write; `consulted` is cleared per group.
   */
  private consultedNames = new Set<string>();

  /**
   * Read at each `AfterStep`, before the project's `After` hooks: Cucumber runs `After` hooks in reverse, so a project
   * hook resetting a system (WireMock emptying its request journal) runs before ours. The last reading holds the state
   * right after the last step, before the cleanup.
   */
  private openGroup: Movement[] = [];

  /**
   * The composite covering each watched descendant: one mark per observable however many paths lead to it. A covered
   * leaf is not marked on its own; its part is read in its composite's delta.
   */
  private owner = new Map<AnyObservable, AnyObservable>();

  /** Injected, outside any observed system, so in no delta: kept apart for the « event received » box to show it. */
  private receivedEventsBuffer: ReceivedMessage[] = [];
  /**
   * What tells the reaction to an event from the act before it: each `When` step marks the stubs at its
   * entry; the step an event arrives in opens the reaction. A stub called before that step, and not since, belongs to
   * the act before: a scenario that opens a page, then hears a push, does not lend the page's partners to the reaction.
   */
  private stepStubMarks = new Map<AnyObservable, unknown>();
  private calledBeforeStep = new Set<string>();
  private eventsBeforeStep = 0;
  private reactionOpen = false;
  private calledBeforeTheEvent = new Set<string>();
  private calledByTheReaction = new Set<string>();
  /** What reading the watched states costs, kept over the whole run — never reset between scenarios. */
  private watchCost?: WatchCost;
  private unknownTypesOf: (system: AnyObservable) => readonly string[] = () => [];

  watch(observables: readonly AnyObservable[]): void {
    this.watched = [...new Set(observables)];

    this.owner = new Map();
    for (const observable of this.watched) {
      for (const descendant of descendantsOf(observable)) this.owner.set(descendant, observable);
    }
  }

  get idle(): boolean {
    return this.watched.length === 0;
  }

  /** Names the parameter types a system's phrases use and nobody defined, for the unwatched error. */
  explainUnwatched(unknownTypesOf: (system: AnyObservable) => readonly string[]): void {
    this.unknownTypesOf = unknownTypesOf;
  }

  /** Times every read of a watched state from now on, for the end-of-run notice on its cost. */
  meterWatchWith(cost: WatchCost): void {
    this.watchCost = cost;
    this.sentinels.meterWith(cost);
  }

  onRead(listener: (system: AnyObservable, result: unknown) => void): void {
    this.readListeners.push(listener);
  }

  /** A read the phrase does by itself (`.holdsIn` on a system): no delta; a state read as it stands counts as checked. */
  noteRead(system: AnyObservable, result?: unknown, checked = false): void {
    if (checked) this.consult(system);
    for (const listener of this.readListeners) listener(system, result);
  }

  /** Called on the transition to a run of action steps, never at each step: two consecutive `When` are one arc. */
  async enterActionGroup(): Promise<void> {
    await this.closeGroup();

    // Only roots are marked: marking descendants too would measure them twice, at two slightly different instants.
    for (const system of this.watched) {
      if (!this.owner.has(system)) this.marks.set(system, await system.mark());
    }
    this.openedPage.begin(this.marks);
  }

  /**
   * Computed on read, not frozen at the group's end: a message consumer works after the `When` returns and the `Then`
   * wait in a loop. The mark does not move, so asking again measures from the same point and waiting makes sense.
   */
  async delta<D>(system: AnyObservable): Promise<D> {
    this.consult(system);

    const result = await this.measureConsulted(system);
    // Rewritten on each re-read (a waiting `Then` asks again): the last one seen holds.
    this.served.set(system, result);
    for (const listener of this.readListeners) listener(system, result);

    return result as D;
  }

  /**
   * The other facets of a facet's table that moved during the group, read without consulting them: a
   * phrase that fails on its facet is told what its neighbours saw, and the end-of-scenario notice stays.
   */
  async movedNeighbours(system: AnyObservable): Promise<{ readonly name: string; readonly delta: unknown }[]> {
    const owner = this.owner.get(system);
    if (owner === undefined || !this.marks.has(owner)) return [];
    return movedLeavesBesides(await owner.since(this.marks.get(owner)), system.name);
  }

  /** Its own delta, or its part in a composite's. */
  private async measureConsulted(system: AnyObservable): Promise<unknown> {
    // `has`, not the value: a key the browser does not keep yet is marked undefined.
    if (this.marks.has(system)) return system.since(this.openedPage.markOf(system));

    // The parent is read without being marked consulted: looking at a leaf is not looking at the whole, and the
    // findings must keep reporting the other leaves.
    const owner = this.owner.get(system);
    if (owner === undefined) throw this.notMarked(system);

    return this.partOf(owner, system.name);
  }

  /**
   * Consults the descendants too: otherwise a `Then` asserting the whole (« inventory is never called ») would leave each
   * leaf reported one by one, for an effect the phrase had just measured.
   */
  private consult(system: AnyObservable): void {
    this.consulted.add(system);
    this.consultedNames.add(system.name);
    for (const descendant of descendantsOf(system)) {
      this.consulted.add(descendant);
      this.consultedNames.add(descendant.name);
    }
    // A derived slice is its source decoded: reading it measures the source.
    const source = sourceOf(system);
    if (source !== undefined) this.consult(source);
  }

  private async partOf(owner: AnyObservable, name: string): Promise<unknown> {
    if (!this.marks.has(owner)) {
      const grandParent = this.owner.get(owner);
      if (grandParent === undefined) throw this.notMarked(owner);

      const part = await this.partOf(grandParent, owner.name);
      return isComposite(part) ? part.byLeaf[name] : undefined;
    }

    const delta = await owner.since(this.marks.get(owner));
    return isComposite(delta) ? delta.byLeaf[name] : undefined;
  }

  /** Keeps what nobody consulted, computed now since the next group's mark erases the point of comparison. */
  async closeGroup(): Promise<void> {
    this.movements.push(...(await this.measure()));
    this.openGroup = [];
    this.marks.clear();
    this.consulted.clear();
  }

  /**
   * Called at each `AfterStep`, without closing: marks stay so a later `Then` can still consult. Only the last reading
   * counts, taken before any project `After` can erase the trace.
   */
  async snapshotOpenGroup(): Promise<void> {
    if (this.marks.size === 0) return;
    this.openGroup = await this.measure();
  }

  /**
   * A composite reports only the leaves nobody looked at: otherwise an effect asserted by the neighbouring phrase
   * would be reported unmeasured, a false accusation in a diagnostic only worth anything if it can be believed.
   */
  private async measure(): Promise<Movement[]> {
    const found: Movement[] = [];
    for (const [system, mark] of this.marks) {
      // A read (a query whose answer the app consumes) is a dependency shown as input, never an effect. Still watched
      // so `none()` can assert it; without this skip, a GET also showed as « observed · not asserted » on the output.
      if (isRead(system)) continue;
      // A derived slice and its watched source are one movement: denouncing both named the same mail twice.
      if (readsWatchedSource(system, (observable) => this.marks.has(observable) || this.owner.has(observable))) continue;

      const delta = await system.since(mark).catch((error: unknown) => {
        // A channel nobody listened to: a phrase that reads it fails on the cause, the silent effects leave it out.
        if (isChannelNotObserved(error)) return NOT_OBSERVED;
        throw error;
      });
      if (delta === NOT_OBSERVED) continue;

      if (isComposite(delta)) {
        // Unconsulted and moved: an empty leaf is the effect of nothing, and would drown the real finding.
        const reported = [...this.unconsultedLeaves(system)].filter((name) =>
          hasMoved(delta.byLeaf[name]),
        );
        if (reported.length === 0) continue;

        const names = new Set(reported);
        found.push({
          system: restrict(system, names),
          delta: { byLeaf: Object.fromEntries(reported.map((name) => [name, delta.byLeaf[name]])) },
        });
        continue;
      }

      if (this.consulted.has(system)) continue;

      found.push({ system, delta });
    }

    return found;
  }

  /**
   * Coarse on purpose: it names the system, not the entry, since naming the entry would need the observer to return
   * what it recognised and risk a false accusation.
   */
  unconsulted(moved: (delta: unknown) => boolean = hasMoved): Movement[] {
    return [...this.movements, ...this.openGroup].filter((movement) => moved(movement.delta));
  }

  /** The mirror of `unconsulted`, for the black box. Only what moved: an assertion of absence has no payload. */
  observed(moved: (delta: unknown) => boolean = hasMoved): Movement[] {
    return [...this.served]
      .map(([system, delta]) => ({ system, delta }))
      .filter((movement) => moved(movement.delta));
  }

  /**
   * The queries and commands the scenario stubbed that the act never called: the scenario
   * believes in a dependency that is not one, or prepares a path the act does not take. Left out: a query a `Given`
   * already called (marked by `markNewStubs`), and one whose absence a phrase asserted — there the stub
   * is the proof of the non-dependency.
   */
  uncalledStubs(moved: (delta: unknown) => boolean = hasMoved): string[] {
    return [...this.consumedDeltas]
      .filter(
        ([query, delta]) =>
          !moved(delta) &&
          !this.calledBeforeAct.has(query) &&
          !this.unreadable.has(query) &&
          !this.consultedNames.has(query.name) &&
          !this.isDown(query),
      )
      .map(([query]) => query.name);
  }

  /** The systems a phrase measured and saw unchanged — an absence asserted, which `observed` drops. */
  measuredUnchanged(moved: (delta: unknown) => boolean = hasMoved): string[] {
    return [...this.served].filter(([, delta]) => !moved(delta)).map(([system]) => system.name);
  }

  /**
   * Watch these state systems cheaply, for untested writes — a fingerprint sentinel.
   *
   * Only those that can fingerprint: without a cheap change signal, watching a table
   * every scenario would be a full scan, which is exactly what this avoids. The rest
   * stay observable only when a phrase names them.
   */
  watchForHoles(states: readonly AnyObservable[], presentStates: readonly AnyObservable[] = []): void {
    // The seed reads rows and needs no fingerprint, so every state feeds it; sentinels need a cheap one.
    this.seedStates = states;
    this.sentinels.watch([...states.filter((state) => typeof fingerprintOf(state) === 'function'), ...presentStates]);
  }

  /** Fingerprint the sentinels once, after the Given, before the acts — the baseline. */
  async baselineSentinels(): Promise<void> {
    await this.sentinels.baseline();
  }

  /** What the browser kept as the When found it starts from what the write of the library left, for a `.changedIn` too. */
  async excludeLibraryWrite(write: () => Promise<void>): Promise<void> {
    const untouched: AnyObservable[] = [];
    for (const [system, mark] of this.marks) if (isKeptByTheBrowser(system) && (await system.since(mark as string)) === undefined) untouched.push(system);
    await this.sentinels.excludeLibraryWrite(write);
    for (const system of untouched) this.marks.set(system, await system.mark());
  }

  /**
   * Mark each watched state's rows before the first `Given` — the seed window's start.
   *
   * Taken after the project's setup (its `Before` hooks) and before the scenario's
   * own `Given`, so the diff that follows isolates what THIS scenario seeds from the
   * ambient fixture. Reads the declared slice, scoped by design, not the whole table.
   */
  async baselineSeed(): Promise<void> {
    for (const state of this.seedStates) this.seedBaseline.set(state, await this.timed(state, () => state.mark()));
  }

  /**
   * Diff each seeded state at the first act — the seed window's end.
   *
   * A state the `Given` did not touch yields an empty delta, hence no input: the
   * scenario seeded nothing there. Called once, at the Given→act transition.
   */
  async captureSeeded(): Promise<void> {
    for (const [sentinel, mark] of this.seedBaseline) this.seededDeltas.set(sentinel, await this.timed(sentinel, () => sentinel.since(mark)));
  }

  /** The seeded input state, one movement per state the `Given` actually filled. */
  seededInputs(moved: (delta: unknown) => boolean = hasMoved): Movement[] {
    return [...this.seededDeltas]
      .map(([system, delta]) => ({ system, delta }))
      .filter((movement) => moved(movement.delta));
  }

  /**
   * Mark each stubbed query at the act's entry — the consumed window's start.
   *
   * The stubs are set up by the `Given`; the app reads them while it acts. Marking
   * here, at the first `When`, isolates what the act consumes from anything the
   * setup itself may have read. Called once, at the Given→act transition, like the
   * seed baseline it mirrors. Returns the queries marked: the act depends on each of them.
   */
  async baselineConsumed(): Promise<readonly AnyObservable[]> {
    const queries = stubbedQueries();
    const commands = stubbedCommands();
    for (const command of commands) this.stubbedCommands.add(command);
    for (const outage of outageStubs()) this.noteOutage(outage);
    for (const query of new Set([...queries, ...commands, ...this.outages.map((outage) => outage.operation)])) {
      const stubMark = this.stubMarks.get(query);
      if (stubMark !== undefined && hasMoved(await query.since(stubMark))) this.calledBeforeAct.add(query);
      this.consumedBaseline.set(query, await query.mark());
    }
    return queries;
  }

  /**
   * Marks the queries stubbed since the previous step. A `Given` that needs a stub (a socket opened under
   * an authenticated actor) uses it before the act: that stub is not one the scenario posed for nothing.
   * The journal is not cleared between scenarios, so only a mark taken after the stub tells this scenario's calls.
   */
  async markNewStubs(): Promise<void> {
    for (const query of [...stubbedQueries(), ...stubbedCommands(), ...outageStubs().map((outage) => outage.operation)]) {
      if (!this.stubMarks.has(query)) this.stubMarks.set(query, await query.mark());
    }
  }

  /**
   * Re-diff each stubbed query — called at each `AfterStep`, the last wins.
   *
   * Non-destructive like the sentinel snapshot, and before any project `After` that
   * resets a stub would erase the trace. A query's response journal only grows, so
   * re-reading from the same mark always yields what the act consumed by the end.
   */
  async snapshotConsumed(): Promise<void> {
    if (this.consumedBaseline.size === 0) return;
    for (const [query, mark] of this.consumedBaseline) this.consumedDeltas.set(query, await query.since(mark));
  }

  /**
   * Re-reads, after a grace delay, the stubs still at zero calls: a service that calls its partner from a
   * consumer does it after the last step, and the call would fall into the next scenario's window.
   * Only scenarios with such a stub wait; a re-read only adds calls, it never removes one.
   */
  async rereadUncalled(graceMs: number, wait: (ms: number) => Promise<void> = sleep): Promise<void> {
    const metSystems = new Set(this.outagesMet().filter((outage) => outage.met.length > 0).map((outage) => outage.system));
    const metWhole = (query: AnyObservable): boolean => this.outages.some((outage) => outage.operation === query && outage.whole && metSystems.has(outage.system));
    // An outage the act called only for other params may still be met by a call that comes late.
    const notCalledYet = (query: AnyObservable, delta: unknown): boolean => !hasMoved(delta) || this.missesAnOutageOf(query, delta);
    const uncalled = [...this.consumedDeltas].filter(([query, delta]) => notCalledYet(query, delta) && !this.calledBeforeAct.has(query) && !metWhole(query));
    if (uncalled.length === 0) return;

    await wait(graceMs);
    for (const [query, firstRead] of uncalled) {
      const mark = this.consumedBaseline.get(query);
      if (mark === undefined) continue;
      // A project `After` may have reset the stub server before ours: the call may have come and been wiped. A first
      // read that saw calls still stands, a re-read only adding to it.
      const delta = await query.since(mark).catch(() => undefined);
      if (delta === undefined) {
        if (!hasMoved(firstRead)) this.unreadable.add(query);
      } else if (hasMoved(delta)) this.consumedDeltas.set(query, delta);
    }
  }

  /**
   * The consumed input, one movement per stub the act actually called. A command's answer is kept like a query's:
   * the report shows it only where the scenario reads it, a command it puts down or answers.
   */
  consumedInputs(moved: (delta: unknown) => boolean = hasMoved): ConsumedMovement[] {
    return [...this.consumedDeltas]
      .map(([system, delta]): ConsumedMovement => ({ system, delta, kind: this.stubbedCommands.has(system) ? 'command' : 'query' }))
      .filter((movement) => moved(movement.delta));
  }

  outagesMet(moved: (delta: unknown) => boolean = hasMoved): OutageMet[] {
    const bySystem = new Map<string, { met: string[]; whole: boolean; missedAlone: string[]; unknown: boolean }>();
    for (const outage of this.outages) {
      const told = bySystem.get(outage.system) ?? { met: [], whole: false, missedAlone: [], unknown: false };
      const name = outage.operation.name;
      const met = this.metBy(outage, moved);
      if (met && !told.met.includes(name)) told.met.push(name);
      if (outage.whole) told.whole = true;
      else if (!met) told.missedAlone.push(name);
      if (this.unreadable.has(outage.operation)) told.unknown = true;
      bySystem.set(outage.system, told);
    }
    return [...bySystem].map(([system, { met, whole, missedAlone, unknown }]) => {
      if (unknown) return { system, met, unknown: true as const };
      const missed = [...(whole && met.length === 0 ? [system] : []), ...missedAlone];
      return { system, met, ...(missed.length === 0 ? {} : { missed }) };
    });
  }

  /** Met only by a call the outage served: a call of the route for other params was answered by another stub. */
  private metBy(outage: FollowedOutage, moved: (delta: unknown) => boolean = hasMoved): boolean {
    const delta = this.consumedDeltas.get(outage.operation);
    if (delta === undefined || !moved(delta)) return false;
    return outage.serves === undefined || (Array.isArray(delta) && delta.some((call) => outage.serves!(call)));
  }

  private missesAnOutageOf(query: AnyObservable, delta: unknown): boolean {
    return hasMoved(delta) && this.outages.some((outage) => outage.operation === query && !this.metBy(outage));
  }

  private isDown(query: AnyObservable): boolean {
    return this.outages.some((outage) => outage.operation === query);
  }

  // The error a system down places replaces a success mocked before on the same operation: it is followed as down.
  private noteOutage(outage: OutageStub): void {
    this.outages.push({ operation: outage.operation, system: outage.system, whole: outage.whole, ...(outage.serves === undefined ? {} : { serves: outage.serves }) });
    if (outage.kind === 'command') this.stubbedCommands.add(outage.operation);
  }

  /** At the entry of each `When` step, after the act's baseline: the stubs already called, and a mark on each. */
  async markActStep(): Promise<void> {
    await this.snapshotReaction();
    this.reactionOpen = false;
    this.eventsBeforeStep = this.receivedEventsBuffer.length;
    this.calledBeforeStep.clear();
    this.stepStubMarks.clear();
    for (const [query, actMark] of this.consumedBaseline) {
      const delta = await query.since(actMark).catch(() => undefined);
      if (delta !== undefined && hasMoved(delta)) this.calledBeforeStep.add(query.name);
      this.stepStubMarks.set(query, await query.mark());
    }
  }

  /** Re-reads the stubs once an event arrived in the current `When` step — at each `AfterStep`, and after the grace re-read. */
  async snapshotReaction(): Promise<void> {
    if (!this.reactionOpen && this.receivedEventsBuffer.length === this.eventsBeforeStep) return;
    if (!this.reactionOpen) for (const name of this.calledBeforeStep) this.calledBeforeTheEvent.add(name);
    this.reactionOpen = true;
    for (const [query, mark] of this.stepStubMarks) {
      if (this.calledByTheReaction.has(query.name)) continue;
      const delta = await query.since(mark).catch(() => undefined);
      if (delta !== undefined && hasMoved(delta)) this.calledByTheReaction.add(query.name);
    }
  }

  /** The stubs called before the event arrived and not by its reaction; none to say when no event arrived. */
  stubsOfTheActBefore(): readonly string[] | undefined {
    if (this.receivedEventsBuffer.length === 0) return undefined;
    return [...this.calledBeforeTheEvent].filter((name) => !this.calledByTheReaction.has(name));
  }

  recordReceivedEvent(received: ReceivedMessage): void {
    this.receivedEventsBuffer.push(received);
  }

  receivedEvents(): readonly ReceivedMessage[] {
    return this.receivedEventsBuffer;
  }

  /**
   * Re-fingerprint the sentinels — called at each `AfterStep`, the last wins.
   *
   * Before any project `After` that resets the base, for the same reason the journal
   * snapshot is taken here: a cleanup would erase the trace before we read it.
   */
  async snapshotSentinels(): Promise<void> {
    await this.sentinels.snapshot();
  }

  /**
   * The untested writes: a sentinel that changed, and that no phrase covered.
   *
   * A phrase covers a table by asserting it or one of its facets: a table one of whose
   * facets a phrase names is watched whole, and reports its unread facets itself.
   * The payload is the current rows, read once, only for a real hole: a fingerprint
   * said it moved, the rows say what is there now.
   */
  async holes(): Promise<Movement[]> {
    const found: Movement[] = [];
    for (const { sentinel, before, after } of this.sentinels.moved()) {
      // Written by an act, asserted or not: the state earns its watch.
      this.watchCost?.written(sentinel);
      if (this.covered(sentinel)) continue;

      found.push({ system: sentinel, delta: await holeDeltaOf(sentinel, before, after) });
    }

    return found;
  }

  private timed<T>(state: AnyObservable, read: () => Promise<T>): Promise<T> {
    return this.watchCost === undefined ? read() : this.watchCost.time(state, read);
  }

  /**
   * Did a phrase assert this table, or one of its facets, anywhere in the scenario ? A slice is also covered by an
   * assertion on its whole table, which saw every row of it; a slice never covers its table.
   */
  private covered(sentinel: AnyObservable): boolean {
    if (this.assertedByName(sentinel.name)) return true;
    const slice = sentinel.storedTable;
    if (slice === undefined || !slice.sliced) return false;
    return this.seedStates.some((state) => {
      const table = state.storedTable;
      return table !== undefined && !table.sliced && table.database === slice.database && table.table === slice.table && this.assertedByName(state.name);
    });
  }

  private assertedByName(name: string): boolean {
    const facet = `${name}.`;
    for (const consulted of this.consultedNames) {
      if (consulted === name || consulted.startsWith(facet)) return true;
    }

    return false;
  }

  private unconsultedLeaves(composite: AnyObservable): ReadonlySet<string> {
    const unread = new Set<string>();
    for (const leaf of descendantsOf(composite)) {
      if (!this.consulted.has(leaf)) unread.add(leaf.name);
    }

    return unread;
  }

  private notMarked(system: AnyObservable): Error {
    return this.watched.includes(system)
      ? notMarked(system, this.watched)
      : notWatched(system, this.watched, this.unknownTypesOf(system));
  }

  reset(): void {
    this.watched = [];
    this.owner = new Map();
    this.marks.clear();
    this.openedPage.forget();
    this.consulted.clear();
    this.movements = [];
    this.openGroup = [];
    this.served.clear();
    this.sentinels.forget();
    this.seedStates = [];
    this.seedBaseline.clear();
    this.seededDeltas.clear();
    this.stepStubMarks.clear();
    this.calledBeforeStep.clear();
    this.eventsBeforeStep = 0;
    this.reactionOpen = false;
    this.calledBeforeTheEvent.clear();
    this.calledByTheReaction.clear();
    this.consumedBaseline.clear();
    this.consumedDeltas.clear();
    this.stubbedCommands.clear();
    this.stubMarks.clear();
    this.calledBeforeAct.clear();
    this.unreadable.clear();
    this.outages = [];
    this.consultedNames.clear();
    this.receivedEventsBuffer = [];
  }
}

/**
 * A query (`kind: 'ResponseReceived'`), as opposed to an outbound command (`'RequestSent'`): a dependency, never a
 * silent effect. `kind` lives on `Query`/`Operation`, not on `Observable`, hence the widening.
 */
function isRead(system: AnyObservable): boolean {
  return (system as { readonly kind?: unknown }).kind === 'ResponseReceived';
}


/** Narrowed to what it reports. */
function restrict(composite: AnyObservable, names: ReadonlySet<string>): AnyObservable {
  const restrictedTo = (composite as { restrictedTo?: (n: ReadonlySet<string>) => AnyObservable })
    .restrictedTo;

  return typeof restrictedTo === 'function' ? restrictedTo.call(composite, names) : composite;
}

function watchedNames(watched: readonly AnyObservable[]): string {
  return watched.map((s) => s.name).join(' · ') || 'none';
}

/** Watched at all depends on matching the phrase before the scenario — not on the order of steps. */
function notWatched(system: AnyObservable, watched: readonly AnyObservable[], unknownTypes: readonly string[]): Error {
  const cause =
    unknownTypes.length > 0
      ? `its phrase uses a parameter type the lib could not read (${[...new Set(unknownTypes)].map((name) => `{${name}}`).join(', ')}) — define it with defineParameterType`
      : `no phrase of this scenario was recognised as measuring it before the first step`;

  return new Error(
    `"${system.name}" was not watched in this scenario: ${cause}. Watched here: ${watchedNames(watched)}.`,
  );
}

function notMarked(system: AnyObservable, watched: readonly AnyObservable[]): Error {
  const watchedHere = watchedNames(watched);

  return new Error(
    `"${system.name}" has no mark in this scenario. An effect Then measures what ` +
      `a group of Whens produced — check that a When comes before the step, and that ` +
      `the step is declared with Then.Fact. Watched here: ${watchedHere}.`,
  );
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
