import fs from 'node:fs';
import path from 'node:path';
import { initSourceOf, type SemanticsLayout } from '../../../../authoring/templates/layout';
import { planInitStart, type FileWrite, type GenerationPlan } from '../../../../authoring/planning/plan';
import { specifierFrom } from '../../../../authoring/source/registration';
import type { InitSetup } from '../../../../authoring/planning/request';
import { addImport } from '../../../../authoring/source/source-edits';
import { sourceStyleOf } from '../../../../authoring/source/source-style';
import { eventsFileOf, withEventDeclared, type NewEvent } from '../../../../authoring/templates/event-source';
import { blankLineBeforeExec, eventUseCaseSource, uiUseCaseSource, useCaseSource, type HttpAccess } from '../../../../authoring/templates/use-case-source';
import type { UseCaseProject } from './use-case-project';

export type { NewEvent } from '../../../../authoring/templates/event-source';

export type UseCaseTrigger =
  | {
      readonly kind: 'http';
      readonly route: string;
      readonly access: HttpAccess;
    }
  | {
      readonly kind: 'ui';
      /** The constant of the page `exec` opens first. */
      readonly page: string;
      readonly route: string;
      readonly access: HttpAccess;
    }
  | { readonly kind: 'event'; readonly event: string; readonly newEvent?: NewEvent };

type HttpTrigger = Extract<UseCaseTrigger, { kind: 'http' }>;
type ScreenTrigger = Extract<UseCaseTrigger, { kind: 'ui' }>;
type EventTrigger = Extract<UseCaseTrigger, { kind: 'event' }>;

export interface UseCaseAnswers {
  readonly description: string;
  readonly name: string;
  /** None in a project its features do not split into domains. */
  readonly domain?: string;
  readonly trigger: UseCaseTrigger;
  /** How to start `init.ts`, in a project that has none yet. */
  readonly init?: InitSetup;
}

function styleModelOf(project: UseCaseProject, layout: SemanticsLayout): string {
  const firstUseCasesFile = project.useCases[0]?.file;
  return firstUseCasesFile === undefined ? initSourceOf(layout) : fs.readFileSync(firstUseCasesFile, 'utf8');
}

const LIBRARY = '@semantic-cucumber/cucumber';
const USE_CASES_FILE = 'use-cases.ts';

/** A use cases file as it is being written: what it imports so far, and where it lives, for the imports to come. */
interface UseCasesFile {
  readonly file: string;
  readonly source: string;
}

interface Declared {
  readonly source: string;
  readonly declaration: string;
}

/** The use case, in the use cases file of its domain, created or completed; `init.ts` started in a project that has none. */
export function planUseCase(answers: UseCaseAnswers, project: UseCaseProject, layout: SemanticsLayout): GenerationPlan {
  const file = useCasesFileOf(answers.domain, project, layout.semanticsDir);
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
  const model = before ?? styleModelOf(project, layout);
  const { trigger } = answers;
  const init = planInitStart(answers.init, layout);
  const { source, declaration } = declared(answers, { file, source: addImport(before ?? '', 'UseCases', LIBRARY) }, model, project, layout);

  const written: FileWrite = { file, content: `${source.trimEnd()}\n\n${declaration}\n`, created: before === undefined };
  const events = trigger.kind === 'event' && trigger.newEvent !== undefined ? [newEventWrite(trigger.newEvent, layout.semanticsDir)] : [];
  return { writes: [written, ...events, ...(init === undefined ? [] : [init])], manual: [] };
}

function declared(answers: UseCaseAnswers, into: UseCasesFile, model: string, project: UseCaseProject, layout: SemanticsLayout): Declared {
  const { trigger } = answers;
  if (trigger.kind === 'http') return declaredOverHttp(answers, trigger, into, model);
  if (trigger.kind === 'ui') return declaredOnScreen(answers, trigger, into, model, project);
  return declaredOnEvent(answers, trigger, into, model, project, layout.semanticsDir);
}

function declaredOverHttp(answers: UseCaseAnswers, trigger: HttpTrigger, into: UseCasesFile, model: string): Declared {
  const spec = { name: answers.name, description: answers.description, route: trigger.route, access: trigger.access };
  return { source: into.source, declaration: useCaseSource(spec, sourceStyleOf(model), blankLineBeforeExec(model)) };
}

/** The page it opens, imported unless the file declares it. */
function declaredOnScreen(answers: UseCaseAnswers, trigger: ScreenTrigger, into: UseCasesFile, model: string, project: UseCaseProject): Declared {
  const { file } = into;
  const pageFile = project.pages.find((page) => page.name === trigger.page)?.file;
  const source = pageFile !== undefined && pageFile !== file ? addImport(into.source, trigger.page, specifierFrom(file, pageFile, into.source)) : into.source;
  const spec = { name: answers.name, description: answers.description, page: { name: trigger.page, route: trigger.route }, access: trigger.access };
  return { source, declaration: uiUseCaseSource(spec, sourceStyleOf(model)) };
}

function declaredOnEvent(answers: UseCaseAnswers, trigger: EventTrigger, into: UseCasesFile, model: string, project: UseCaseProject, semanticsDir: string): Declared {
  const { file } = into;
  const eventFile = trigger.newEvent === undefined ? project.events.find((candidate) => candidate.name === trigger.event)?.file : eventsFileOf(trigger.newEvent.producer, semanticsDir);
  const source = eventFile !== undefined && eventFile !== file ? addImport(into.source, trigger.event, specifierFrom(file, eventFile, into.source)) : into.source;
  return { source, declaration: eventUseCaseSource(answers.name, answers.description, trigger.event, sourceStyleOf(model)) };
}

function newEventWrite(event: NewEvent, semanticsDir: string): FileWrite {
  const file = eventsFileOf(event.producer, semanticsDir);
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
  return { file, content: withEventDeclared(before, event), created: before === undefined };
}

/** The file of its domain that already declares use cases, else `domains/<domain>/use-cases.ts`; without a domain, the project's. */
function useCasesFileOf(domain: string | undefined, project: UseCaseProject, semanticsDir: string): string {
  const folder = domain === undefined ? semanticsDir : path.join(semanticsDir, 'domains', domain);
  return project.useCases.find((useCase) => path.dirname(useCase.file) === folder)?.file ?? path.join(folder, USE_CASES_FILE);
}
