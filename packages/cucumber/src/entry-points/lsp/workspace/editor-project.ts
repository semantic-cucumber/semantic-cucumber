import path from 'node:path';
import { PageRole } from '../../../vocabulary/page-access';
import { mountAddress } from '@semantic-cucumber/system/internal';
import type { ActionDeclaration } from '../../../analysis/declarations/actions';
import type { ActorKind } from '../../../analysis/declarations/actor-kinds';
import type { CheckResult } from '../../../model/check';
import { isFrontCorpus } from '../../../model/judgements/project/front-facet';
import type { DeclarationSite } from '../../../analysis/declarations/declaration-sites';
import type { EventDeclaration } from '../../../analysis/declarations/events';
import type { PageDeclaration } from '../../../analysis/declarations/pages';
import type { InfraRead } from '../../../analysis/declarations/infra';
import { StepMatcher, type WrittenInstant } from '../../../analysis/phrases/matcher';
import type { ProjectSources } from '../../../analysis/sources/project-sources';
import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import type { SystemSite } from '../../../analysis/declarations/system-sites';
import { readFeatureSteps, readScenarioRunLines, type FeatureStep } from './feature-steps';
import { playedScenarioOf, scenarioPlayedAs } from '../runs/run-models';
import { posixPath } from '../../../support/posix-path';
import { escapeRegExp } from '../../../support/escape-regexp';
import type { DeclaredRoute } from '../../../vocabulary/route-overlaps';

// A step of an outline writes `<when>` where each row plays its own instant: the placeholder is no instant to judge.
const OUTLINE_PLACEHOLDER = /<[^<>]+>/;

export interface StepMatchFound {
  readonly declaration: StepDeclaration;
  readonly values: readonly string[];
}

/** One way the step is played: its own text, or one row of an outline's examples. */
export interface PlayedStep {
  readonly text: string;
  readonly matches: readonly StepMatchFound[];
}

export type StepStatus = 'undefined' | 'ambiguous' | 'plain' | 'semantic';

export interface ResolvedStep extends FeatureStep {
  readonly played: readonly PlayedStep[];
  /** The worst of its ways of being played. */
  readonly status: StepStatus;
  /** For a step no definition reads, the instant it misspells where a definition would read it, from the start of its text. */
  readonly miswrittenInstant?: WrittenInstant;
}

export interface ActorMention {
  readonly line: number;
  readonly start: number;
  readonly end: number;
  readonly type: string;
  readonly named: boolean;
}

export interface FeatureSteps {
  readonly file: string;
  readonly steps: readonly ResolvedStep[];
}

/** A step of a feature, with the other steps of its feature. */
export interface FeatureStepAt extends FeatureSteps {
  readonly step: ResolvedStep;
}

/** The use cases a scenario plays, by their name. */
export interface ScenarioUseCases {
  /** Those its steps and its Background's perform. */
  readonly performed: readonly string[];
  /** Those its `@use-case` tags name for the event it receives. */
  readonly triggered: readonly string[];
}

const performedIn = (step: ResolvedStep): string[] => step.played.flatMap(({ matches }) => matches.flatMap(({ declaration }) => declaration.performs ?? []));

const STATUS_ORDER: readonly StepStatus[] = ['undefined', 'ambiguous', 'plain', 'semantic'];

/** The project as an editor sees it: the analysis, read for a document and a position. */
export class EditorProject {
  private readonly matcher: StepMatcher;
  private usesByDeclaration: Map<StepDeclaration, number> | undefined;
  private everyFeature: FeatureSteps[] | undefined;
  private readonly playedByFeature = new Map<string, { readonly text: string; readonly byScenario: ReadonlyMap<number, ScenarioUseCases> }>();

  /**
   * @param root The suite's root, as `run` and `check` analyse it (`test/integration` by convention).
   * @param displayRoot The folder the editor opened, which the files are named from.
   */
  constructor(
    readonly root: string,
    readonly displayRoot: string,
    readonly analysis: CheckResult,
    private readonly sources: ProjectSources,
  ) {
    this.matcher = StepMatcher.shared(analysis.editor.parameterTypes, analysis.editor.actorTypes);
  }

