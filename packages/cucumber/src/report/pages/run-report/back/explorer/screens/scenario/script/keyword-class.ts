const KEYWORD_CLASSES: Readonly<Record<string, string>> = { context: 'gk-ctx', action: 'gk-act', outcome: 'gk-out' };

/** The class that colours a Gherkin keyword by the role of its step: a step without one is plain. */
export function keywordClassOf(role: string | null | undefined): string {
  return KEYWORD_CLASSES[role ?? ''] ?? 'gk-none';
}
