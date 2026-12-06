import {
  type CallEntry,
  type ChainLinePiece,
  type ChosenRoute,
  type FlowLineMark,
  flowLineMarkOf,
  isFlowTold,
  isListed,
  othersOf,
  type PanelFlowStep,
  type PanelMark,
  stepsShownOf,
} from './panel-reading';
import type { CallSample } from '../../../../../model/facts/run/call-samples';
import { servedResponseOf } from '../../../../../model/judgements/project/http-answers/served-response';
import { scenarioStatusWordOf } from './scenario-status-word';

/** A recorded request as its fold heads it: its scenario, its status, its rank among that scenario's calls when it made several. */
export interface SampleHead {
  readonly scenario: string;
  readonly status?: number;
  readonly nth?: number;
}

/** A scenario that made the calls of an HTTP arrow, as the page's data gives it. */
export interface CallScenarioGlimpse {
  readonly routes?: readonly string[];
}

export function samplesRouteOf(routes: readonly { readonly samples: readonly unknown[] }[], picked: number | null): number {
  if (picked !== null) return picked;
  const recorded = routes.map((route, at) => (route.samples.length > 0 ? at : -1)).filter((at) => at >= 0);
  return recorded.length === 1 ? recorded[0]! : -1;
}

export function pickedSamplesRoute(routes: readonly { readonly samples: readonly unknown[] }[], picked: number | null, at: number): number {
  return samplesRouteOf(routes, picked) === at ? -1 : at;
}

export function sampleHeadsOf(samples: readonly { readonly scenario: string; readonly status?: number }[]): SampleHead[] {
  const made: Record<string, number> = {};
  const seen: Record<string, number> = {};
  samples.forEach((sample) => {
    made[sample.scenario] = (made[sample.scenario] || 0) + 1;
  });
  return samples.map((sample) => {
    seen[sample.scenario] = (seen[sample.scenario] || 0) + 1;
    return {
      scenario: sample.scenario,
      ...(sample.status === undefined ? {} : { status: sample.status }),
      ...(made[sample.scenario]! > 1 ? { nth: seen[sample.scenario]! } : {}),
    };
  });
}

export function differingLinesOf(text: string, differs: readonly string[]): { readonly line: string; readonly path?: string }[] {
  const stack: string[] = [];
  return text.split('\n').map((line) => {
    const field = /^( *)"((?:[^"\\]|\\.)*)": (.*)$/.exec(line);
    if (!field) return { line };
    const depth = field[1]!.length / 2;
    const path = stack
      .slice(0, depth - 1)
      .concat([field[2]!])
      .join('.');
    const marked = differs.filter((differing) => path === differing || path.slice(-differing.length - 1) === '.' + differing)[0];
    if (/[{[]$/.test(field[3]!)) {
      stack[depth - 1] = field[2]!;
      stack.length = depth;
    }
    return marked === undefined ? { line } : { line, path: marked };
  });
}

/** What the page knows of an HTTP arrow, as its panel reads it. */
export interface CallShown {
  readonly title: string;
  readonly caller: string;
  readonly said: readonly string[];
  readonly proof?: { readonly level: string; readonly reliability: string; readonly method: string; readonly said: string };
  readonly routes: readonly {
    readonly text: string;
    readonly samples: readonly CallSample[];
    readonly verdict?: string;
    readonly neverCalled?: true;
  }[];
  readonly flow?: readonly (PanelFlowStep & { readonly text: string })[];
}

/** What the reader chose around an HTTP arrow: the scenario shown, the route picked on the map, the route whose requests are told. */
export interface CallPanelState {
  readonly entry: CallEntry | null;
  readonly chosen: ChosenRoute | null;
  readonly samplesRoute: number | null;
}

/** The words of an HTTP arrow's panel, translated, `{service}`, `{status}`, `{scenario}` and `{n}` left in. */
export interface CallPanelWords {
  readonly flow: string;
  readonly reliability: string;
  readonly method: string;
  readonly sent: string;
  readonly answered: string;
  readonly answeredUnknown: string;
  readonly noBody: string;
  readonly noResponse: string;
  /** `{name}`, `{type}` and `{size}` left in. */
  readonly servedFile: string;
  readonly sampleTitle: string;
  readonly nthCall: string;
}

