import type { StepBody, StepInput } from '../steps/phrase-step';

/** One check of a fact: what proves it in one system, and how long it may take. */
export interface FactCheck {
  readonly system: string;
  readonly check: StepBody;
  readonly lasts?: number;
  /** How the check is written, `.createdIn(ordersDb.tables.orderLines`: what a refusal shows to complete. */
  readonly writtenAs: string;
  /** Whether a callback of the author's gets the named object, so that it may read the DataTable or the DocString. */
  readonly hasCallback: boolean;
}

/**
 * The checks of a `Then.Fact`, one per system, played together. They are collected after the step is registered
 * (each verb chains on it), and before the first scenario plays it.
 */
export class FactChecks {
  private readonly checks: FactCheck[] = [];

  constructor(private readonly describedAs: string) {}

  add(check: FactCheck): void {
    if (this.checks.some((known) => known.system === check.system)) {
      throw new Error(
        `${this.describedAs} checks twice in "${check.system}": two checks of one fact in one system are one check. ` +
          'Write them in a single callback.',
      );
    }
    this.checks.push(check);
  }

  /** A fact without check would pass, proving nothing. */
  requireOne(): void {
    if (this.checks.length > 0) return;
    throw new Error(
      `${this.describedAs} declares a fact and checks it nowhere. Chain .changedIn, .createdIn, .holdsIn, .requested, .sent, .shown or their absence verb ` +
        'for each system that proves it.',
    );
  }

  /** The checks run together: the step lasts as long as the longest of their budgets. */
  lasts(): number | undefined {
    const budgets = this.checks.map((check) => check.lasts).filter((budget): budget is number => budget !== undefined);
    return budgets.length === 0 ? undefined : Math.max(...budgets);
  }

  /**
   * Every check starts at once, from the mark of the act: the proofs of a fact are independent, and played one after
   * the other they would add up their budgets, miss a state shown for a while, and one failure would hide the others.
   * A single check keeps its own failure; several are listed, held or not.
   */
  async checkAll(self: unknown, input: StepInput): Promise<void> {
    this.requireOne();
    const attachment = attachmentOf(input);
    if (attachment !== undefined && !this.checks.some((check) => check.hasCallback)) throw this.uncompared(attachment, 'has no callback to compare it');
    let read = false;
    const traced: StepInput = {
      ...input,
      attachmentRead: () => {
        read = true;
        input.attachmentRead?.();
      },
    };
    const outcomes = await Promise.allSettled(this.checks.map(({ check }) => Promise.resolve().then(() => check.call(self, traced))));
    const failures = outcomes.filter((outcome) => outcome.status === 'rejected');
    if (failures.length === 0) {
      if (attachment !== undefined && !read) throw this.uncompared(attachment, 'has no callback that reads it');
      return;
    }
    if (this.checks.length === 1) throw (failures[0] as PromiseRejectedResult).reason;

    const lines = this.checks.map(({ system }, index) => {
      const outcome = outcomes[index];
      return outcome?.status === 'rejected' ? `  ✗ ${system}: ${messageOf(outcome.reason)}` : `  ✓ ${system}`;
    });
    throw new Error(`${this.describedAs}: ${failures.length} of ${this.checks.length} checks failed.\n${lines.join('\n')}`);
  }

  /** A DataTable compared by nobody would let the step pass whatever the table says. */
  private uncompared(attachment: Attachment, why: string): Error {
    const [first] = this.checks as [FactCheck];
    return new Error(
      `${this.describedAs} is played with a ${attachment.kind}, but its definition ${why}. ` +
        `Write it: ${first.writtenAs}, (observed, { ${attachment.key} }) => observed.should.${comparisonOf(attachment)}(${attachment.key}))`,
    );
  }
}

interface Attachment {
  readonly kind: 'DataTable' | 'DocString';
  readonly key: 'table' | 'docString';
}

// Each row of a table names an entry: containExactly reads them all, where contain would leave the others unverified.
function comparisonOf(attachment: Attachment): string {
  return attachment.key === 'table' ? 'containExactly' : 'contain';
}

function attachmentOf(input: StepInput): Attachment | undefined {
  if (input.table !== undefined) return { kind: 'DataTable', key: 'table' };
  if (input.docString !== undefined) return { kind: 'DocString', key: 'docString' };
  return undefined;
}

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}
