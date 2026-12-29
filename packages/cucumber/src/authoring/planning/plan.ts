import fs from 'node:fs';
import path from 'node:path';
import { initSourceOf, type SemanticsLayout } from '../templates/layout';
import { kebabCase, pascalCase, systemNameOf, wordsOf } from './naming';
import { actorsModuleOf } from '../../support/module-specifier';
import { indentOfSource } from '../source/source-indent';
import { registerInInit, addTableToView, isListed, specifierFrom, type Registration } from '../source/registration';
import type { ActorRequest, DatabaseViewRequest, GenerationRequest, InitSetup, PageRequest, SystemRequest, TableRequest } from './request';
import { actorSource, databaseViewSource, initSource, pageConstant, pageSource, systemSource, tableParts, type Indent } from '../templates/templates';

export interface FileWrite {
  readonly file: string;
  readonly content: string;
  readonly created: boolean;
}

/** What a generation writes, and what it could not write safely and leaves to the person. */
export interface GenerationPlan {
  readonly writes: readonly FileWrite[];
  /** Lines to add by hand: an `init.ts` absent, or of a shape the edit does not recognise. */
  readonly manual: readonly ManualStep[];
}

export interface ManualStep {
  readonly file: string;
  readonly lines: readonly string[];
}

export class FileExistsError extends Error {
  constructor(readonly file: string) {
    super(`${file} already exists: nothing was written.`);
  }
}

/** A second declaration under a name init.ts lists already: a class left unused, and a second import of its name. */
export class ActorDeclaredError extends Error {
  constructor(
    readonly actor: string,
    readonly file: string,
  ) {
    super(`${actor} is already declared in ${file}: nothing was written.`);
  }
}

export function planGeneration(request: GenerationRequest, layout: SemanticsLayout): GenerationPlan {
  // A project without init.ts gets one, then the generation lists its declaration in it as usual.
  const started = planInitStart(request.init, layout);
  const from = started === undefined ? layout : { ...layout, initFile: started.file };
  const plan = planDeclaration(request, from, started);
  return started === undefined || plan.writes.some((write) => write.file === started.file)
    ? plan
    : { ...plan, writes: [...plan.writes, started] };
}

function planDeclaration(request: GenerationRequest, layout: SemanticsLayout, started: FileWrite | undefined): GenerationPlan {
  switch (request.kind) {
    case 'actor':
      return planActor(request, layout, started);
    case 'system':
      return planSystem(request, layout, started);
    case 'table':
      return planTable(request, layout, started);
    case 'view':
      return planView(request, layout, started);
    case 'page':
      return planPage(request, layout, started);
  }
}

export function planInitStart(setup: InitSetup | undefined, layout: SemanticsLayout): FileWrite | undefined {
  if (setup === undefined || layout.initFile !== undefined) return undefined;
  return newFile(path.join(layout.semanticsDir, 'init.ts'), initSource(setup, '  '));
}

export function applyPlan(plan: GenerationPlan): void {
  for (const write of plan.writes) {
    fs.mkdirSync(path.dirname(write.file), { recursive: true });
    fs.writeFileSync(write.file, write.content);
  }
}

/** `started`: the `init.ts` planned so far, which the actor is listed in rather than in the one on disk. */
export function planActor(request: ActorRequest, layout: SemanticsLayout, started?: FileWrite): GenerationPlan {
  const key = actorKey(request.name);
  refuseDeclaredActor(request.name, key, layout, started);
  if (request.actorKind === 'Anonymous') {
    const initFile = declarationFile(request, layout.semanticsDir);
    return withRegistration(layout, undefined, { property: 'actors', entry: `${key}: Actors.Anonymous`, importName: 'Actors', file: initFile, specifier: actorsModuleOf(request.infra) }, started);
  }
  const file = declarationFile(request, layout.semanticsDir);
  const className = pascalCase(request.name);
  return withRegistration(layout, newFile(file, actorSource(request.name, request.actorKind, request.infra)), {
    property: 'actors',
    entry: `${key}: ${className}`,
    importName: className,
    file,
  }, started);
}

function refuseDeclaredActor(name: string, key: string, layout: SemanticsLayout, started: FileWrite | undefined): void {
  const initFile = started?.file ?? layout.initFile;
  if (initFile === undefined) return;
  const source = started?.content ?? fs.readFileSync(initFile, 'utf8');
  if (isListed(source, 'actors', key)) throw new ActorDeclaredError(name, initFile);
}

/** The name the sentences give the actor, the key `{actor}` resolves: `'order manager'`. */
export function actorKey(name: string): string {
  const phrase = wordsOf(name).join(' ');
  return /^[a-z][a-z0-9]*$/.test(phrase) ? phrase : `'${phrase}'`;
}

