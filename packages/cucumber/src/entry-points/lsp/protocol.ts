/**
 * The contract between the language server `semantic-cucumber lsp` and its clients.
 * The server decides everything shown; a client renders it its own way.
 */

import type { WizardMove, WizardResult, WizardStart, WizardState } from './protocol-wizard';

export const PROTOCOL_VERSION = 1;

export type * from './protocol-wizard';

/** What `initialize` answers under `capabilities.experimental.semanticCucumber`. */
export interface ServerCapabilities {
  readonly protocol: number;
}

export interface Position {
  readonly line: number;
  readonly character: number;
}

export interface Range {
  readonly start: Position;
  readonly end: Position;
}

export interface Location {
  readonly uri: string;
  readonly range: Range;
}

/** An LSP command: a title and the id of one of {@link ClientCommands}, with its argument. */
export interface Command<Id extends keyof ClientCommands = keyof ClientCommands> {
  readonly title: string;
  readonly command: Id;
  readonly arguments: [ClientCommands[Id]];
}

/** What a client draws an icon for, in its own style. */
export type Intention =
  | 'covered'
  | 'uncovered'
  | 'warning'
  | 'actorHuman'
  | 'actorAnonymous'
  | 'actorSystem'
  | 'actorService'
  | 'actorCron'
  | 'actorConsumer'
  | 'actorWebhook'
  | 'system'
  | 'useCase'
  | 'step'
  | 'file'
  | 'new'
  | 'passed'
  | 'failed'
  | 'notRun'
  | 'unchecked'
  | 'absence'
  | 'plain'
  | 'add'
  | 'done'
  | 'time'
  | 'text';

/** The semantic token types the server emits: a client gives each its colour. */
export const SEMANTIC_TOKEN_TYPES = ['actorType', 'namedActor'] as const;

export const DIAGNOSTIC_SOURCES = { steps: 'semantic-cucumber', lastRun: 'Semantic Cucumber · last run' } as const;

/** The codes a step diagnostic carries, which its quick fix reads. */
export type StepDiagnosticCode = 'undefined' | 'miswrittenInstant' | 'ambiguous' | 'plain' | 'severalActs';

/** What `check` finds in a file of step definitions or of pages, told at the line of its declaration. */
export type DefinitionDiagnosticCode = 'refusalByRoute' | 'miswrittenPageRoute' | 'misplacedAct' | 'misplacedActorsImport';

/** The commands a server names in its lenses, quick fixes and views; every client implements each once. */
export interface ClientCommands {
  readonly 'semanticCucumber.showLocations': { readonly locations: readonly Location[]; readonly empty: string };
  readonly 'semanticCucumber.openView': ViewTarget;
  readonly 'semanticCucumber.startWizard': WizardStart;
  readonly 'semanticCucumber.pick': {
    readonly title: string;
    readonly placeholder: string;
    readonly items: readonly { readonly label: string; readonly description?: string; readonly intention?: Intention; readonly then?: Command }[];
  };
  readonly 'semanticCucumber.runScenarios': { readonly targets: readonly string[] };
  /** The lines of the same file to highlight once it is open, the steps that touch what the search was narrowed to, and those to dim. */
  readonly 'semanticCucumber.reveal': { readonly location: Location; readonly highlightedLines?: readonly number[]; readonly dimmedLines?: readonly number[] };
}

/**
 * What a view shows is decided by the server: what, in which order, grouped how, with its final texts in the user's
 * language. A client draws it its own way, in its own style; it never decides what a view says.
 */
export type ViewKind ='box' | 'sequence' | 'actors' | 'scenarioSearch' | 'composer' | 'settings';

export interface ViewTarget {
  readonly kind: ViewKind;
  /** The scenario (`file:line`), the actor type, `all`, or nothing, as the kind asks. */
  readonly target?: string;
}