  /** A front's When are gestures, not acts, until the use cases of a front name them. */
  isFront(): boolean {
    return isFrontCorpus(this.analysis.pages ?? []);
  }

  get actorTypes(): readonly string[] {
    return this.analysis.editor.actorTypes;
  }

  get declarations(): readonly StepDeclaration[] {
    return this.analysis.editor.declarations;
  }

  get systems(): readonly SystemSite[] {
    return this.analysis.editor.systems;
  }

  get routes(): readonly DeclaredRoute[] {
    return this.analysis.editor.routes;
  }

  /** Where the mock server answers for a backend, mounted or at its root. */
  mockAddressOf(backend: string): string {
    return mountAddress(this.analysis.editor.mountPoints[backend]);
  }

  get infra(): InfraRead | undefined {
    return this.analysis.editor.infra;
  }

  /** The feature lines that play a definition, an outline's line counted once however many rows it has. */
  usesOf(declaration: StepDeclaration): number {
    this.usesByDeclaration ??= this.countUses();
    return this.usesByDeclaration.get(declaration) ?? 0;
  }

  /** The steps of every feature of the project, read once. */
  features(): readonly FeatureSteps[] {
    this.everyFeature ??= this.featureFiles().map((file) => ({ file, steps: this.stepsOf(file) }));
    return this.everyFeature;
  }

  /** The feature steps that match a condition, from every feature of the project. */
  stepsWhere(accept: (step: ResolvedStep, feature: FeatureSteps) => boolean): FeatureStepAt[] {
    return this.features().flatMap((feature) => feature.steps.filter((step) => accept(step, feature)).map((step) => ({ ...feature, step })));
  }

  /**
   * What each scenario of a feature's text plays, by the 0-based line of its heading: the use cases its steps and its
   * Background's perform, and those its `@use-case` tags name for the event it receives, as the analysis attributed
   * them for the report. Its scenarios are found as a run's are, a line typed since the analysis moving none.
   */
  playedByScenario(file: string, text: string, steps: readonly ResolvedStep[]): ReadonlyMap<number, ScenarioUseCases> {
    const known = this.playedByFeature.get(file);
    if (known?.text === text) return known.byScenario;
    const byScenario = new Map<number, ScenarioUseCases>();
    const feature = posixPath(path.relative(this.root, file));
    const models = this.analysis.models.filter((model) => model.feature === feature);
    const performedBy = (blockLine: number) => steps.filter((step) => step.inBackground || step.blockLine === blockLine).flatMap(performedIn);
    for (const run of readScenarioRunLines(text)) {
      const played = byScenario.get(run.blockLine) ?? { performed: performedBy(run.blockLine), triggered: [] };
      const descriptions = scenarioPlayedAs(models, playedScenarioOf(feature, run))?.triggered ?? [];
      const triggered = this.analysis.actions.filter((action) => descriptions.includes(action.description)).map((action) => action.name);
      byScenario.set(run.blockLine, { ...played, triggered: [...new Set([...played.triggered, ...triggered])] });
    }
    this.playedByFeature.set(file, { text, byScenario });
    return byScenario;
  }

  /** The use cases the scenario headed at this 0-based line plays, by their name, however it plays them. */
  useCasesPlayedIn(file: string, text: string, blockLine: number, steps: readonly ResolvedStep[]): string[] {
    const played = this.playedByScenario(file, text, steps).get(blockLine);
    return played === undefined ? [] : [...new Set([...played.performed, ...played.triggered])];
  }

  stepsReading(declaration: StepDeclaration): FeatureStepAt[] {
    return this.stepsWhere((step) => step.played.some(({ matches }) => matches.some((match) => match.declaration === declaration)));
  }

  textOf(file: string): string {
    return this.sources.read(file);
  }

  featureFiles(): string[] {
    return [...new Set(this.analysis.editor.occurrences.map((occurrence) => path.join(this.root, occurrence.feature)))];
  }

