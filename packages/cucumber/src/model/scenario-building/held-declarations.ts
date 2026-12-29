import type { StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { FactCheckDeclaration } from '../../analysis/phrases/observed-reads';
import { FACET_OF_VERB, type CheckVerb } from '../../vocabulary/steps/fact-verbs';
import type { HeldCheck, HeldPhrase, HeldTarget } from '../facts/run/held-systems';
import type { ObservedReference, ResolvedCheck, ResolvedDeclaration, ResolvedDependency } from './resolved-declaration';
import type { SystemResolver } from './system-resolver';

// An identifier that already names what the run holds stays: the report's labels must not change for it.
export function withHeldPhrases(declarations: readonly StepDeclaration[], phrases: readonly HeldPhrase[], resolver: SystemResolver): ResolvedDeclaration[] {
  return declarations.map((declaration) => {
    const held = phrases.find((phrase) => phrase.phrase === declaration.source && phrase.operation === declaration.operation);
    return held === undefined ? declaration : withHeldPhrase(declaration, held, resolver);
  });
}

function withHeldPhrase(declaration: StepDeclaration, { facets, checks }: HeldPhrase, resolver: SystemResolver): ResolvedDeclaration {
  const resolved = new HeldReferences(resolver);
  const heldFacets = resolved.facetsOf(declaration.facets ?? [], facets);
  const heldChecks = resolved.checksOf(declaration.checks ?? [], checks);
  const deps = declaration.deps === undefined ? undefined : resolved.dependenciesOf(declaration.deps, declaration.facets ?? [], facets);
  return {
    ...declaration,
    ...(heldFacets.length === 0 ? {} : { facets: heldFacets }),
    ...(heldChecks.length === 0 ? {} : { checks: heldChecks }),
    ...(deps === undefined ? {} : { deps }),
  };
}

class HeldReferences {
  constructor(private readonly resolver: SystemResolver) {}

  facetsOf(written: readonly string[], held: readonly (readonly HeldTarget[])[]): ObservedReference[] {
    if (held.length === 0) return [...written];
    if (held.length === written.length) {
      return held.flatMap((targets, rank) => (targets.length === 0 ? [written[rank]!] : targets.map((target) => this.referenceTo(target, written[rank]))));
    }
    const attributed = held.flat();
    const isKept = this.keptBeside(attributed, held.some((targets) => targets.length === 0));
    return [...attributed.map((target) => this.referenceTo(target, this.namingAmong(written, target))), ...written.filter(isKept)];
  }

  // By rank only when the counts agree: a form the sources' reading skips shifts every check after it.
  checksOf(written: readonly FactCheckDeclaration[], held: readonly HeldCheck[]): ResolvedCheck[] {
    if (held.length === 0) return [...written];
    if (held.length === written.length) {
      return held.flatMap((check, rank) => (check.targets.length === 0 ? [written[rank]!] : this.heldChecksOf(check, () => written[rank])));
    }
    const attributed = held.flatMap((check) => check.targets.map((target) => facetRead(target, check.verb)));
    const unattributed = new Set(held.filter((check) => check.targets.length === 0).map((check) => check.verb));
    const writtenNaming = (target: HeldTarget): FactCheckDeclaration | undefined => written.find((check) => this.names(check.observes, target));
    return [
      ...held.flatMap((check) => this.heldChecksOf(check, writtenNaming)),
      ...written.filter((check) => this.keptBeside(attributed, unattributed.has(check.verb))(check.observes)),
    ];
  }

  private namingAmong(written: readonly string[], target: HeldTarget): string | undefined {
    return written.find((identifier) => this.names(identifier, target));
  }

  // Which written one stands for a target no view holds cannot be told when the counts differ.
  private keptBeside(attributed: readonly HeldTarget[], someUnattributed: boolean): (written: string) => boolean {
    return (written) =>
      this.isOnScreen(written) || (someUnattributed && this.resolver.targetOf(written).isDeclared && !attributed.some((target) => this.names(written, target)));
  }

  dependenciesOf(
    dependencies: NonNullable<StepDeclaration['deps']>,
    written: readonly string[],
    held: readonly (readonly HeldTarget[])[],
  ): ResolvedDependency[] {
    if (held.length !== written.length) return [...dependencies];
    return dependencies.map((dependency) => {
      const rank = written.findIndex((identifier) => dependency.op === identifier || dependency.op.startsWith(`${identifier}.`));
      const facet = held[rank]?.[0];
      if (facet === undefined) return dependency;
      const operation = dependency.op.slice(written[rank]!.length + 1);
      const target = operation === '' ? facet : { system: facet.system, operation };
      if (operation !== '' && !this.resolver.targetOf(target).operation) return dependency;
      return { ...dependency, op: this.referenceTo(target, dependency.op) };
    });
  }

  private heldChecksOf({ verb, targets, absent: saidAbsent }: HeldCheck, writtenFor: (target: HeldTarget) => FactCheckDeclaration | undefined): ResolvedCheck[] {
    return targets.map((target) => {
      const read = facetRead(target, verb);
      const written = writtenFor(read);
      const absent = saidAbsent === true || (written?.verb === verb && written.absent === true);
      return { verb, observes: this.referenceTo(read, written?.observes), ...(absent ? { absent: true as const } : {}) };
    });
  }

  private referenceTo(target: HeldTarget, written?: string): ObservedReference {
    return written !== undefined && this.names(written, target) ? written : target;
  }

  private names(written: string, target: HeldTarget): boolean {
    const read = this.resolver.targetOf(written);
    return read.isDeclared && read.system === target.system && read.slice === target.slice && read.operation?.operation === target.operation && read.subject === target.subject;
  }

  private isOnScreen(identifier: string): boolean {
    return this.resolver.targetOf(identifier).family?.family === 'ui';
  }
}

function facetRead(target: HeldTarget, verb: CheckVerb): HeldTarget {
  const facet = FACET_OF_VERB[verb];
  return facet === undefined || target.slice === undefined ? target : { ...target, slice: `${target.slice}.${facet}` };
}
