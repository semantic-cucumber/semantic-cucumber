/**
 * Two runs of the same code do not load a front alike: the calls it makes on its own arrive in another order and
 * another number of times, and its elements are drawn elsewhere on the page. Read through this, a replayed run
 * departs from a frozen one only by what its scenarios decide, the bodies they sent included. Without `--replay`, a
 * model is compared exactly.
 */
const CALL_LISTS = new Set(['staticCalls', 'undeclaredCalls', 'unverifiedCalls', 'outboundCalls', 'unverified']);
const HOW_MANY_TIMES = new Set(['count', 'times']);
const DRAWN_AT_EACH_LOAD = /\b(state|nonce|code_challenge|code_verifier|code|session_state|sessionId)=[^&"\\\s]*/g;

function asSet(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(DRAWN_AT_EACH_LOAD, '$1=<drawn>');
  if (Array.isArray(value)) {
    const items = value.map(asSet).map((item) => JSON.stringify(item));
    return [...new Set(items)].sort().map((item) => JSON.parse(item) as unknown);
  }
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !HOW_MANY_TIMES.has(key)).map(([key, inner]) => [key, asSet(inner)]));
}

export function replayTolerant(value: unknown, parentKey = ''): unknown {
  if (Array.isArray(value)) return value.map((item) => replayTolerant(item, parentKey));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !(parentKey === 'shot' && key === 'box'))
      .map(([key, inner]) => [key, CALL_LISTS.has(key) ? asSet(inner) : replayTolerant(inner, key)]),
  );
}
