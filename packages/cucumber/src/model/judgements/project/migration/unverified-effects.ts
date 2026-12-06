interface JudgedRun<Effect> {
  readonly status?: string;
  readonly silentEffects?: readonly Effect[];
}

/**
 * The one place that judges what a run left with no phrase consulting it (`silentEffects`, a fact). A scenario that
 * did not pass stopped before the phrase that would have checked it: its effects are observed, never unverified. Every
 * view reads the judgement here; reading the fact in its place called unverified what nothing could judge.
 */
export function reachedItsChecks(run: { readonly status?: string } | undefined): boolean {
  return run?.status === 'passed';
}

export function unverifiedEffectsOf<Effect>(run: JudgedRun<Effect> | undefined): readonly Effect[] {
  return reachedItsChecks(run) ? (run?.silentEffects ?? []) : [];
}

export function unjudgedEffectsOf<Effect>(run: JudgedRun<Effect> | undefined): readonly Effect[] {
  return reachedItsChecks(run) ? [] : (run?.silentEffects ?? []);
}
