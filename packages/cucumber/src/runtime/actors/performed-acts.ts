import { endedWithoutResult, neverPerformed, nothingPerformed, type AnyUseCase } from '../use-cases/use-case';
import type { Actor } from './actor';

export interface PerformedAct {
  readonly useCase: AnyUseCase;
  readonly actorName: string;
  readonly result: unknown;
}

interface PlayedUseCase {
  readonly useCase: AnyUseCase;
  readonly actorName: string;
  /** Its place among the acts of every actor, which no actor alone knows. */
  readonly rank: number;
  /** Absent when the use case was stopped, by an error or by a refusal the scenario expects. */
  readonly returned?: { readonly result: unknown };
}

let actsPlayed = 0;

/** Lives and dies with the scenario of its actor. */
export class PerformedActs {
  private readonly playedByTheActor: PlayedUseCase[] = [];

  constructor(private readonly actorName: string) {}

  record(useCase: AnyUseCase, result: unknown): void {
    this.playedByTheActor.push({ useCase, actorName: this.actorName, rank: (actsPlayed += 1), returned: { result } });
  }

  recordEndedWithoutResult(useCase: AnyUseCase): void {
    this.playedByTheActor.push({ useCase, actorName: this.actorName, rank: (actsPlayed += 1) });
  }

  get played(): readonly PlayedUseCase[] {
    return this.playedByTheActor;
  }

  // Throws when nothing was played: an undefined value crossing an assertion is the costliest defect met so far.
  last(): PerformedAct {
    return lastOf(this.played, this.actorName);
  }

  /** By itself or through one of its triggers. */
  lastAmong(asked: readonly AnyUseCase[]): PerformedAct {
    return lastAmongPlayed(this.played, asked, this.actorName);
  }
}

export function lastPlayedByAnyOf(actors: readonly Actor[]): PerformedAct {
  return lastOf(playedByAll(actors), undefined);
}

export function lastAmongPlayedByAnyOf(actors: readonly Actor[], asked: readonly AnyUseCase[]): PerformedAct {
  return lastAmongPlayed(playedByAll(actors), asked, undefined);
}

function playedByAll(actors: readonly Actor[]): PlayedUseCase[] {
  return actors.flatMap((actor) => performedBy(actor).played).sort((first, second) => first.rank - second.rank);
}

function lastOf(played: readonly PlayedUseCase[], actorName: string | undefined): PerformedAct {
  const last = played[played.length - 1];
  if (last === undefined) throw nothingPerformed(actorName);
  return actOf(last);
}

function lastAmongPlayed(played: readonly PlayedUseCase[], asked: readonly AnyUseCase[], actorName: string | undefined): PerformedAct {
  const last = [...played].reverse().find(({ useCase }) => asked.some((one) => useCase === one || useCase.of === one));
  if (last !== undefined) return actOf(last);
  if (played.length === 0) throw nothingPerformed(actorName);
  throw neverPerformed(actorName, asked.map(describedUseCase), [...new Set(played.map(({ useCase }) => describedUseCase(useCase)))]);
}

// The result of an earlier time is not the one of the last: a Then after a use case that was stopped has none to read.
function actOf({ useCase, actorName, returned }: PlayedUseCase): PerformedAct {
  if (returned === undefined) throw endedWithoutResult(actorName, describedUseCase(useCase));
  return { useCase, actorName, result: returned.result };
}

export function describedUseCase(useCase: AnyUseCase): string {
  return `"${useCase.description}"${useCase.trigger === undefined ? '' : ` (${useCase.trigger})`}`;
}

const performed = new WeakMap<Actor, PerformedActs>();

export function performedBy(actor: Actor): PerformedActs {
  const known = performed.get(actor);
  if (known !== undefined) return known;

  const created = new PerformedActs(actor.name);
  performed.set(actor, created);
  return created;
}
