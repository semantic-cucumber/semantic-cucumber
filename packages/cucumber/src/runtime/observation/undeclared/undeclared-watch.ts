/** What the observation asks of a watch over what no view declares, around the `When`. */
export interface UndeclaredWatch<T> {
  baseline(): Promise<void>;
  snapshot(): Promise<void>;
  moved(): readonly T[];
}