export interface Requests {
  readonly 'semanticCucumber/actorView': { readonly params: { readonly target: string }; readonly result: ActorView };
  readonly 'semanticCucumber/scenarioSearch': { readonly params: ScenarioQuery; readonly result: ScenarioSearchView };
  readonly 'semanticCucumber/box': { readonly params: { readonly target: string }; readonly result: BoxView };
  readonly 'semanticCucumber/sequence': { readonly params: { readonly target: string }; readonly result: SequenceView };
  readonly 'semanticCucumber/settings': { readonly params: Record<string, never>; readonly result: SettingsView };
  readonly 'semanticCucumber/composer': { readonly params: ComposedScenario; readonly result: ComposerView };
  readonly 'semanticCucumber/composer/write': {
    readonly params: ComposedScenario;
    /** The edit that writes the scenario into its feature, and where its heading then stands. */
    readonly result: { readonly edit: unknown; readonly scenario: Location };
  };
  readonly 'semanticCucumber/scenarios': {
    readonly params: { readonly uri?: string };
    readonly result: readonly ScenarioItem[];
  };
  /** How the scenarios a run played went, read from the model it wrote: what the Testing view marks them with. */
  readonly 'semanticCucumber/runOutcomes': {
    readonly params: { readonly model: string; readonly targets: readonly string[] };
    readonly result: readonly { readonly target: string; readonly outcome: ScenarioOutcome }[];
  };
  readonly 'semanticCucumber/featureSummary': {
    readonly params: { readonly uri: string };
    readonly result: { readonly text: string; readonly tooltip: string } | null;
  };
  readonly 'semanticCucumber/wizard/start': { readonly params: WizardStart; readonly result: WizardState };
  readonly 'semanticCucumber/wizard/move': { readonly params: { readonly session: string; readonly move: WizardMove }; readonly result: WizardState };
  readonly 'semanticCucumber/wizard/check': {
    /** `preview`: give back the preview the value would write, the code following the typing. */
    readonly params: { readonly session: string; readonly step: string; readonly value: string; readonly preview?: true };
    readonly result: { readonly ok: boolean; readonly message?: string; readonly preview?: WizardState['preview'] };
  };
  readonly 'semanticCucumber/wizard/finish': {
    readonly params: { readonly session: string };
    readonly result: WizardResult;
  };
}

/** A text a view draws, and where it leads when there is somewhere to go: a command the client runs. */
export interface ViewText {
  readonly text: string;
  readonly link?: Command<'semanticCucumber.reveal' | 'semanticCucumber.openView'>;
}

/** A short mark beside an item — a count, a case, a status — its tone given as an intention. */
export interface ViewBadge {
  readonly text: string;
  readonly intention?: Intention;
}

/** What a view says when it has nothing to draw: no actor declared, no run yet, nothing found. */
export interface Unavailable {
  readonly unavailable: string;
}

/** One actor, or every actor of the project (target `all`). */
export type ActorView =
  | Unavailable
  | {
      readonly title: string;
      readonly actors: readonly ActorSection[];
      /** Below a single actor, the others, each opening its own view. */
      readonly others?: { readonly heading: string; readonly actors: readonly { readonly name: ViewText; readonly kind: string; readonly intention: Intention }[] };
    };

export interface ActorSection {
  readonly name: string;
  readonly kind: string;
  readonly intention: Intention;
  /** Its class, or the warning that it is nowhere to be found. */
  readonly declaration: ViewText | { readonly warning: string };
  /** `3 use cases · 12 scenarios · 4 features`. */
  readonly summary: string;
  /** By domain, when its use cases fall in several; one group without heading otherwise. */
  readonly groups: readonly { readonly heading?: string; readonly useCases: readonly ActorUseCase[] }[];
}

