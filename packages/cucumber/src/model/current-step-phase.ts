import type { StepPhase } from './facts/run/observed-run';

let current: StepPhase | undefined;

export function enterStepPhase(phase: StepPhase): void {
  current = phase;
}

export function currentStepPhase(): StepPhase | undefined {
  return current;
}

export function forgetStepPhase(): void {
  current = undefined;
}
