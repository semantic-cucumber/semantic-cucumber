/** A service of an application, with the branch its run was read on; none before a run, or when it cannot be told. */
export interface BranchedService {
  readonly name: string;
  readonly branch?: string;
}

/** A branch and the services read on it. */
export interface ServicesOnBranch {
  readonly branch: string;
  readonly services: readonly string[];
}

/**
 * The services of an application by the branch each is read on, when they are not all read on one: the map then
 * joins runs of different branches, and a hole may come from that gap rather than from a missing test. Each service
 * keeps its own rule — its branch checked out, else the one last measured —, which this only says.
 */
export function branchesApart(services: readonly BranchedService[]): ServicesOnBranch[] | undefined {
  const byBranch = new Map<string, string[]>();
  for (const { name, branch } of services) if (branch !== undefined) byBranch.set(branch, [...(byBranch.get(branch) ?? []), name]);
  return byBranch.size < 2 ? undefined : [...byBranch].map(([branch, names]) => ({ branch, services: names }));
}