export interface ActorUseCase {
  readonly title: string;
  readonly badge: ViewBadge;
  /** `implemented by deleteAccount`, its last word leading to the declaration. */
  readonly implementedBy: { readonly text: string; readonly name: ViewText };
  readonly routes: readonly string[];
  /** The scenarios that play it, by feature; empty, `noScenario` says so. */
  readonly features: readonly { readonly feature: ViewText; readonly scenarios: readonly ViewText[] }[];
  readonly noScenario?: string;
}

export type ScenarioRanking = 'all' | 'defects' | 'complex' | 'notMigrated' | 'failed' | 'slowest';
export type FacetGroup = 'kind' | 'system' | 'actor' | 'action' | 'migration' | 'case' | 'status' | 'effect';

export interface ScenarioQuery {
  readonly text: string;
  readonly ranking: ScenarioRanking;
  /** The values picked per group: any of a group's, and every group. */
  readonly filters: Readonly<Partial<Record<FacetGroup, readonly string[]>>>;
}

/**
 * The scenarios a query finds, ranked, each with the reason of its rank; the facets to narrow it, each value counted on
 * what the other groups leave. A client keeps the query and asks again at each change.
 */
export interface SearchDefects {
  readonly count: number;
  readonly intention: 'failed' | 'warning';
  readonly items: readonly { readonly count: number; readonly label: string; readonly intention: 'failed' | 'warning' }[];
}

export interface ScenarioSearchView {
  readonly placeholder: string;
  /** `12 of 208 scenarios`. */
  readonly count: string;
  readonly rankings: readonly { readonly ranking: ScenarioRanking; readonly label: string; readonly description: string; readonly enabled: boolean }[];
  readonly facets: readonly {
    readonly group: FacetGroup;
    readonly label: string;
    /** Off when it reads the last run and there is none. */
    readonly enabled: boolean;
    readonly values: readonly { readonly value: string; readonly label: string; readonly count: number; readonly picked: boolean }[];
  }[];
  /** Each with the case the last run says it tests, and the systems it touches, `kind` naming their family. */
  readonly results: readonly {
    readonly scenario: ViewText;
    readonly file: string;
    readonly reason: string;
    readonly badge?: ViewBadge;
    readonly systems: readonly { readonly name: string; readonly kind: string; readonly kindLabel: string }[];
    /** In the ranking by defects: their total, then each kind counted, a failure as `failed`, the others as `warning`. */
    readonly defects?: SearchDefects;
  }[];
  /** Run the scenarios found, absent when none is. */
  readonly run?: Command<'semanticCucumber.runScenarios'>;
  /** Said when nothing is found. */
  readonly empty?: string;
}

/** One scenario's Box, as the last run measured it: its triggers above, inputs left, the use case, outputs right. */
export type BoxView =
  | Unavailable
  | {
      readonly title: string;
      readonly run: { readonly status?: ViewBadge; readonly duration?: string; readonly date: string; readonly stale?: string };
      readonly triggers: readonly BoxPart[];
      readonly inputs: readonly BoxPart[];
      readonly useCase: { readonly title: ViewText; readonly subtitle: string; readonly alsoPerforms: readonly ViewText[] };
      readonly outputs: readonly BoxPart[];
      /** The statuses on the arrow back to the actor: the one the act got, those expected without a run, none when the run recorded no response. */
      readonly outcomes: readonly string[];
      /** The statuses expected, said beside another one received, the arrow then a failure, or alone when none was recorded. */
      readonly expectedOutcome?: string;
      /** The words around the parts: the switch to the sequence, the titles of the sides, what a side says empty. */
      readonly labels: {
        readonly box: string;
        readonly sequence: string;
        readonly close: string;
        readonly inputs: string;
        readonly outputs: string;
        readonly noInput: string;
        readonly noOutput: string;
        readonly noTrigger: string;
        readonly useCase: string;
        readonly showSteps: string;
        readonly payload: string;
        readonly request: string;
        readonly response: string;
      };
      readonly sections: {
        readonly requests: { readonly heading: string; readonly requests: readonly BoxRequest[] };
        readonly uncalledStubs?: { readonly heading: string; readonly stubs: readonly string[] };
        readonly steps: { readonly heading: string; readonly steps: readonly BoxStep[] };
      };
    };

