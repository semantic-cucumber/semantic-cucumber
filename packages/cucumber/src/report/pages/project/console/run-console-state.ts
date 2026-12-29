import type { NotStarted } from './run-client';
import { markedPayload, RUN_STREAM_MARKERS } from '../../../../support/run-stream';
import {
  runEndOf,
  runFailureOf,
  runStoppingOf,
  scenarioLineOf,
  type RunDone,
  type RunFailureShown,
  type RunWords,
  type ScenarioLine,
  type StreamedFailure,
  type StreamedScenario,
} from './run-console-view';
import type { ProgressPlan, RunProgressText } from './run-progress-view';
import { NO_PROGRESS, progressAfter, type PhaseStart, type ProgressBar, type ProgressEvent } from './run-progress-state';

/** What the run wrote in its console: a line of its output, or a scenario played. */
export type ConsoleEntry =
  { readonly kind: 'text'; readonly text: string } | { readonly kind: 'scenario'; readonly line: ScenarioLine; readonly index: number };

/** A failure said, with the last cause and the last log said, which the page keeps showing when a later failure has none. */
export interface ConsoleFailure {
  readonly said: RunFailureShown;
  readonly lastDiagnosis: NonNullable<RunFailureShown['diagnosis']> | null;
  readonly lastLogHref: string | null;
}

export type CopyButton = 'console' | 'failCommand' | 'down';

/** A copy button: saying the copy done, and the field it names (none: the one it was written with) and gives back after. */
export interface CopyState {
  readonly copied: boolean;
  readonly path: string | null;
  readonly restore: string | null;
}

/** What the page shows of the run since it loaded, for its guard: the run's words, beside the view it loaded with. */
export interface LiveShown {
  readonly status: string | null;
  readonly stop: string | null;
  readonly text: readonly string[];
  readonly lines: readonly ScenarioLine[];
  readonly failure: RunFailureShown | null;
  readonly copied: string | null;
  readonly progress: { readonly caption: string; readonly left: string } | null;
}

/** The console of a run on its project's page: the run followed, as the page shows it. Null texts: as loaded. */
export interface RunConsole {
  readonly focused: boolean;
  readonly running: boolean;
  readonly spinning: boolean;
  readonly status: string | null;
  readonly stop: { readonly text: string | null; readonly shown: boolean };
  readonly forcedShown: boolean;
  readonly failureShown: boolean;
  readonly failure: ConsoleFailure | null;
  readonly actionsShown: boolean;
  readonly reportShown: boolean | null;
  readonly entries: readonly ConsoleEntry[];
  readonly raw: readonly string[];
  /** Once the run wrote a line, the console names the field it shows, for good. */
  readonly consoleMarked: boolean;
  readonly generation: number;
  readonly progress: ProgressBar;
  readonly copies: Readonly<Record<CopyButton, CopyState>>;
  readonly live: LiveShown;
}

/** A message of the run's stream: a line it wrote, or the server replaying the stream from its start. */
export interface StreamMessage {
  readonly reset?: boolean;
  readonly line?: string;
}

export type ConsoleEvent =
  | { readonly kind: 'enter' }
  | { readonly kind: 'message'; readonly message: StreamMessage }
  | { readonly kind: 'stopping'; readonly forced: boolean }
  | { readonly kind: 'done'; readonly done: RunDone }
  | { readonly kind: 'notStarted'; readonly because: NotStarted }
  | { readonly kind: 'leave' }
  | { readonly kind: 'tick' }
  | { readonly kind: 'copied'; readonly button: CopyButton }
  | { readonly kind: 'uncopied'; readonly button: CopyButton; readonly path: string | null };

/** What the console says with: the run's words and the bar's, said in the page's language; where a log opens. */
export interface ConsoleContext {
  readonly words: RunWords;
  readonly progressWords: RunProgressText;
  readonly logAddress: string | null;
}

const NOT_COPIED: CopyState = { copied: false, path: null, restore: null };

export function consoleAtLoad(): RunConsole {
  return {
    focused: false,
    running: false,
    spinning: false,
    status: null,
    stop: { text: null, shown: false },
    forcedShown: false,
    failureShown: false,
    failure: null,
    actionsShown: false,
    reportShown: null,
    entries: [],
    raw: [],
    consoleMarked: false,
    generation: 0,
    progress: NO_PROGRESS,
    copies: { console: NOT_COPIED, failCommand: NOT_COPIED, down: NOT_COPIED },
    live: { status: null, stop: null, text: [], lines: [], failure: null, copied: null, progress: null },
  };
}

export function consoleAfter(state: RunConsole, event: ConsoleEvent, now: number, context: ConsoleContext): RunConsole {
  switch (event.kind) {
    case 'enter':
      return entered(state, now, context);
    case 'message':
      return afterMessage(state, event.message, now, context);
    case 'stopping':
      return stopping(state, event.forced, context);
    case 'done':
      return ended(state, event.done, now, context);
    case 'notStarted':
      return notStarted(state, event.because, now, context);
    case 'leave':
      return consoleAtLoad();
    case 'tick':
      return withProgress(state, { kind: 'tick' }, now, context);
    case 'copied':
      return copied(state, event.button, context);
    case 'uncopied':
      return { ...state, copies: { ...state.copies, [event.button]: { copied: false, path: event.path, restore: null } } };
  }
}

