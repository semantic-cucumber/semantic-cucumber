/** What the run measured a scenario change: the effects a phrase checks, then those nothing checks. */
export function measuredEffectsOf<Checked, Unchecked>(
  run: { readonly observedEffects?: readonly Checked[]; readonly silentEffects?: readonly Unchecked[] } | undefined,
): (Checked | Unchecked)[] {
  return [...(run?.observedEffects ?? []), ...(run?.silentEffects ?? [])];
}
