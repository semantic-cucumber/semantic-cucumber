/** The lasting branches, in the order a project shows them, each under the names teams give it. */
const LASTING_BRANCHES: readonly (readonly string[])[] = [['main', 'master'], ['dev', 'develop'], ['test', 'rec', 'recette']];

/** A branch that has a run kept, and when it ran last. */
export interface RanBranch {
  readonly track: string;
  readonly at: string;
}

export interface BranchOrder {
  /** The branch checked out, run or not, then the lasting branches that ran. */
  readonly leading: readonly string[];
  /** The other branches that ran, the last played first. */
  readonly others: readonly string[];
}

/** The branches a project shows its runs of; a branch its repository no longer knows is left out, never the one checked out. */
export function orderBranches({ current, ran, known }: { readonly current?: string; readonly ran: readonly RanBranch[]; readonly known?: ReadonlySet<string> }): BranchOrder {
  const shown = ran.filter(({ track }) => track !== current && (known === undefined || known.has(track)));
  const lasting = LASTING_BRANCHES.flatMap((names) => shown.filter(({ track }) => names.includes(track)).map(({ track }) => track));
  const others = shown
    .filter(({ track }) => !lasting.includes(track))
    .sort((left, right) => right.at.localeCompare(left.at))
    .map(({ track }) => track);
  return { leading: current === undefined ? lasting : [current, ...lasting], others };
}
