/** A class as `classList` leaves it: a token added goes last, a token removed leaves the others in their order. */
export function withToken(tokens: readonly string[], token: string, on: boolean): readonly string[] {
  if (on) return tokens.includes(token) ? tokens : [...tokens, token];
  return tokens.filter((each) => each !== token);
}
