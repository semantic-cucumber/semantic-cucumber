import { OtherFormat } from '../../../support/failures/other-format';
import { numberIn, readFormat, type PersistedFormat } from '../../../support/files/persisted-format';
import type { AnalysisFacts } from '../../judgements/project/model';
import type { FrozenFacts, SourcesRevision } from './frozen-model';
import type { ScenarioRun } from './execution';
import { persistedRunOf } from './persisted-run';
import { RUN_FORMAT, type RunFile } from './run-file';
import type { GherkinStep } from '../../scenario-model';

export const FACTS_FORMAT = 3;

type ScenarioFacts = AnalysisFacts['models'][number];
type Occurrence = AnalysisFacts['unmatched'][number]['occurrence'];
type UseCaseIn<Entry> = Omit<Entry, 'action'> & { readonly useCase: string };

type PersistedScenario = Omit<ScenarioFacts, 'actions' | 'key' | 'performances' | 'triggerChoices'> & {
  readonly scenarioKey: string;
  readonly useCases: readonly string[];
  readonly performances?: readonly UseCaseIn<NonNullable<ScenarioFacts['performances']>[number]>[];
  readonly triggerChoices?: readonly UseCaseIn<NonNullable<ScenarioFacts['triggerChoices']>[number]>[];
};

type PersistedAnalysis = Omit<AnalysisFacts, 'actions' | 'models' | 'unmatched'> & {
  readonly useCases: AnalysisFacts['actions'];
  readonly models: readonly PersistedScenario[];
  readonly unmatched: readonly (Omit<AnalysisFacts['unmatched'][number], 'occurrence'> & { readonly occurrence: Omit<Occurrence, 'key'> & { readonly scenarioKey: string } })[];
};

/** A frozen model as its file holds it: the names the format promises, whatever the library calls them. */
export interface PersistedModel extends Omit<FrozenFacts, 'analysis' | 'suiteFolder'> {
  readonly format: typeof FACTS_FORMAT;
  /** The suite's folder from the project's root, where each `feature` of the file starts. A `scenarioKey` joins the parts of this file alone. */
  readonly suiteFolder: string;
  readonly analysis: PersistedAnalysis;
}

export function persistedModelOf({ analysis, suiteFolder = '', ...facts }: FrozenFacts): PersistedModel {
  const { actions, models, unmatched, ...kept } = analysis;
  const fromTheRoot = (feature: string): string => (suiteFolder === '' ? feature : `${suiteFolder}/${feature}`);
  return {
    format: FACTS_FORMAT,
    ...facts,
    suiteFolder,
    analysis: {
      ...kept,
      useCases: actions,
      models: models.map(({ actions: useCases, key, performances, triggerChoices, ...model }) => ({
        ...model,
        feature: fromTheRoot(model.feature),
        scenarioKey: key,
        useCases,
        ...(performances === undefined ? {} : { performances: performances.map(({ action, ...performance }) => ({ ...performance, useCase: action })) }),
        ...(triggerChoices === undefined ? {} : { triggerChoices: triggerChoices.map(({ action, ...choice }) => ({ ...choice, useCase: action })) }),
      })),
      unmatched: (unmatched ?? []).map(({ occurrence: { key, ...occurrence }, ...step }) => ({ ...step, occurrence: { ...occurrence, feature: fromTheRoot(occurrence.feature), scenarioKey: key } })),
    },
  };
}

/** The facts a model file holds, brought from the format it was written in; none for a content that bears no number. */
export function factsIn(content: unknown, file: string): FrozenFacts | undefined {
  const reading = readFormat(content, { ...MODEL_FORMAT, steps: { 2: (former) => fromFormat2(former, file) } });
  if (reading.kind === 'unnumbered') return undefined;
  if (reading.kind !== 'read') throw new OtherFormat(file, reading.format, FACTS_FORMAT);
  const persisted = reading.content as PersistedModel;
  const runFormat = numberIn(persisted.run, 'format');
  if (runFormat !== undefined && runFormat > RUN_FORMAT) throw new OtherFormat(file, runFormat, RUN_FORMAT);
  return factsOf(persisted);
}

