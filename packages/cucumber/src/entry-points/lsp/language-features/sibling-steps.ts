import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import type { SystemSite } from '../../../analysis/declarations/system-sites';
import { partOf, referencesOf } from '../workspace/touched-systems';

export interface Sibling {
  readonly declaration: StepDeclaration;
  readonly uses: number;
}

/** The steps around one part of a system: the same role first (the variants), then the others, then the rest of the system. */
export interface SiblingGroup {
  readonly system: SystemSite;
  readonly part?: string;
  readonly variants: readonly Sibling[];
  readonly counterparts: readonly Sibling[];
  readonly cousins: readonly Sibling[];
}

interface Touch {
  readonly system: SystemSite;
  readonly part?: string;
}

/** The definitions that touch what this one touches, read from the code alone, the most used first. */
export function siblingSteps(
  declaration: StepDeclaration,
  declarations: readonly StepDeclaration[],
  systems: readonly SystemSite[],
  usesOf: (declaration: StepDeclaration) => number,
): SiblingGroup[] {
  const touchesOf = (of: StepDeclaration): Touch[] =>
    referencesOf(of, systems).flatMap(({ system, path }) => {
      if (system === undefined) return [];
      const part = partOf(path);
      return [part === undefined ? { system } : { system, part }];
    });
  const others = declarations.filter((other) => other !== declaration);
  const seen = new Set<string>();
  const sibling = (other: StepDeclaration): Sibling => ({ declaration: other, uses: usesOf(other) });
  const mostUsedFirst = (left: Sibling, right: Sibling) => right.uses - left.uses;
  return touchesOf(declaration).flatMap(({ system, part }) => {
    const key = `${system.variable}|${part ?? ''}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const onSystem = others.flatMap((other) => touchesOf(other).filter((touch) => touch.system === system).map((touch) => ({ other, part: touch.part })));
    // A step on a whole external API (`api.unavailable()`) sets each of its operations; on a view, a whole-system call is
    // one of its own methods, not every part.
    const coversEveryPart = (touch: { part?: string }): boolean => touch.part === undefined && system.kind === 'ExternalAPI';
    const samePart = unique(onSystem.filter((touch) => touch.part === part || coversEveryPart(touch)).map((touch) => touch.other));
    const otherParts = unique(onSystem.filter((touch) => touch.part !== part).map((touch) => touch.other)).filter((other) => !samePart.includes(other));
    return [
      {
        system,
        ...(part === undefined ? {} : { part }),
        variants: samePart.filter((other) => other.role === declaration.role).map(sibling).sort(mostUsedFirst),
        counterparts: samePart.filter((other) => other.role !== declaration.role).map(sibling).sort(mostUsedFirst),
        cousins: otherParts.map(sibling).sort(mostUsedFirst),
      },
    ];
  });
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}
