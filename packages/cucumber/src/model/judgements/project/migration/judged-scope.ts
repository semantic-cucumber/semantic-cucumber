// What a step that is not semantic does escapes the findings: a plain Cucumber step does not tell what it does or checks.
export function someStepsEscapeTheFindings(corpus: { readonly inheritedScenarios: number }): boolean {
  return corpus.inheritedScenarios > 0;
}