const MODEL_FORMAT: PersistedFormat = { current: FACTS_FORMAT, numberOf: (content) => numberIn(content, 'format') };

/** A model written before a message was told apart from an event names the step by its former operation. */
function underItsCurrentOperation(step: GherkinStep): GherkinStep {
  return (step.operation as string) === 'EventReceived' ? { ...step, operation: 'MessageReceived' } : step;
}

function factsOf({ analysis, suiteFolder, format: _format, ...facts }: PersistedModel): FrozenFacts {
  const { useCases, models, unmatched, ...kept } = analysis;
  const fromTheSuite = (feature: string): string => (suiteFolder !== '' && feature.startsWith(`${suiteFolder}/`) ? feature.slice(suiteFolder.length + 1) : feature);
  return {
    ...facts,
    suiteFolder,
    analysis: {
      ...kept,
      actions: useCases,
      models: models.map(({ useCases: actions, scenarioKey, performances, triggerChoices, ...model }) => ({
        ...model,
        feature: fromTheSuite(model.feature),
        key: scenarioKey,
        actions,
        ...(model.gherkin === undefined ? {} : { gherkin: model.gherkin.map(underItsCurrentOperation) }),
        ...(performances === undefined ? {} : { performances: performances.map(({ useCase, ...performance }) => ({ ...performance, action: useCase })) }),
        ...(triggerChoices === undefined ? {} : { triggerChoices: triggerChoices.map(({ useCase, ...choice }) => ({ ...choice, action: useCase })) }),
      })),
      unmatched: unmatched.map(({ occurrence: { scenarioKey, ...occurrence }, ...step }) => ({ ...step, occurrence: { ...occurrence, feature: fromTheSuite(occurrence.feature), key: scenarioKey } })),
    },
  };
}

interface ModelOfFormat2 extends Omit<FrozenFacts, 'run' | 'revision' | 'suiteFolder'> {
  readonly run?: Omit<RunFile, 'format' | 'runs'> & { readonly version: number; readonly runs: readonly ScenarioRun[] };
  readonly revision?: { readonly commit: string; readonly clean: boolean };
}

/** Version 0.1.0 wrote this number for scenarios that told the roles otherwise: they are played again. */
function fromFormat2(content: unknown, file: string): PersistedModel {
  const { run, revision, ...facts } = content as ModelOfFormat2;
  if (facts.analysis.models.some((model) => model.actorSettings === undefined)) throw new OtherFormat(file, 2, FACTS_FORMAT);
  return persistedModelOf({
    ...facts,
    suiteFolder: suiteFolderAmong(facts.analysis.models, run?.runs ?? []),
    ...(run === undefined ? {} : { run: runFileOfFormat2(run) }),
    ...(revision === undefined ? {} : { revision: revisionOfFormat2(revision) }),
  });
}

function runFileOfFormat2({ version: _version, runs, ...run }: NonNullable<ModelOfFormat2['run']>): RunFile {
  return { format: RUN_FORMAT, ...run, runs: runs.map(persistedRunOf) };
}

function revisionOfFormat2({ commit, clean }: { readonly commit: string; readonly clean: boolean }): SourcesRevision {
  return { commit, branch: null, dirty: !clean };
}

/** A run named its features from the project's root, the analysis from the suite: what one has before the other. */
function suiteFolderAmong(models: readonly ScenarioFacts[], runs: readonly ScenarioRun[]): string {
  const features = new Set(models.map((model) => model.feature));
  const played = [...new Set(runs.map((run) => run.feature))].filter((feature) => !features.has(feature) && !feature.startsWith('../'));
  const foldersBefore = (feature: string): string[] => [...feature.matchAll(/\//g)].map(({ index }) => index).filter((index) => features.has(feature.slice(index + 1))).map((index) => feature.slice(0, index));
  const [first = [], ...others] = played.map(foldersBefore);
  return first.find((folder) => others.every((folders) => folders.includes(folder))) ?? '';
}
