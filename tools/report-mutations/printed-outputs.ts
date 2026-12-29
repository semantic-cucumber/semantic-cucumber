import type { MessageKey } from '../../packages/cucumber/src/i18n/catalogs/en';
import { caseKindOf, countOf, firstLineSaying, lineSaying } from './printed-lines';

/** What a play printed besides the page: the end of the run, and `check` reading that run. */
export interface Printed {
  readonly runConsole: string;
  readonly check: string;
}

/** The scenarios an output names, each with what it names for it; `cut` when the output named only the first ones. */
export interface Listing {
  readonly named: ReadonlyMap<string, readonly string[]>;
  readonly cut: boolean;
}

export interface ScoreSaid {
  readonly coveredCases: number;
  readonly totalCases: number;
  readonly writtenCases: number;
  readonly notPlayedCases: number;
  readonly failedCases: number;
}

const NOTHING: Listing = { named: new Map(), cut: false };

/** The score the run console ends on; the gap to the cases written is said only when there is one. */
export function scoreInRunConsole(runConsole: string): ScoreSaid | undefined {
  const lines = runConsole.split('\n');
  const score = firstLineSaying(lines, 'run.summary.score');
  if (score === undefined) return undefined;
  const coveredCases = countOf(score.said['coveredCases']);
  const gap = writtenGapIn(lines);
  return {
    coveredCases,
    totalCases: countOf(score.said['totalCases']),
    writtenCases: gap?.written ?? coveredCases,
    notPlayedCases: gap?.notPlayed ?? 0,
    failedCases: gap?.failed ?? 0,
  };
}

/** `Written: 14. 2 were not played on postgres + rabbit, 1 is covered only by a scenario that failed.` */
function writtenGapIn(lines: readonly string[]): { readonly written: number; readonly notPlayed: number; readonly failed: number } | undefined {
  for (const line of lines) {
    const text = line.trim();
    const end = text.indexOf('. ');
    const head = end === -1 ? text : text.slice(0, end + 1);
    const written = lineSaying(head, 'run.summary.written');
    if (written === undefined) continue;
    const causes = end === -1 ? [] : text.slice(end + 2).replace(/\.$/, '').split(', ');
    const counted = (keys: readonly MessageKey[]) =>
      causes.reduce((total, cause) => {
        const said = keys.map((key) => lineSaying(uncapitalized(cause), key)).find((found) => found !== undefined);
        return total + (said === undefined ? 0 : countOf(said['count']));
      }, 0);
    return { written: countOf(written['count']), notPlayed: counted(['run.summary.notPlayed', 'run.summary.notPlayedHere', 'run.summary.notPlayedThroughWay']), failed: counted(['run.summary.failedOnly']) };
  }
  return undefined;
}

/** The scenarios the run console says stubbed a call never made; it names no stub, only the scenario. */
export function uncalledStubsInRunConsole(runConsole: string): Listing {
  return placesListing(runConsole, 'run.summary.uncalledStubs');
}

/** The scenarios the run console says called a query no stub answered; it names no operation, only the scenario. */
export function unmockedQueriesInRunConsole(runConsole: string): Listing {
  return placesListing(runConsole, 'run.summary.unmockedQueries');
}

/** The scenarios `check` says call a query no stub answers, each with the operations it names. */
export function unmockedQueriesInCheck(check: string): Listing {
  return checkBlock(check, 'check.lastRun.unmocked', 'check.lastRun.unmocked.remedy');
}

// By scenario on a front or without the report, by use case otherwise: then only the scenarios set apart are named.
const SCENARIOS_LEFT_UNCHECKED: readonly MessageKey[] = ['run.summary.unverifiedEffects', 'run.summary.checkedElsewhere', 'run.summary.severalUseCases'];

/** Whether the run console names that scenario among those that left an effect unchecked: a name may hold the comma that separates them. */
export function runConsoleNamesUnverifiedEffectsOf(runConsole: string, scenario: string): boolean {
  const lines = runConsole.split('\n');
  return SCENARIOS_LEFT_UNCHECKED.some((key) => {
    const found = firstLineSaying(lines, key);
    return found !== undefined && `, ${found.said['places'] ?? ''}, `.includes(`, ${scenario}, `);
  });
}

/** The scenarios the run console names as leaving an effect unchecked; it names no system, only the scenario. */
export function unverifiedEffectsInRunConsole(runConsole: string): Listing {
  return mergedListings(SCENARIOS_LEFT_UNCHECKED.map((key) => placesListing(runConsole, key)));
}

/** The use cases the run console says hold effects observed and never checked, each with those effects; the first use cases only. */
export function holesInRunConsole(runConsole: string): Listing {
  const lines = runConsole.split('\n');
  const title = firstLineSaying(lines, 'run.summary.unverifiedEffectsByUseCase');
  if (title === undefined) return NOTHING;
  const named = new Map<string, string[]>();
  for (const line of lines.slice(title.index + 1)) {
    if (lineSaying(line, 'run.summary.moreActions') !== undefined) return { named, cut: true };
    const [action, detail] = line.trim().split(/\s{3,}/);
    const row = detail === undefined ? undefined : lineSaying(detail, 'run.summary.unverifiedRow');
    if (action === undefined || row === undefined) break;
    named.set(action, (row['effects'] ?? '').split(', '));
  }
  return { named, cut: false };
}