  stepsOf(file: string, text = this.textOf(file)): ResolvedStep[] {
    const relative = posixPath(path.relative(this.root, file));
    const playedByLine = new Map<number, Set<string>>();
    const occurrences = this.analysis.editor.occurrences.filter((occurrence) => occurrence.feature === relative);
    // Typed since the analysis, the lines no longer hold the steps it played: each is read as written until it catches up.
    const analysedAsWritten = occurrences.length > 0 && text === this.textOf(file);
    for (const occurrence of analysedAsWritten ? occurrences : []) {
      const texts = playedByLine.get(occurrence.line - 1) ?? new Set<string>();
      texts.add(occurrence.text);
      playedByLine.set(occurrence.line - 1, texts);
    }
    return readFeatureSteps(text).map((step) => {
      const played = [...(playedByLine.get(step.line) ?? new Set([step.text]))].map((playedText) => ({ text: playedText, matches: this.matchesOf(playedText) }));
      const status = worstOf(played.map(statusOf));
      const playsItsOwnText = played.every((way) => way.text === step.text) && !OUTLINE_PLACEHOLDER.test(step.text);
      const miswrittenInstant = status === 'undefined' && playsItsOwnText ? this.miswrittenInstantIn(step.text) : undefined;
      return { ...step, played, status, ...(miswrittenInstant === undefined ? {} : { miswrittenInstant }) };
    });
  }

  /** The first instant a step misspells, where a definition would read the step were it written as one. */
  private miswrittenInstantIn(text: string): WrittenInstant | undefined {
    for (const declaration of this.declarations) {
      const misspelt = this.matcher.writtenInstants(text, declaration.pattern)?.find((instant) => !instant.readable);
      if (misspelt !== undefined) return misspelt;
    }
    return undefined;
  }

  /** The instant written under this character of a step a definition reads, from the start of its text. */
  instantAt(step: ResolvedStep, offset: number): WrittenInstant | undefined {
    const declaration = step.played.find((played) => played.text === step.text)?.matches[0]?.declaration;
    if (declaration === undefined) return undefined;
    return this.matcher.writtenInstants(step.text, declaration.pattern)?.find((instant) => instant.readable && offset >= instant.start && offset < instant.end);
  }

  matchesOf(text: string): StepMatchFound[] {
    return this.declarations.flatMap((declaration) => {
      const found = this.matcher.match(text, declaration.pattern);
      return found === undefined ? [] : [{ declaration, values: found.values }];
    });
  }

  reads(text: string, pattern: StepDeclaration['pattern']): boolean {
    return this.matcher.match(text, pattern) !== undefined;
  }

