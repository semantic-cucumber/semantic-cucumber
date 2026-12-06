import type { StepDeclaration } from '../../../../../../src/analysis/declarations/step-declarations';
import type { SystemSite } from '../../../../../../src/analysis/declarations/system-sites';

/** How a definition is written, read by the analysis: what the assistant has to know how to write. */
export interface WritingFamily {
  /** The builder and the form of its body: `State · applyIn SqlDatabase`, `Fact · createdIn SqlDatabase`. */
  readonly family: string;
  /** What its phrase says, each covered once per family: `{actor}`, `{type of actor}`, `quoted value`… */
  readonly traits: readonly string[];
}

/** What a step read by the definition carries under it. */
export interface StepArgument {
  readonly table: boolean;
  readonly docString: boolean;
}

const VALUE_TYPES = new Set(['string', 'word', 'int', 'float', 'bigdecimal', 'double', 'byte', 'short', 'long']);

export function writingFamilyOf(declaration: StepDeclaration, systems: readonly SystemSite[], actorTypes: readonly string[], argument: StepArgument): WritingFamily {
  return { family: [declaration.operation ?? declaration.role, ...bodyForm(declaration, systems)].join(' · '), traits: traitsOf(declaration, systems, actorTypes, argument) };
}

function bodyForm(declaration: StepDeclaration, systems: readonly SystemSite[]): string[] {
  const kindOf = (identifier: string) => systems.find((system) => system.variable === identifier.split('.')[0])?.kind ?? 'not a system';
  const facets = (declaration.facets ?? []).map((facet) => `applyIn ${kindOf(facet)}${facet.includes('.') ? ' operation' : ''}`);
  const checks = (declaration.checks ?? []).map((check) => `${check.verb} ${kindOf(check.observes)}`);
  const performs = declaration.performs === undefined ? [] : [declaration.performsTrigger === undefined ? 'performs' : 'performs by'];
  const actsOnScreen = declaration.operation === 'ActorPerforms' && declaration.performs === undefined ? ['acts on the screen'] : [];
  const receives = declaration.receives === undefined ? [] : ['deliver'];
  return [...new Set([...facets, ...checks].sort()), ...performs, ...actsOnScreen, ...receives];
}

function traitsOf(declaration: StepDeclaration, systems: readonly SystemSite[], actorTypes: readonly string[], argument: StepArgument): string[] {
  const pattern = String(declaration.pattern);
  const slots = [...pattern.matchAll(/\{([^}]*)\}/g)].map((match) => {
    const [name = '', type = name] = (match[1] ?? '').split(':');
    return { name, type };
  });
  const isActor = (slot: { name: string; type: string }) => slot.type === 'actor' || actorTypes.includes(slot.type);
  const values = slots.filter((slot) => !isActor(slot));
  const words = new Set(pattern.toLowerCase().match(/[a-z]+/g) ?? []);
  const touched = new Set([...(declaration.facets ?? []), ...(declaration.checks ?? []).map((check) => check.observes)].map((identifier) => identifier.split('.')[0]));
  const touchedParts = systems.filter((system) => touched.has(system.variable)).flatMap((system) => (system.parts ?? []).map((part) => part.split('.').at(-1)!.toLowerCase()));
  return [
    ...(slots.some((slot) => slot.type === 'actor') ? ['{actor}'] : []),
    ...(slots.some((slot) => slot.type !== 'actor' && actorTypes.includes(slot.type)) ? ['{type of actor}'] : []),
    ...(!slots.some(isActor) && actorTypes.some((type) => new RegExp(`\\b${type}\\b`).test(pattern)) ? ['actor in clear'] : []),
    ...(values.some((slot) => /^(string|word)$/.test(slot.type)) ? ['quoted value'] : []),
    ...(values.some((slot) => VALUE_TYPES.has(slot.type) && !/^(string|word)$/.test(slot.type)) ? ['number'] : []),
    ...(values.some((slot) => slot.type === 'resource' || slot.type === 'scope') ? ['resource or scope'] : []),
    ...(values.some((slot) => !VALUE_TYPES.has(slot.type) && slot.type !== 'resource' && slot.type !== 'scope') ? ['type of the suite'] : []),
    ...(/\(|\//.test(pattern.replace(/\{[^}]*\}/g, '')) ? ['optional or alternative text'] : []),
    ...(touchedParts.some((part) => words.has(part) || words.has(part.replace(/s$/, ''))) ? ['names a table'] : []),
    ...(argument.table ? ['data table'] : []),
    ...(argument.docString ? ['doc string'] : []),
  ];
}

/** One definition per family and trait not covered yet, the shortest phrase first: each trait seen once per family. */
export function representativesOf<Candidate extends { readonly writing: WritingFamily; readonly pattern: string }>(candidates: readonly Candidate[]): Candidate[] {
  const chosen: Candidate[] = [];
  const covered = new Set<string>();
  const byFamily = new Map<string, Candidate[]>();
  for (const candidate of candidates) byFamily.set(candidate.writing.family, [...(byFamily.get(candidate.writing.family) ?? []), candidate]);
  for (const [family, members] of [...byFamily].sort(([first], [second]) => first.localeCompare(second))) {
    const ordered = [...members].sort((first, second) => first.pattern.length - second.pattern.length);
    const wanted = new Set(members.flatMap((member) => member.writing.traits));
    chosen.push(ordered[0]!);
    for (const trait of ordered[0]!.writing.traits) covered.add(`${family}|${trait}`);
    for (;;) {
      const missing = [...wanted].filter((trait) => !covered.has(`${family}|${trait}`));
      if (missing.length === 0) break;
      const best = ordered.reduce((winner, member) => (gain(member, family, covered) > gain(winner, family, covered) ? member : winner));
      chosen.push(best);
      for (const trait of best.writing.traits) covered.add(`${family}|${trait}`);
    }
  }
  return chosen;
}

function gain(candidate: { readonly writing: WritingFamily }, family: string, covered: ReadonlySet<string>): number {
  return candidate.writing.traits.filter((trait) => !covered.has(`${family}|${trait}`)).length;
}
