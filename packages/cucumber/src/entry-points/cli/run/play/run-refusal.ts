export interface RunRefusal {
  readonly refusal: string;
}

export function refusalOf(error: unknown): RunRefusal {
  return { refusal: error instanceof Error ? error.message : String(error) };
}

export function isRefusal(value: object): value is RunRefusal {
  return 'refusal' in value;
}
