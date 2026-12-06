import path from 'node:path';
import type { EditorProject } from '../workspace/editor-project';
import type { UseCaseOffered } from '../protocol';

/** The project's use cases, to say which one a scenario tests: those declared in the domain of its feature first. */
export function useCasesOffered(project: EditorProject, featureFile: string): UseCaseOffered[] {
  const domain = featureDomainOf(path.relative(project.root, featureFile));
  const inDomain = (name: string) => domain !== undefined && declaredIn(project.useCaseSite(name)?.file ?? '', domain);
  return project.analysis.actions
    .map((action) => ({ name: action.name, description: action.description, inDomain: inDomain(action.name) }))
    .sort((left, right) => Number(right.inDomain) - Number(left.inDomain) || left.description.localeCompare(right.description));
}

/** A feature's domain is its folder under `features/`: `features/orders/cancel.feature` is of `orders`. */
function featureDomainOf(relative: string): string | undefined {
  const parts = relative.split(path.sep);
  const at = parts.indexOf('features');
  return at === -1 || parts.length < at + 3 ? undefined : parts[at + 1];
}

function declaredIn(file: string, domain: string): boolean {
  const parts = file.split(path.sep);
  const at = parts.indexOf('domains');
  return at !== -1 && parts[at + 1] === domain;
}
