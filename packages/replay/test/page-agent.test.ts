import { describe, expect, it } from 'vitest';
import { DESTINATION_ATTRIBUTE, HIGHLIGHT_ATTRIBUTE, MARK_DESTINATION_SOURCE, markSource } from '../src/page-agent';

/** A stand-in for DOM elements: a projected value and the attributes set on it. */
const elements = (...titles: string[]) =>
  titles.map((title) => {
    const attributes = new Map<string, string>();
    return { title, attributes, setAttribute: (name: string, value: string) => attributes.set(name, value) };
  });
const run = (source: string, targets: unknown[]) => (new Function(`return (${source})`)() as (e: unknown[]) => number)(targets);
const DATA = '(element) => ({ title: element.title })';

describe('markSource', () => {
  it('marks only the elements whose projection matches a retained row', () => {
    const board = elements('Préparer', 'Write tests', 'Relire');
    expect(run(markSource(DATA, [{ title: 'Write tests' }]), board)).toBe(1);
    expect(board.map((element) => element.attributes.get(HIGHLIGHT_ATTRIBUTE))).toEqual([undefined, 'matched', undefined]);
  });

  it('marks everything the projection selects when the assertion designated nothing', () => {
    const toasts = elements('Task created', 'Task updated');
    expect(run(markSource(DATA, undefined), toasts)).toBe(2);
    expect(toasts.map((element) => element.attributes.get(HIGHLIGHT_ATTRIBUTE))).toEqual(['read', 'read']);
  });

  it('marks nothing for an assertion that retained no row', () => {
    expect(run(markSource(DATA, []), elements('a', 'b'))).toBe(0);
  });

  it('caps the number of marked elements', () => {
    const many = elements(...Array.from({ length: 50 }, (_, index) => `t${index}`));
    expect(run(markSource(DATA, undefined), many)).toBe(20);
  });
});

describe('MARK_DESTINATION_SOURCE', () => {
  it('marks the drop zone so the next capture can locate it', () => {
    const [column] = elements('Done');
    (new Function(`return (${MARK_DESTINATION_SOURCE})`)() as (element: unknown) => void)(column);
    expect(column!.attributes.has(DESTINATION_ATTRIBUTE)).toBe(true);
  });
});
