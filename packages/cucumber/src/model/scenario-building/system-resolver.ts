import type { SystemFamily } from '../../analysis/declarations/families';
import { resolveObservedOperation, type OperationBinding, type OperationDeclarationInfo, type ResolvedOperation } from '../../analysis/phrases/operations';
import type { HeldTarget } from '../facts/run/held-systems';
import type { OutboundEffect } from '../scenario-model';
import type { ObservedReference } from './resolved-declaration';

const PARTNER: Pick<OutboundEffect, 'family' | 'icon'> = { family: 'partner', icon: '↗' };

/**
 * The family of an operation's system, otherwise partner. A mail sent is still an HTTP call, but its system is a
 * `MailboxSystem`, so it shows ✉️, not ↗: set by the system's class, never by a string written on the operation.
 */
export function operationFamily(system: string, families: readonly SystemFamily[]): Pick<OutboundEffect, 'family' | 'icon'> {
  const owner = families.find((candidate) => candidate.system === system);
  return owner === undefined ? PARTNER : { family: owner.family, icon: owner.icon };
}

export interface ObservedTarget {
  readonly name: string;
  readonly system: string;
  readonly operation?: ResolvedOperation;
  readonly family?: SystemFamily;
  readonly slice?: string;
  readonly subject?: string;
  // Unresolved, the raw identifier is matched by the report on the operation name (its last segment).
  readonly dependencyKey: string;
  readonly isDeclared: boolean;
}

/** What a step names (`carrierApi.createLabel`, `mailbox`, `shippingDb.tables.shipment`) as the systems the corpus declares. */
export class SystemResolver {
  constructor(
    private readonly operations: readonly OperationDeclarationInfo[],
    private readonly bindings: readonly OperationBinding[],
    private readonly families: readonly SystemFamily[],
  ) {}

  targetOf(reference: ObservedReference): ObservedTarget {
    return typeof reference === 'string' ? this.writtenTarget(reference) : this.heldTarget(reference);
  }

  familyOf(system: string): Pick<OutboundEffect, 'family' | 'icon'> {
    return operationFamily(system, this.families);
  }

  emits(system: string): boolean {
    return this.families.some((family) => family.system === system && family.outbound);
  }

  private writtenTarget(observes: string): ObservedTarget {
    const operation = resolveObservedOperation(observes, this.operations, this.bindings);
    const family = this.familyNamedBy(observes);
    const declared = operation?.system ?? family?.system ?? this.wholeSystemOf(observes);
    const slice = sliceOf(observes);
    const subject = family === undefined ? undefined : messageSubjectOf(family, observes);
    return {
      name: observes,
      // Resolving the system is what groups two operations of the same third party under one line.
      system: declared ?? observes.split('.')[0] ?? observes,
      ...(operation === undefined ? {} : { operation }),
      ...(family === undefined ? {} : { family }),
      ...(slice === undefined ? {} : { slice }),
      ...(subject === undefined ? {} : { subject }),
      dependencyKey: operation === undefined ? (this.wholeSystemOf(observes) ?? observes) : `${operation.system}:${operation.operation}`,
      isDeclared: declared !== undefined,
    };
  }

  private heldTarget({ system, slice, operation: key, subject }: HeldTarget): ObservedTarget {
    const operation = key === undefined ? undefined : this.operationOf(system, key);
    const family = this.families.find((candidate) => candidate.system === system);
    const part = key ?? slice ?? subject;
    return {
      name: part === undefined ? system : `${system}.${part}`,
      system,
      ...(operation === undefined ? {} : { operation }),
      ...(family === undefined ? {} : { family }),
      ...(slice === undefined ? {} : { slice }),
      ...(subject === undefined ? {} : { subject }),
      // A system given whole is keyed by the variable the sources write for it, as their own reading keys it.
      dependencyKey: operation === undefined ? (part === undefined ? (family?.variable ?? system) : system) : `${system}:${operation.operation}`,
      isDeclared: true,
    };
  }

  private operationOf(system: string, key: string): ResolvedOperation | undefined {
    const binding = this.bindings.find((candidate) => candidate.system === system && candidate.operations[key] !== undefined);
    return binding === undefined ? undefined : resolveObservedOperation(`${binding.variable}.${key}`, this.operations, [binding]);
  }

  /** By its name (`mailbox`) or by a slice it exposes (`orderEvents.published`, a bus property). */
  private familyNamedBy(observes: string): SystemFamily | undefined {
    return this.families.find((candidate) => observes === candidate.variable || observes.startsWith(`${candidate.variable}.`));
  }

  // A system given whole (`Given.Fact(…, carrierApi, …)`) is named as declared, never by its variable.
  private wholeSystemOf(observes: string): string | undefined {
    return this.bindings.find((binding) => binding.variable === observes)?.system;
  }
}

/** The table, the collection, the key or the store a reference reads in its system; none for the system whole. */
export function sliceOf(observes: string): string | undefined {
  const group = /\.(?:tables|collections|keys|stores)\./.exec(observes);
  return group === null ? undefined : observes.slice(group.index + group[0].length);
}

function messageSubjectOf(family: SystemFamily, observes: string): string | undefined {
  const prefix = `${family.variable}.messages.`;
  return observes.startsWith(prefix) ? family.messages?.[observes.slice(prefix.length)] : undefined;
}