  /** The actors a step names: an actor type after an article, or a name a step of its scenario presented. */
  mentionsIn(step: ResolvedStep, steps: readonly ResolvedStep[]): ActorMention[] {
    const names = this.presentedNames(step, steps);
    const mentions: ActorMention[] = [];
    for (const [name, type] of names) {
      for (const match of step.text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, 'gu'))) {
        mentions.push({ line: step.line, start: step.textStart + match.index, end: step.textStart + match.index + name.length, type, named: true });
      }
    }
    const byLength = [...this.actorTypes].sort((left, right) => right.length - left.length);
    for (const match of step.text.matchAll(/\b(?:a|an|the)\s+/giu)) {
      const after = step.text.slice(match.index + match[0].length);
      const type = byLength.find((candidate) => after.startsWith(candidate) && !/[\p{L}\p{N}_]/u.test(after.charAt(candidate.length)));
      if (type === undefined) continue;
      const start = step.textStart + match.index + match[0].length;
      mentions.push({ line: step.line, start, end: start + type.length, type, named: false });
    }
    return mentions.sort((left, right) => left.start - right.start);
  }

  mentionAt(steps: readonly ResolvedStep[], line: number, character: number): ActorMention | undefined {
    const step = steps.find((candidate) => candidate.line === line);
    if (step === undefined) return undefined;
    return this.mentionsIn(step, steps).find((mention) => character >= mention.start && character < mention.end);
  }

  isActorType(typeName: string | undefined): boolean {
    return this.matcher.isActorType(typeName);
  }

  kindOf(type: string): ActorKind | undefined {
    return this.analysis.actorKinds[type];
  }

  classOfType(type: string): string | undefined {
    return Object.entries(this.analysis.actorTypeByClass).find(([, typeName]) => typeName === type)?.[0];
  }

  classSite(className: string): DeclarationSite | undefined {
    return this.analysis.editor.sites.classes.find((site) => site.name === className);
  }

  useCaseSites(): readonly DeclarationSite[] {
    return this.analysis.editor.sites.useCases;
  }

  actorRosterSites(): readonly DeclarationSite[] {
    return this.analysis.editor.sites.actorRosters;
  }

  actorEntrySites(): readonly DeclarationSite[] {
    return this.analysis.editor.sites.actorEntries;
  }

  actorClassSites(): (DeclarationSite & { readonly type: string })[] {
    return Object.entries(this.analysis.actorTypeByClass).flatMap(([className, type]) => {
      const site = this.classSite(className);
      return site === undefined ? [] : [{ ...site, type }];
    });
  }

  /** A page with a route, of content or of refusal: a front, whose use cases are played on the screen. */
  declaresRoutedPages(): boolean {
    return (this.analysis.pages ?? []).some((page) => page.route !== undefined);
  }

  /** The content pages a use case of the screen may open first: a page a refusal lands on is where one ends. */
  routedPageSites(): (DeclarationSite & { readonly route: string })[] {
    return this.analysis.editor.sites.pages.flatMap((site) => {
      const page = (this.analysis.pages ?? []).find((candidate) => candidate.variable === site.name);
      return page?.route === undefined || page.role !== PageRole.CONTENT ? [] : [{ ...site, route: page.route }];
    });
  }

  /** The pages and layouts the project declares, each with the file a step imports it from. */
  screens(): (PageDeclaration & { readonly file: string })[] {
    return (this.analysis.pages ?? []).flatMap((page) => {
      const site = this.analysis.editor.sites.pages.find((candidate) => candidate.name === page.variable);
      return site === undefined ? [] : [{ ...page, file: site.file }];
    });
  }

  /** The events the project declares, each with the file a step imports it from. */
  declaredMessages(): (EventDeclaration & { readonly file: string })[] {
    return this.analysis.events.flatMap((event) => {
      const site = this.analysis.editor.sites.events.find((candidate) => candidate.name === event.name);
      return site === undefined ? [] : [{ ...event, file: site.file }];
    });
  }

  /** Where an event is declared: its constant, or the use case whose `message` entry declares it under its name. */
  eventSite(name: string): DeclarationSite | undefined {
    return this.analysis.editor.sites.events.find((site) => site.name === name) ?? this.useCaseSite(name);
  }

  useCaseSite(name: string): DeclarationSite | undefined {
    return this.analysis.editor.sites.useCases.find((site) => site.name === name);
  }

  action(name: string): ActionDeclaration | undefined {
    return this.analysis.actions.find((action) => action.name === name);
  }

  /** The names its scenario and its Background present, each with its actor type. */
  presentedNames(step: ResolvedStep, steps: readonly ResolvedStep[]): Map<string, string> {
    const names = new Map<string, string>();
    for (const other of steps) {
      if (!(other.inBackground || other.blockLine === step.blockLine)) continue;
      for (const { matches } of other.played) {
        const presenting = matches.find(({ declaration }) => declaration.operation === 'ActorIs');
        const [name, type] = presenting?.values ?? [];
        if (name !== undefined && type !== undefined) names.set(name, type);
      }
    }
    return names;
  }

  private countUses(): Map<StepDeclaration, number> {
    const linesByDeclaration = new Map<StepDeclaration, Set<string>>();
    for (const occurrence of this.analysis.editor.occurrences) {
      for (const { declaration } of this.matchesOf(occurrence.text)) {
        const lines = linesByDeclaration.get(declaration) ?? new Set<string>();
        lines.add(`${occurrence.feature}:${occurrence.line}`);
        linesByDeclaration.set(declaration, lines);
      }
    }
    return new Map([...linesByDeclaration].map(([declaration, lines]) => [declaration, lines.size]));
  }
}

function statusOf(played: PlayedStep): StepStatus {
  if (played.matches.length === 0) return 'undefined';
  if (played.matches.length > 1) return 'ambiguous';
  return played.matches[0]?.declaration.operation === undefined ? 'plain' : 'semantic';
}

function worstOf(statuses: readonly StepStatus[]): StepStatus {
  return statuses.reduce<StepStatus>((worst, status) => (STATUS_ORDER.indexOf(status) < STATUS_ORDER.indexOf(worst) ? status : worst), 'semantic');
}