// A view registers itself when its module loads: init.ts lists nothing.
function planSystem(request: SystemRequest, layout: SemanticsLayout, started?: FileWrite): GenerationPlan {
  const file = declarationFile(request, layout.semanticsDir);
  const content = systemSource(systemNameOf(request.name), request.family, request.withBehaviour, indentOf(layout));
  return withoutRegistration(newFile(file, content), started);
}

function planTable(request: TableRequest, layout: SemanticsLayout, started?: FileWrite): GenerationPlan {
  const existing = layout.databaseViews.find(
    (view) => view.name === kebabCase(request.view) && (request.domain === undefined || view.domain === request.domain),
  );

  if (existing !== undefined) {
    const source = fs.readFileSync(existing.file, 'utf8');
    const updated = addTableToView(source, request.table);
    if (updated === undefined) {
      return { writes: [], manual: [{ file: existing.file, lines: [tableParts(request.table, request.store).declaration] }] };
    }
    return { writes: updated === source ? [] : [{ file: existing.file, content: updated, created: false }], manual: [] };
  }

  const file = declarationFile(request, layout.semanticsDir);
  return withoutRegistration(newFile(file, databaseViewSource(kebabCase(request.view), request.table, indentOf(layout), request.store)), started);
}

function planView(request: DatabaseViewRequest, layout: SemanticsLayout, started?: FileWrite): GenerationPlan {
  const view = kebabCase(request.view);
  const file = declarationFile(request, layout.semanticsDir);
  return withoutRegistration(newFile(file, databaseViewSource(view, undefined, indentOf(layout), request.store, request.database)), started);
}

function planPage(request: PageRequest, layout: SemanticsLayout, started?: FileWrite): GenerationPlan {
  const file = declarationFile(request, layout.semanticsDir);
  const constant = pageConstant(request.name);
  return withRegistration(layout, newFile(file, pageSource(request.name, request.route, request.scope, request, indentOf(layout))), {
    property: 'pages',
    entry: constant,
    importName: constant,
    file,
  }, started);
}

/** Where a declaration goes in semantics/: one rule, read by the planner and by what shows it beforehand. */
export function declarationFile(request: GenerationRequest, semanticsDir: string): string {
  switch (request.kind) {
    case 'actor':
      // An anonymous actor has no class: init.ts declares it.
      return request.actorKind === 'Anonymous' ? path.join(semanticsDir, 'init.ts') : path.join(semanticsDir, 'actors', `${kebabCase(request.name)}.actor.ts`);
    case 'system':
      return path.join(declarationsDir(semanticsDir, request.domain), `${kebabCase(request.name)}.ts`);
    case 'table':
    case 'view':
      return path.join(declarationsDir(semanticsDir, request.domain), `${kebabCase(request.view)}.db.ts`);
    case 'page':
      return path.join(semanticsDir, 'pages', `${kebabCase(request.name)}.page.ts`);
  }
}

function declarationsDir(semanticsDir: string, domain: string | undefined): string {
  return domain === undefined
    ? path.join(semanticsDir, 'systems')
    : path.join(semanticsDir, 'domains', domain, 'views');
}

function newFile(file: string, content: string): FileWrite {
  if (fs.existsSync(file)) throw new FileExistsError(file);
  return { file, content, created: true };
}

/** The declaration alone, with the `init.ts` a first generation started when there is one. */
function withoutRegistration(write: FileWrite, started?: FileWrite): GenerationPlan {
  return { writes: started === undefined ? [write] : [write, started], manual: [] };
}

/** `write`: the declaration's own file, none for what init.ts declares in place. */
function withRegistration(
  layout: SemanticsLayout,
  write: FileWrite | undefined,
  registration: Registration,
  started?: FileWrite,
): GenerationPlan {
  const own = write === undefined ? [] : [write];
  const initFile = layout.initFile ?? path.join(layout.semanticsDir, 'init.ts');
  const manual: ManualStep = {
    file: initFile,
    lines: [
      `import { ${registration.importName} } from '${registration.specifier ?? specifierFrom(initFile, registration.file)}';`,
      `initSemantics({ ${registration.property}: ${registration.property === 'pages' ? `[…, ${registration.entry}]` : `{ …, ${registration.entry} }`} })`,
    ],
  };
  if (layout.initFile === undefined) return { writes: own, manual: [manual] };

  const source = started?.content ?? fs.readFileSync(layout.initFile, 'utf8');
  const registered = registerInInit(source, layout.initFile, registration);
  if (registered === undefined) return { writes: own, manual: [manual] };
  return {
    writes:
      registered === source && started === undefined
        ? own
        : [...own, { file: layout.initFile, content: registered, created: started?.created ?? false }],
    manual: [],
  };
}

/** The project's indentation, read from `init.ts`: two spaces when nothing says otherwise. */
function indentOf(layout: SemanticsLayout): Indent {
  return indentOfSource(initSourceOf(layout)) ?? '  ';
}

