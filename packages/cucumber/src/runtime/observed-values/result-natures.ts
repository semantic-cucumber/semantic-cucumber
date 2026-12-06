/** `joined` proves what the weakest of the collections joined proves. */
export type ResultNature = 'selection' | 'derived' | 'joined';

// Any other method gives a plain value: an element picked, which is observed already, a number, a text.
const RESULT_NATURES: Readonly<Record<string, ResultNature>> = {
  filter: 'selection',
  slice: 'selection',
  toSorted: 'selection',
  toReversed: 'selection',
  concat: 'joined',
  map: 'derived',
  flatMap: 'derived',
};

export function resultNatureOf(method: string | symbol): ResultNature | undefined {
  return typeof method === 'string' && Object.hasOwn(RESULT_NATURES, method) ? RESULT_NATURES[method] : undefined;
}
