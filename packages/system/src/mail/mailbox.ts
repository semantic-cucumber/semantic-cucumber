import { OperationComposite, type ComposedSystem } from '../http/operations/operation-composite';
import type { OperationDeclarations, StubsResolver, SystemDeclaration } from '../http/operations/operation-types';
import type { DeclarationSeal } from '../core/view-declaration';

/**
 * The outbox is the composite of its send operations, one per mail type: an unasserted type is reported by name, never
 * the whole box by mistake. It extends `OperationComposite` rather than a flat journal because two independent
 * observables on the same mails (the whole and its parts) reported each other. The family is carried by the class,
 * never by a hand-written string, which avoids terminology drift.
 *
 * Which mails the box sends depends on the application, not the family:
 * `Systems.Mailbox.create({ name, operations })` when it needs no behaviour of its own,
 * `class Mailbox extends Systems.Mailbox.with({ name, operations }) { … }` otherwise.
 */
export abstract class MailboxSystem extends OperationComposite {
  readonly family = 'mail';

  /** Technically requests to a mailing API, its operations are messages the application sends. */
  override readonly semanticFamily = 'message' as const;

  protected constructor(resolveDriver: StubsResolver, seal: DeclarationSeal, declaration: { readonly name: string }) {
    super(resolveDriver, seal, declaration, 'Mailbox');
  }

  /**
   * Declares a system in one call, when it needs no method of your own. Otherwise extend `with(…)`.
   *
   * ```ts
   * const mailbox = Systems.Mailbox.create({ name: 'mailbox', operations });
   * ```
   */
  static create<T extends OperationDeclarations>(declaration: SystemDeclaration<T>): ComposedSystem<MailboxSystem, T> {
    return MailboxSystem.with(declaration).create();
  }
}