export interface ProofShown {
  readonly label: string;
  readonly level: string;
  readonly reliability: string;
  readonly method: string;
  readonly said: string;
  readonly unattributed?: string;
}

/** A message as a side of the panel shows it: its title, the address it went to, its lines, or the words saying there is none. */
export interface PayloadShown {
  readonly label: string;
  readonly caption: string | null;
  readonly lines: readonly { readonly text: string; readonly path?: string }[] | null;
  readonly none: string | null;
}

export interface CallPanel {
  readonly title: string;
  readonly said: readonly string[];
  readonly proof: ProofShown | null;
  readonly routes: readonly { readonly text: string; readonly verdict: string; readonly button: { readonly picked: boolean } | null }[];
  readonly samples: readonly { readonly title: string; readonly open: boolean; readonly sent: PayloadShown; readonly answered: PayloadShown }[];
  readonly flow: { readonly title: string; readonly steps: readonly { readonly text: string; readonly depth: number; readonly mark: FlowLineMark }[] } | null;
}

/** A scenario that takes the arrow shown, as the page lists it. */
export interface ArrowEntry {
  readonly id: string;
  readonly scenario: { readonly service: string; readonly title: string; readonly status?: string };
  readonly chain?: { readonly eventId: string; readonly loose?: boolean; readonly line: readonly ChainLinePiece[]; readonly events: readonly string[] };
  readonly call?: number;
}

export interface ArrowScenariosState {
  readonly current: string | null;
  readonly filter: string;
  readonly othersOpen: boolean;
  /** Whether the arrow shown is an event arrow. */
  readonly edge: boolean;
}

/** The words under an arrow's title, translated, `{count}` left in `otherMany`. */
export interface ArrowScenariosWords {
  readonly noCaller: string;
  readonly scenario: string;
  readonly failed: string;
  readonly passed: string;
  readonly openBox: string;
  readonly otherOne: string;
  readonly otherMany: string;
  readonly filter: string;
  readonly unreceived: string;
}

export type ArrowListLine =
  | {
      readonly group: {
        readonly title: string;
        readonly http: boolean;
        readonly loose: boolean;
        readonly line: readonly ChainLinePiece[] | null;
        readonly unreceived: string | null;
      };
    }
  | {
      readonly scenario: {
        readonly id: string;
        readonly on: boolean;
        readonly mark: PanelMark;
        readonly title: string;
        readonly service: string;
        readonly dot: '' | 'fail' | 'none';
      };
    };

export interface ArrowScenarios {
  readonly noCaller: string | null;
  readonly shown: {
    readonly label: string;
    readonly mark: PanelMark;
    readonly title: string;
    readonly service: string;
    readonly status: { readonly text: string; readonly failed: boolean } | null;
    readonly open: string;
  } | null;
  readonly others: {
    readonly summary: string;
    readonly open: boolean;
    readonly filter: { readonly placeholder: string; readonly value: string } | null;
    readonly list: readonly ArrowListLine[];
  } | null;
}

export function panelPayloadOf(label: string, message: string | undefined, none: string, differs: readonly string[], caption?: string): PayloadShown {
  const said = { label, caption: caption === undefined ? null : caption };
  if (message === undefined) return { ...said, lines: null, none };
  let pretty = message;
  try {
    pretty = JSON.stringify(JSON.parse(message), null, 2);
  } catch (notJson) {
    pretty = message;
  }
  return {
    ...said,
    lines: differingLinesOf(pretty, differs).map((read) => (read.path === undefined ? { text: read.line } : { text: read.line, path: read.path })),
    none: null,
  };
}

function answeredPayloadOf(sample: CallSample, words: CallPanelWords): PayloadShown {
  const label = sample.status === undefined ? words.answeredUnknown : words.answered.replace('{status}', String(sample.status));
  const served = servedResponseOf({ status: sample.status, text: sample.response, ...(sample.responseFile === undefined ? {} : { file: sample.responseFile }) });
  const message =
    served.kind === 'file'
      ? words.servedFile.replace('{name}', served.file.name).replace('{type}', served.file.contentType).replace('{size}', String(served.file.size))
      : sample.response;
  return panelPayloadOf(label, message, words.noResponse, []);
}

