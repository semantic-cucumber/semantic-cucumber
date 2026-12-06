import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import type { SystemSite } from '../../../analysis/declarations/system-sites';

/** A system a step names, and the path it reads in it: `customersDb` and `tables.customers.created`. */
export interface TouchedReference {
  readonly root: string;
  readonly path: readonly string[];
  /** Absent when the name leads to no declared system. */
  readonly system?: SystemSite;
}

/** The verbs a reference ends with: they say how the part is observed, not which part. */
const OBSERVATIONS = new Set(['created', 'updated', 'removed', 'deleted', 'changed', 'published', 'consumed', 'received', 'sent']);

const CONTAINERS: Readonly<Record<string, string>> = {
  tables: 'table',
  collections: 'collection',
  keys: 'key',
  topics: 'topic',
  messages: 'message',
  operations: 'operation',
};

/** What a declaration sets up or checks: each `.applyIn` system, each check of a fact, what it observes, each stub. */
export function referencesOf(declaration: StepDeclaration, systems: readonly SystemSite[]): TouchedReference[] {
  const written = [
    ...(declaration.facets ?? []),
    ...(declaration.checks ?? []).map((check) => check.observes),
    ...(declaration.observes === undefined ? [] : [declaration.observes]),
    ...(declaration.deps ?? []).map((dependency) => dependency.op),
  ];
  return [...new Set(written)].map((reference) => {
    const [root = '', ...path] = reference.split('.');
    const system = systems.find((site) => site.variable === root);
    return { root, path, ...(system === undefined ? {} : { system }) };
  });
}

/** `tables.customers.created` → `table customers · created`; nothing for the system as a whole. */
export function facetOf(path: readonly string[]): string | undefined {
  if (path.length === 0) return undefined;
  const parts: string[] = [];
  for (let index = 0; index < path.length; index++) {
    const container = CONTAINERS[path[index] ?? ''];
    const next = path[index + 1];
    if (container !== undefined && next !== undefined) {
      parts.push(`${container} ${next}`);
      index++;
    } else {
      parts.push(path[index] ?? '');
    }
  }
  return parts.join(' · ');
}

/** The part a reference poses, its observation left out: `tables.customers`; undefined for the whole system. */
export function partOf(path: readonly string[]): string | undefined {
  const part = OBSERVATIONS.has(path.at(-1) ?? '') ? path.slice(0, -1) : path;
  return part.length === 0 ? undefined : part.join('.');
}

/** A Given that stubs an external API's operation poses a dependency, not a state. */
export function stubsAnExternalApi(references: readonly TouchedReference[]): boolean {
  return references.some((reference) => reference.system?.kind === 'ExternalAPI' && reference.path.length > 0);
}