/** A trigger, an input or an output: an actor, an event, a system. */
export interface BoxPart {
  readonly name: ViewText;
  /** `SQL database`, `human actor`, `event`. */
  readonly kind?: string;
  /** A declared system's family, `SqlDatabase`, which a client draws an icon for. */
  readonly systemKind?: string;
  /** What the run did with it, or why it stands apart: `not produced`, `not checked`. */
  readonly label?: string;
  readonly intention: Intention;
  /** The real payloads the run captured, each as written. */
  readonly payloads: readonly string[];
  /** On an output: what comes back from it to the use case, which a client draws dashed. */
  readonly answer?: BoxAnswer;
}

/** The answer of a stubbed command, or the failure of an external API put down: the status the run saw, `down`, or `answer` without a run. */
export interface BoxAnswer {
  readonly label: string;
  readonly down: boolean;
  /** Why the wire is dashed, said on hover. */
  readonly title: string;
}

export interface BoxRequest {
  readonly title: string;
  readonly status?: ViewBadge;
  readonly request?: string;
  readonly response?: string;
}

export interface BoxStep {
  readonly keyword: string;
  readonly text: ViewText;
  readonly status?: ViewBadge;
  readonly message?: string;
  /** A plain step, not migrated yet. */
  readonly plain: boolean;
}

/** The exchanges the instrumented run recorded, as the report draws them. */
export type SequenceView =
  | Unavailable
  | {
      readonly title: string;
      /** `shape` names what a participant is, which a client draws an icon for. */
      readonly participants: readonly { readonly label: string; readonly intention: Intention; readonly shape: 'actor' | 'sut' | 'db' | 'api' | 'mail' | 'bus' | 'dep' }[];
      readonly arrows: readonly SequenceArrow[];
      /** Below the diagram: how many exchanges, how to read it. */
      readonly foot: string;
      /** Calls tied to no declared system, kept out of the use case. */
      readonly technical?: { readonly heading: string; readonly calls: readonly string[] };
    };

export interface SequenceArrow {
  readonly kind: 'call' | 'return' | 'roundtrip' | 'oneway' | 'self';
  /** What was exchanged, `http.in`, `db`, `messaging.publish`, which a client may colour. */
  readonly category: string;
  /** Indexes in `participants`, as the arrow is drawn: a return goes back to the caller. */
  readonly from: number;
  readonly to: number;
  readonly label: string;
  /** What a click on the arrow opens. */
  readonly detail: { readonly title: string; readonly blocks: readonly DetailBlock[] };
}

/** A part of an arrow's detail: a heading, then a payload as written, or the rows a write carried. */
export interface DetailBlock {
  readonly heading?: string;
  readonly text?: string;
  readonly table?: { readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[] };
}

/** The display settings, which the client keeps in its own configuration and the server reads. */
export interface SettingsView {
  readonly sections: readonly {
    readonly title: string;
    readonly settings: readonly { readonly key: string; readonly title: string; readonly description: string; readonly example: string }[];
  }[];
  /** Ready-made sets of settings: each lists the keys it turns on, the others off. */
  readonly presets: readonly { readonly id: string; readonly title: string; readonly description: string; readonly shown: readonly string[] }[];
}

/** `errored` when the run did not play the scenario, or one of its steps has no single definition. */
export type ScenarioOutcome =
  | { readonly kind: 'passed'; readonly durationMs?: number }
  | { readonly kind: 'failed'; readonly durationMs?: number; readonly message: string }
  | { readonly kind: 'skipped' }
  | { readonly kind: 'errored'; readonly message: string };