export function proofShownOf(
  proof: { readonly level: string; readonly reliability: string; readonly method: string; readonly said: string; readonly unattributed?: string },
  words: { readonly reliability: string; readonly method: string },
): ProofShown {
  const unattributed = proof.unattributed === undefined ? {} : { unattributed: proof.unattributed };
  return { label: words.reliability, level: proof.level, reliability: proof.reliability, method: words.method + ' ' + proof.method, said: proof.said, ...unattributed };
}

export function callPanelOf(call: CallShown, state: CallPanelState, words: CallPanelWords): CallPanel {
  const flow = call.flow || [];
  const told = samplesRouteOf(call.routes, state.samplesRoute);
  const lit = state.entry !== null || state.chosen !== null ? stepsShownOf(flow, state.entry || undefined, state.chosen) : null;
  const toldRoute = call.routes[told];
  const heads = toldRoute ? sampleHeadsOf(toldRoute.samples) : [];
  return {
    title: call.title,
    said: call.said.slice(),
    proof: call.proof ? proofShownOf(call.proof, words) : null,
    routes: call.routes.map((route, at) => ({
      text: route.text,
      verdict: [route.verdict, route.neverCalled ? 'never' : ''].filter(Boolean).join(' '),
      button: route.samples.length === 0 ? null : { picked: at === told },
    })),
    samples: toldRoute
      ? toldRoute.samples.map((sample, at) => {
          const head = heads[at]!;
          return {
            title:
              words.sampleTitle.replace('{scenario}', head.scenario) +
              (head.status === undefined ? '' : ' · ' + head.status) +
              (head.nth === undefined ? '' : ' · ' + words.nthCall.replace('{n}', String(head.nth))),
            open: toldRoute.samples.length === 1,
            sent: panelPayloadOf(words.sent.replace('{service}', call.caller), sample.body, words.noBody, [], sample.url),
            answered: answeredPayloadOf(sample, words),
          };
        })
      : [],
    flow: isFlowTold(call)
      ? { title: words.flow, steps: flow.map((step, at) => ({ text: step.text, depth: step.depth, mark: flowLineMarkOf(lit, at) })) }
      : null,
  };
}

export function arrowScenariosOf(
  entries: readonly ArrowEntry[],
  state: ArrowScenariosState,
  known: { readonly calls: readonly { readonly title: string }[]; readonly marks: Readonly<Record<string, PanelMark>> },
  words: ArrowScenariosWords,
): ArrowScenarios {
  const entry = entries.filter((candidate) => candidate.id === state.current)[0];
  if (!entry) return { noCaller: state.edge ? null : words.noCaller, shown: null, others: null };
  const scenario = entry.scenario;
  const status = scenarioStatusWordOf(scenario.status, words);
  const rest = othersOf(entries.length);
  const list: ArrowListLine[] = [];
  let group: unknown = null;
  entries.forEach((listed) => {
    if (!isListed(listed, state.filter)) return;
    const chain = listed.chain;
    const key = chain ? chain : known.calls[listed.call!];
    if (key !== group) {
      list.push({
        group: chain
          ? { title: chain.eventId, http: false, loose: !!chain.loose, line: chain.line, unreceived: chain.loose ? words.unreceived : null }
          : { title: known.calls[listed.call!]!.title, http: true, loose: false, line: null, unreceived: null },
      });
      group = key;
    }
    const seen = listed.scenario;
    list.push({
      scenario: {
        id: listed.id,
        on: listed.id === state.current,
        mark: known.marks[seen.service]!,
        title: seen.title,
        service: seen.service,
        dot: seen.status === 'failed' ? 'fail' : seen.status === 'passed' ? '' : 'none',
      },
    });
  });
  return {
    noCaller: null,
    shown: { label: words.scenario, mark: known.marks[scenario.service]!, title: scenario.title, service: scenario.service, status, open: words.openBox },
    others:
      rest.others < 1
        ? null
        : {
            summary: (rest.others === 1 ? words.otherOne : words.otherMany).replace('{count}', String(rest.others)),
            open: state.othersOpen,
            filter: rest.filtered ? { placeholder: words.filter, value: state.filter } : null,
            list,
          },
  };
}