function mergedListings(listings: readonly Listing[]): Listing {
  const named = new Map<string, string[]>();
  for (const listing of listings) for (const [scenario, names] of listing.named) named.set(scenario, [...(named.get(scenario) ?? []), ...names]);
  return { named, cut: listings.some((listing) => listing.cut) };
}

/** The actions the run console says miss cases, each with the kinds it misses; the first actions only. */
export function missingCasesInRunConsole(runConsole: string): Listing {
  const lines = runConsole.split('\n');
  const title = firstLineSaying(lines, 'run.summary.missingCases');
  if (title === undefined) return NOTHING;
  const named = new Map<string, string[]>();
  let cut = false;
  for (const line of lines.slice(title.index + 1)) {
    if (lineSaying(line, 'run.summary.moreActions') !== undefined) {
      cut = true;
      break;
    }
    const [action, detail] = line.trim().split(/\s{3,}/);
    const row = detail === undefined ? undefined : lineSaying(detail, 'run.summary.missingRow');
    if (action === undefined || row === undefined) break;
    named.set(action, (row['cases'] ?? '').split(', ').map((said) => withoutCode(said)).map((label) => caseKindOf(label) ?? label));
  }
  return { named, cut };
}

/** The console names a case with its HTTP code, `forbidden (403)`: the kind is read from the name alone. */
function withoutCode(said: string): string {
  return said.replace(/ \(\d{3}\)$/, '');
}

/** `check` repeats the last run only when it read one; an output that read none cannot vouch for anything. */
export function checkReadTheRun(check: string): boolean {
  const lines = check.split('\n');
  return (['check.lastRun.title', 'check.lastRun.clean', 'check.lastRun.cleanScoped'] as const).some((key) => firstLineSaying(lines, key) !== undefined);
}

/** The scenarios `check` says stub a call that never happens, each with the stubs it names. */
export function uncalledStubsInCheck(check: string): Listing {
  return checkBlock(check, 'check.lastRun.uncalled', 'check.lastRun.uncalled.remedy');
}

/** What `check` advises on the stubs never called: the arrow line closing their list. */
export function uncalledStubsRemedyInCheck(check: string): string | undefined {
  const lines = check.split('\n');
  const title = firstLineSaying(lines, 'check.lastRun.uncalled');
  if (title === undefined) return undefined;
  return lines.slice(title.index + 1).find((line) => line.trim().startsWith('→'))?.trim();
}

/** The scenarios `check` says change something no Then checks, each with what it names: by use case, the scenarios under each effect. */
export function unverifiedEffectsInCheck(check: string): Listing {
  return mergedListings([
    checkBlock(check, 'check.lastRun.unverified', 'check.lastRun.unverified.remedy'),
    holesInCheck(check),
    checkBlock(check, 'check.lastRun.checkedElsewhere', 'check.lastRun.unverified.remedy'),
    checkBlock(check, 'check.lastRun.severalUseCases', 'check.lastRun.unverified.remedy'),
  ]);
}

// Under each use case, an effect, then the scenarios that leave it one a line, deeper.
function holesInCheck(check: string): Listing {
  const lines = check.split('\n');
  const found = firstLineSaying(lines, 'check.lastRun.unverifiedByUseCase');
  if (found === undefined) return NOTHING;
  const named = new Map<string, string[]>();
  let cut = false;
  let effect: string | undefined;
  for (const line of lines.slice(found.index + 1)) {
    if (lineSaying(line, 'check.lastRun.unverified.remedy') !== undefined || line.trim() === '') break;
    if (lineSaying(line, 'analysis.others') !== undefined || lineSaying(line, 'run.summary.moreActions') !== undefined) cut = true;
    else if (line.startsWith('        ') && effect !== undefined) named.set(line.trim(), [...(named.get(line.trim()) ?? []), effect]);
    else if (line.startsWith('      ')) effect = line.trim();
    else effect = undefined;
  }
  return { named, cut };
}

function checkBlock(check: string, title: MessageKey, remedy: MessageKey): Listing {
  const lines = check.split('\n');
  const found = firstLineSaying(lines, title);
  if (found === undefined) return NOTHING;
  const named = new Map<string, string[]>();
  let cut = false;
  for (const line of lines.slice(found.index + 1)) {
    if (lineSaying(line, remedy) !== undefined || line.trim() === '') break;
    if (lineSaying(line, 'analysis.others') !== undefined) {
      cut = true;
      continue;
    }
    const [scenario, names] = line.trim().split(/\s{3,}/);
    if (scenario !== undefined) named.set(scenario, names === undefined ? [] : names.split(', '));
  }
  return { named, cut };
}

function placesListing(printed: string, key: MessageKey): Listing {
  const found = firstLineSaying(printed.split('\n'), key);
  if (found === undefined) return NOTHING;
  const places = (found.said['places'] ?? '').split(', ');
  const cut = places.at(-1) === '…';
  return { named: new Map(places.filter((place) => place !== '…').map((place) => [place, []])), cut };
}

function uncapitalized(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