/** A feature, a scenario or an example row of the Testing view; `target` is what `run` takes (`file:line`). */
export interface ScenarioItem {
  readonly label: string;
  readonly uri: string;
  readonly range: Range;
  readonly target: string;
  readonly children: readonly ScenarioItem[];
}

/** A scenario written in the composer for a feature: new, or in place of the one at `line`. The client keeps the text. */
export interface ComposedScenario {
  readonly uri: string;
  /** A 0-based line of the scenario it edits, in the feature as the editor holds it. */
  readonly line?: number;
  /** Its lines, its heading first. */
  readonly text: string;
  /** The observed items the author dropped on a Then box, by the Then's line in the composed text. */
  readonly assignments?: readonly ObservedAssignment[];
  /** The items of a Given the author detached from its box: left to place like those of the act. */
  readonly detached?: readonly string[];
  /** The use case the scenario tests, said before it is observed: answered for its When. */
  readonly useCase?: ChosenUseCase;
}

/** One of the project's use cases, or a new one described in a sentence. */
export type ChosenUseCase = { readonly existing: string } | { readonly described: string };

export interface UseCaseOffered {
  /** The constant: `placeOrder`. */
  readonly name: string;
  readonly description: string;
  /** Declared in the domain of the feature: the likeliest. */
  readonly inDomain: boolean;
}

export interface ObservedAssignment {
  readonly item: string;
  readonly line: number;
}

/** What a box carries from an observed run. */
export interface PlacedItems {
  readonly line: number;
  readonly fromBackground: boolean;
  readonly items: readonly ObservedItem[];
  /** The values its step writes that no field holds: each one a field to associate, which blocks writing it. */
  readonly unlinkedWords?: readonly string[];
}

/** What `run --observe` saw of the scenario, as the composer places it. */
export interface ComposerObservation {
  /** On each Given box what it touched, and on each Then box what the author dropped there. */
  readonly placed: readonly PlacedItems[];
  /** What the act touched, left to drop on a Then: databases, APIs, messages, in that order, the empty ones left out. */
  readonly unplaced: readonly { readonly family: ObservedFamily; readonly label: string; readonly items: readonly ObservedItem[] }[];
  /** What the act read that no step set up — a mapping the mock server loads, a call nothing answered: inputs, not effects. */
  readonly reads?: { readonly label: string; readonly items: readonly ObservedItem[] };
}

export type ObservedFamily = 'db' | 'api' | 'messages';

/** A row, a mock, a call or a message a step touched, with what writing its phrase still asks. */
export interface ObservedItem {
  /** Stable while the run is: what a client sends back when the author drops it on a box. */
  readonly id: string;
  readonly family: ObservedFamily;
  readonly title: string;
  /** Read from the change: `createdIn`, `updatedIn`, `removedFrom`, `requested`, `sent`; `applyIn`, `answers` for a Given. */
  readonly verb: string;
  /** The declared system, and its part; absent when the system is still to name. */
  readonly system?: { readonly key: string; readonly part?: string };
  /** Its values, each with the word of the step that names it; a Then checks the ticked ones. */
  readonly fields: readonly ObservedField[];
  /** The route as called, and as proposed with the step's values as parameters. */
  readonly route?: { readonly observed: string; readonly proposed: string };
  /** The name proposed for an operation still to declare. */
  readonly operation?: string;
  /** What blocks writing the phrase: a system to name; the box adds its words tied to no field. */
  readonly decisions: number;
  /** What is proposed and left to confirm. */
  readonly proposals: number;
  /** On a mock a Given posted: how many calls of the act it answered. */
  readonly served?: number;
}

export interface ObservedField {
  readonly name: string;
  readonly value: string;
  readonly word?: string;
  readonly checked: boolean;
}

/**
 * The composer: the scenario read at each keystroke. Each step says what it does and what it touches, the Box draws
 * as it is written, and a step left to fill offers its assistant.
 */
