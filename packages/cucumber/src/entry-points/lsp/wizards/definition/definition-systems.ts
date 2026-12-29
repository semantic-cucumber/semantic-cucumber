import type { Translator } from '../../../../i18n';
import type { SystemSite } from '../../../../analysis/declarations/system-sites';
import type { DefinitionTarget, ImportNeed } from '../../../../authoring/templates/definition-source';
import { specifierFrom } from '../../../../authoring/source/registration';
import type { NarrativeRole } from '../../../../vocabulary/steps/narrative-role';
import type { Relation } from './definition-files';
import type { EditorProject } from '../../workspace/editor-project';
import { partOf, referencesOf } from '../../workspace/touched-systems';
import { translateOr } from '../../views/view-texts';
import type { AskedStep } from '../wizard-walk';

const WHOLE_SYSTEM = 'whole';

/** A system the definition sets up or checks, grouped by kind: the kind the project uses most first, then its most used systems. */
export function systemAsked(ask: (step: AskedStep) => string, project: EditorProject, role: NarrativeRole, offers: (system: SystemSite) => boolean, index: number, translate: Translator): SystemSite {
  const name = ask(systemStep(project, role, offers, index, translate));
  return project.systems.find((system) => system.variable === name)!;
}

export function systemStep(project: EditorProject, role: NarrativeRole, offers: (system: SystemSite) => boolean, index: number, translate: Translator): AskedStep & { readonly kind: 'choice' } {
  const usage = (system: SystemSite) => project.declarations.filter((declaration) => declaration.role === role && referencesOf(declaration, project.systems).some((reference) => reference.system === system)).length;
  const byKind = new Map<string, SystemSite[]>();
  for (const system of project.systems.filter(offers)) {
    const label = translateOr(translate, `editor.systemKind.${system.kind}`, system.kind);
    byKind.set(label, [...(byKind.get(label) ?? []), system]);
  }
  const total = (systems: readonly SystemSite[]) => systems.reduce((sum, system) => sum + usage(system), 0);
  const sections = [...byKind]
    .map(([label, systems]) => ({ label, systems: [...systems].sort((left, right) => usage(right) - usage(left) || left.variable.localeCompare(right.variable)) }))
    .sort((left, right) => total(right.systems) - total(left.systems) || left.label.localeCompare(right.label))
    .map(({ label, systems }) => ({ label, options: systems.map((system) => ({ id: system.variable, label: system.variable, description: system.canonicalName ?? '', intention: 'system' as const, tags: [] })) }));
  return {
    kind: 'choice',
    id: `system${index === 1 ? '' : index}`,
    label: translate('editor.wizard.definition.system.label'),
    question: translate(role === 'context' ? 'editor.wizard.definition.system.questionSetUp' : 'editor.wizard.definition.system.questionCheck'),
    sections,
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.system.recall', { system: told }),
  };
}

/**
 * The part of the system the definition touches — those some definition touches first, then those it declares — or
 * the whole system, when the verb may read it whole.
 */
export function targetAsked(
  ask: (step: AskedStep) => string,
  project: EditorProject,
  system: SystemSite,
  options: { readonly whole: WholeSystem; readonly stubsOperations: boolean; readonly taken?: (expression: string) => boolean },
  index: number,
  translate: Translator,
): DefinitionTarget {
  const offered = targetsOf(project, system, options.whole).filter((expression) => options.taken?.(expression) !== true);
  const whole = offered.includes(system.variable);
  const parts = offered.filter((expression) => expression !== system.variable).map((expression) => expression.slice(system.variable.length + 1));
  const part =
    parts.length === 0
      ? WHOLE_SYSTEM
      : ask({
          kind: 'choice',
          id: `part${index === 1 ? '' : index}`,
          label: translate('editor.wizard.definition.part.label'),
          question: translate('editor.wizard.definition.part.question', { system: system.variable }),
          hint: translate('editor.wizard.definition.part.hint'),
          sections: [
            {
              options: [
                ...(whole ? [{ id: WHOLE_SYSTEM, label: translate('editor.wizard.definition.part.whole'), intention: 'system' as const, tags: [] }] : []),
                ...parts.map((candidate) => ({ id: candidate, label: candidate, tags: [] })),
              ],
            },
          ],
          pinned: [],
          filters: [],
          recall: (told) => translate('editor.wizard.definition.part.recall', { part: told }),
        });
  if (part === WHOLE_SYSTEM) return { expression: system.variable, parameter: system.variable, isOperation: false };
  return { expression: `${system.variable}.${part}`, parameter: part.split('.').at(-1)!, isOperation: options.stubsOperations && system.kind === 'ExternalApi' };
}

/** Whether a verb reads the system itself: always, only when it declares no part, or never. */
export type WholeSystem = 'allowed' | 'withoutParts' | 'never';

/** What a definition may read in this system: its parts — those some definition touches first —, and itself when the verb may read it whole. */
export function targetsOf(project: EditorProject, system: SystemSite, whole: WholeSystem): string[] {
  const parts = [...new Set([...knownParts(project, system), ...(system.parts ?? []), ...(system.operations ?? [])])];
  const itself = whole === 'allowed' || (whole === 'withoutParts' && (system.parts ?? []).length === 0);
  return [...(itself ? [system.variable] : []), ...parts.map((part) => `${system.variable}.${part}`)];
}

/** The definitions that set up or check this system: where a new one on it most likely belongs. */
export function touchingSystem(project: EditorProject, system: SystemSite, translate: Translator): Relation {
  return {
    isRelated: (declaration) => referencesOf(declaration, project.systems).some((reference) => reference.system === system),
    section: translate('editor.wizard.definition.relation.system', { system: system.variable }),
    count: (related) => translate('editor.wizard.definition.relation.onSystem', { count: related, system: system.variable }),
  };
}

/** Each system the definition names, imported from where it is declared. */
export function systemImports(systems: readonly SystemSite[], file: string, source: string): ImportNeed[] {
  return systems.map((system) => ({ name: system.variable, specifier: specifierFrom(file, system.file, source) }));
}

/** The parts of a system some definition already touches: what a new one most likely touches too. */
export function knownParts(project: EditorProject, system: SystemSite): string[] {
  const parts = project.declarations.flatMap((declaration) =>
    referencesOf(declaration, project.systems).flatMap((reference) => {
      const part = reference.system === system ? partOf(reference.path) : undefined;
      return part === undefined ? [] : [part];
    }),
  );
  return [...new Set(parts)].sort();
}

/** The tables and collections a row may be inserted into: a slice takes none. */
export function insertableParts(system: SystemSite): readonly string[] {
  return (system.parts ?? []).filter((part) => !system.slicedParts?.includes(part));
}

