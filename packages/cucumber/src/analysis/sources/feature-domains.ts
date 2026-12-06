const FEATURES_FOLDER = 'features';

/** The domain of what belongs to none: a transverse use case, an event no feature folder owns. */
export const NO_DOMAIN = '—';

/**
 * The domains of a suite: the first folders under `features/`. A feature at the root of `features/`, or every
 * feature of a flat one, belongs to a single domain named after the project.
 */
export class FeatureDomains {
  private readonly rootDepthOf: (segments: readonly string[]) => number;
  private readonly singleDomain: string;
  private readonly found: readonly string[];

  constructor(
    private readonly features: readonly string[],
    projectName: string,
  ) {
    this.rootDepthOf = rootDepthFinder(features.map(segmentsOf));
    this.singleDomain = withoutScope(projectName);
    this.found = [...new Set(features.flatMap((feature) => this.folderOf(feature) ?? []))].sort();
  }

  of(feature: string): string {
    return this.folderOf(feature) ?? this.singleDomain;
  }

  folders(): readonly string[] {
    return this.found;
  }

  /** Every domain a feature falls in: the folders, and the one named after the project when a feature is outside them. */
  names(): readonly string[] {
    return [...new Set(this.features.map((feature) => this.of(feature)))].sort();
  }

  get flat(): boolean {
    return this.found.length === 0;
  }

  private folderOf(feature: string): string | undefined {
    const segments = segmentsOf(feature);
    const depth = this.rootDepthOf(segments);
    return segments.length > depth + 1 ? segments[depth] : undefined;
  }
}

function segmentsOf(feature: string): string[] {
  return feature.split(/[\\/]/u).filter((segment) => segment.length > 0);
}

// The folder named features/ when every feature is under one, else the folder holding them all.
function rootDepthFinder(paths: readonly (readonly string[])[]): (segments: readonly string[]) => number {
  if (paths.length > 0 && paths.every((segments) => segments.slice(0, -1).includes(FEATURES_FOLDER))) {
    return (segments) => segments.indexOf(FEATURES_FOLDER) + 1;
  }
  const common = commonFolderDepth(paths);
  return () => common;
}

function commonFolderDepth(paths: readonly (readonly string[])[]): number {
  const [first, ...others] = paths;
  if (first === undefined) return 0;
  let depth = 0;
  while (depth < first.length - 1 && others.every((segments) => segments.length - 1 > depth && segments[depth] === first[depth])) depth += 1;
  return depth;
}

function withoutScope(packageName: string): string {
  return packageName.replace(/^@[^/]+\//u, '');
}

/** A folder of `semantics/domains/` that `features/` has not: its use cases would make a domain without scenarios. */
export interface OrphanDomain {
  readonly domain: string;
  readonly directory: string;
}

/** The domains of the sources (`…/domains/<d>/…`) that are not folders of `features/`, once each. */
export function orphanDomains(sourceFiles: readonly string[], domains: FeatureDomains): OrphanDomain[] {
  const byDomain = new Map<string, OrphanDomain>();
  for (const file of sourceFiles) {
    const segments = file.split(/[\\/]/u);
    const at = segments.indexOf('domains');
    const domain = at >= 0 ? segments[at + 1] : undefined;
    if (domain === undefined || at + 2 >= segments.length || domains.folders().includes(domain) || byDomain.has(domain)) continue;
    byDomain.set(domain, { domain, directory: segments.slice(0, at + 2).join('/') });
  }
  return [...byDomain.values()].sort((a, b) => a.domain.localeCompare(b.domain));
}