export interface ComposerView {
  readonly title: string;
  /** The feature's Background first, read only, then the scenario's steps. */
  readonly steps: readonly ComposedStep[];
  readonly box: ComposedBox;
  /** What the code of its steps leaves to write, each naming its step. */
  readonly tasks: readonly ComposedTask[];
  /** The label of the button that writes the scenario into the feature: `Add to the feature`, `Update the scenario`. */
  readonly write: string;
  /** For a scenario with plain steps no run observed: the band that offers to run it. */
  readonly observe?: {
    readonly label: string;
    /** The use case the scenario tests: the one its When plays, else the one its `@use-case` tag names. */
    readonly playing?: string;
    /** While neither says it: the project's, to say which one the scenario tests before it is run. */
    readonly useCases?: readonly UseCaseOffered[];
  };
  /** What the last `run --observe` saw of it. */
  readonly observation?: ComposerObservation;
}

export type ComposedState = 'undefined' | 'ambiguous' | 'plain' | 'semantic' | 'unjudged';

/** Done, done but for what its code leaves to write, to fill, to migrate. */
export type ComposedMark = 'done' | 'partial' | 'fill' | 'migrate';

export interface ComposedStep {
  /** 0-based: in the composed text, or in the feature for a step of its Background. */
  readonly line: number;
  /** As its role reads: `And` and `But` take the keyword above. */
  readonly keyword: 'Given' | 'When' | 'Then';
  readonly text: string;
  readonly fromBackground: boolean;
  /** `unjudged`: an outline's step still holding `<placeholders>` matches no definition by its text alone. */
  readonly state: ComposedState;
  /** A check that nothing happened. */
  readonly absence: boolean;
  /** None for a step of the Background, which is not the scenario's. */
  readonly mark?: ComposedMark;
  /** What it does, `State set up`, or what it lacks, `to define`. */
  readonly type: string;
  /** The systems it sets up or checks, `kind` naming the family a client draws an icon for. */
  readonly systems: readonly { readonly name: ViewText; readonly kind: string; readonly kindLabel: string; readonly part?: string }[];
  /** The use case a When performs, leading to its declaration, with its routes. */
  readonly useCase?: { readonly name: ViewText; readonly routes: readonly string[] };
  /** `code`, leading to its definition. */
  readonly definition?: ViewText;
  /** A name the definition takes as its actor that no step before presented: the run would fail to resolve it. */
  readonly warning?: string;
  /** What a click on its card does: create its definition, or migrate it. */
  readonly fill?: Command<'semanticCucumber.startWizard'>;
  /** Present the name of the warning. */
  readonly present?: Command<'semanticCucumber.startWizard'>;
  /** With an observation: the decisions that block writing it, the proposals left to confirm. */
  readonly badge?: { readonly blocking: number; readonly proposed: number };
}

/**
 * The report's Box, but each card is a step: the step is what the author fills, not the system behind it. Each area
 * lists its steps by their index in {@link ComposerView.steps}.
 */
export interface ComposedBox {
  /** What a click on a card does, or how to get a card to fill. */
  readonly hint: string;
  /** The steps that present an actor. */
  readonly triggers: ComposedArea;
  readonly inputs: ComposedArea;
  /** The first When at the centre, the others below it. */
  readonly core: ComposedArea;
  readonly outputs: ComposedArea;
  /** The status checks, ridden on the wire back to the actor. */
  readonly statuses: readonly { readonly step: number; readonly code: string; readonly intention: Intention }[];
}

export interface ComposedArea {
  readonly heading: string;
  readonly steps: readonly number[];
  /** What it shows with no step: `no Given yet`. */
  readonly empty: string;
}

export interface ComposedTask {
  readonly step: number;
  /** `Set it up in stockDb`. */
  readonly text: string;
  /** An answer or a row, written from its assistant; a body, in the editor at its place. */
  readonly command: Command<'semanticCucumber.startWizard' | 'semanticCucumber.reveal'>;
}