/** Focus on the run: the tiles go, only the console and the status remain; what a previous run showed is put away. */
function entered(state: RunConsole, now: number, context: ConsoleContext): RunConsole {
  const { words } = context;
  const cleared = withProgress(state, { kind: 'hide' }, now, context);
  return {
    ...cleared,
    focused: true,
    running: true,
    spinning: true,
    status: words.running,
    stop: { text: words.stop, shown: true },
    forcedShown: false,
    failureShown: false,
    actionsShown: false,
    entries: [],
    raw: [],
    generation: state.generation + 1,
    live: { ...cleared.live, stop: words.stop, status: words.running, text: [], lines: [] },
  };
}

/** A line of the stream: a marked line read, the console's own text otherwise, and a marked line it cannot read as text. */
function afterMessage(state: RunConsole, message: StreamMessage, now: number, context: ConsoleContext): RunConsole {
  if (message.reset) return { ...state, entries: [], raw: [], live: { ...state.live, text: [], lines: [] } };
  const line = message.line;
  if (line === undefined) return state;
  const read = markedLineRead(state, line, now, context);
  if (read !== undefined) return read;
  return {
    ...state,
    entries: [...state.entries, { kind: 'text', text: line }],
    raw: [...state.raw, line],
    consoleMarked: true,
    live: { ...state.live, text: [...state.live.text, line] },
  };
}

function markedLineRead(state: RunConsole, line: string, now: number, context: ConsoleContext): RunConsole | undefined {
  try {
    const scenario = markedPayload('scenario', line);
    if (scenario !== undefined) return scenarioPlayed(state, scenario as StreamedScenario, now, context);
    const failure = markedPayload('failure', line);
    if (failure !== undefined) return withProgress(failed(state, failure as StreamedFailure, context), { kind: 'fail' }, now, context);
    const plan = markedPayload('plan', line);
    if (plan !== undefined) return { ...withProgress(state, { kind: 'plan', plan: plan as ProgressPlan }, now, context), spinning: false };
    const phase = markedPayload('phase', line);
    if (phase !== undefined) return withProgress(state, { kind: 'phase', start: phase as PhaseStart }, now, context);
  } catch {
    return undefined;
  }
  // The environment's line is for an IDE, a step's for the composer, neither for the reader of the console.
  return line.startsWith(RUN_STREAM_MARKERS.environment) || line.startsWith(RUN_STREAM_MARKERS.step) ? state : undefined;
}

function scenarioPlayed(state: RunConsole, scenario: StreamedScenario, now: number, context: ConsoleContext): RunConsole {
  const line = scenarioLineOf(scenario, context.words);
  const listed: RunConsole = {
    ...state,
    entries: [...state.entries, { kind: 'scenario', line, index: state.live.lines.length }],
    raw: [...state.raw, line.copied],
    live: { ...state.live, lines: [...state.live.lines, line] },
  };
  return withProgress(listed, { kind: 'scenario', name: scenario.name }, now, context);
}

/** A run that stopped before its scenarios: the likely cause, the facts, the end of the log. */
function failed(state: RunConsole, streamed: StreamedFailure, context: ConsoleContext): RunConsole {
  const said = runFailureOf(streamed, context.logAddress, context.words);
  const failure = {
    said,
    lastDiagnosis: said.diagnosis ?? state.failure?.lastDiagnosis ?? null,
    lastLogHref: said.logHref ?? state.failure?.lastLogHref ?? null,
  };
  return { ...state, failure, failureShown: true, live: { ...state.live, failure: said } };
}

/** Every page following the run sees it stop, whichever asked. */
function stopping(state: RunConsole, forced: boolean, context: ConsoleContext): RunConsole {
  const said = runStoppingOf(forced, context.words);
  return { ...state, status: said.status, stop: { text: said.stop, shown: said.stopShown }, live: { ...state.live, status: said.status, stop: said.stop } };
}

/** A failed run that wrote its report is read like a green one; a run that never started has none. */
function ended(state: RunConsole, done: RunDone, now: number, context: ConsoleContext): RunConsole {
  const end = runEndOf(done, context.words);
  const halted = withProgress(state, { kind: done.stopped ? 'halt' : 'finish' }, now, context);
  return {
    ...halted,
    running: false,
    spinning: false,
    stop: { ...halted.stop, shown: false },
    status: end.status,
    forcedShown: done.stopped ? end.forcedShown : halted.forcedShown,
    reportShown: end.reportShown,
    actionsShown: true,
    live: { ...halted.live, status: end.status },
  };
}

/** Ended before it began: the request for the run never reached the server, or was refused. */
function notStarted(state: RunConsole, because: NotStarted, now: number, context: ConsoleContext): RunConsole {
  const stopped = ended(state, {}, now, context);
  const status = context.words[because];
  return { ...stopped, status, live: { ...stopped.live, status } };
}

function copied(state: RunConsole, button: CopyButton, context: ConsoleContext): RunConsole {
  const copy = state.copies[button];
  return {
    ...state,
    copies: { ...state.copies, [button]: { copied: true, path: 'live.copied', restore: copy.path } },
    live: { ...state.live, copied: context.words.copied },
  };
}

function withProgress(state: RunConsole, event: ProgressEvent, now: number, context: ConsoleContext): RunConsole {
  const progress = progressAfter(state.progress, event, now, context.progressWords);
  return progress === state.progress ? state : { ...state, progress, live: { ...state.live, progress: progress.said } };
}
