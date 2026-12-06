import type { Actor } from '../actors/actor';
import { actorsPresentIn } from '../actors/actor-parameter';
import { describedUseCase, lastAmongPlayedByAnyOf, performedBy, type PerformedAct } from '../actors/performed-acts';
import { UseCase, type AnyUseCase } from '../use-cases/use-case';
import { LegacyFallback, type Legacy } from './legacy';
import { PhraseStep, type StepInput } from './phrase-step';
import { type Callback, takeCheckCallback } from './semantic-operations/callbacks';
import { takingHandedOverThenNamed } from './semantic-operations/observed-callback';

interface ResultRead {
  readonly useCases: readonly AnyUseCase[];
  readonly verify: Callback;
}

/** Named by `.of` once the step is registered, before any scenario. */
export class ResultCheck {
  private read: ResultRead | undefined;

  constructor(private readonly step: PhraseStep) {}

  of(named: unknown, code: unknown): void {
    if (this.read !== undefined) throw new Error(`${written(this.step)} names its use cases twice. One .of takes them all: .of([listOrders, readDraftOrders], …).`);
    const useCases = Array.isArray(named) ? (named as readonly unknown[]) : [named];
    if (!useCases.every(isUseCase) || typeof code !== 'function') {
      throw new Error(`${written(this.step)}.of(…) expects a use case, or a list of use cases, then a callback: .of(listOrders, (result, { … }) => …).`);
    }
    this.read = { useCases, verify: takeCheckCallback([code], this.step, 'of') };
  }

  requireOf(): void {
    if (this.read === undefined) throw new Error(`${written(this.step)} names no use case. Chain .of(useCase, (result, { … }) => …).`);
  }

  async verify(world: unknown, input: StepInput): Promise<unknown> {
    const { useCases, verify } = this.namedUseCases();
    const actor = this.step.actorOf(input.values) as Actor | undefined;
    const act = actor === undefined ? lastAmongPlayedByAnyOf(actorsPresentIn(world), useCases) : performedBy(actor).lastAmong(useCases);
    return verifyingResultOf(act, verify).call(world, act.result, input);
  }

  // The empty list a generated definition holds is refused when played, not when registered: one definition left to
  // finish would otherwise keep the whole suite from loading, its former body included.
  private namedUseCases(): ResultRead {
    this.requireOf();
    const read = this.read as ResultRead;
    if (read.useCases.length === 0) throw new Error(`${written(this.step)}.of([], …) names no use case yet. Name in the list the use case whose result it reads.`);
    return read;
  }
}

function written(step: PhraseStep): string {
  return `${step.operation}('${step.phrase.source}')`;
}

function isUseCase(named: unknown): named is AnyUseCase {
  return named instanceof UseCase;
}

function verifyingResultOf(act: PerformedAct, verify: Callback): Callback {
  return takingHandedOverThenNamed(verify, `the result of ${describedUseCase(act.useCase)}`);
}

export function resultChain(result: ResultCheck, fallback: LegacyFallback): Legacy & { of(named: unknown, code: unknown): Legacy } {
  const legacy: Legacy = { forLegacyScenarios: (code) => fallback.declare(code) };
  return {
    ...legacy,
    of(named, code) {
      result.of(named, code);
      return legacy;
    },
  };
}

export function refuseStatusCallback(step: PhraseStep): Error {
  return new Error(
    `${written(step)} checks the status alone. To read the whole result, write Then.Result('${step.phrase.source}').of(useCase, (result, { … }) => …).`,
  );
}

export function refuseResultWithoutOf(step: PhraseStep): Error {
  return new Error(`${written(step)} reads the result of a use case, named by .of: ${written(step)}.of(listOrders, (result, { … }) => result.body.should.haveCount(2)).`);
}

const libraryOutcomes = new WeakSet<object>();

/**
 * A check the library makes itself under a phrase of result, as the refusal a When was stopped by: it reads the
 * result of no use case, and its phrase may name no actor.
 */
export function libraryOutcome<Code extends Callback>(code: Code): Code {
  libraryOutcomes.add(code);
  return code;
}

export function isLibraryOutcome(code: unknown): code is Callback {
  return typeof code === 'function' && libraryOutcomes.has(code);
}
