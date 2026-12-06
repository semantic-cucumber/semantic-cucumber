export interface Difference {
  readonly path: string;
  readonly rebuilt: unknown;
  readonly frozen: unknown;
}

export interface BranchDifferences {
  readonly branch: string;
  readonly count: number;
  readonly paths: readonly string[];
}

export function differencesBetween(rebuilt: unknown, frozen: unknown, path = ''): Difference[] {
  if (Array.isArray(rebuilt) && Array.isArray(frozen)) {
    const length = Math.max(rebuilt.length, frozen.length);
    return Array.from({ length }, (_, index) => differencesBetween(rebuilt[index], frozen[index], `${path}[${index}]`)).flat();
  }
  if (isRecord(rebuilt) && isRecord(frozen)) {
    const keys = [...new Set([...Object.keys(rebuilt), ...Object.keys(frozen)])];
    return keys.flatMap((key) => differencesBetween(rebuilt[key], frozen[key], path === '' ? key : `${path}.${key}`));
  }
  return Object.is(rebuilt, frozen) ? [] : [{ path, rebuilt, frozen }];
}

export function differencesByBranch(differences: readonly Difference[]): BranchDifferences[] {
  const branches = new Map<string, { count: number; paths: Set<string> }>();
  for (const difference of differences) {
    const branch = /^[^.[]*/.exec(difference.path)?.[0] ?? difference.path;
    const entry = branches.get(branch) ?? { count: 0, paths: new Set<string>() };
    entry.count += 1;
    entry.paths.add(difference.path.replace(/\[\d+\]/g, '[]'));
    branches.set(branch, entry);
  }
  return [...branches].map(([branch, { count, paths }]) => ({ branch, count, paths: [...paths] }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
