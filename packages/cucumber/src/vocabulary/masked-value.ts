// Written again here, a test holding it equal to the rule's own: the report page runs in a browser, and the entry of
// the package that masks brings the drivers of Node with it.
export const MASKED_VALUE = '<redacted>';

export interface TextPart {
  readonly text: string;
  readonly masked: boolean;
}

/** A text cut around each value the run masked, in the order it reads. */
export function maskedPartsOf(text: string): TextPart[] {
  return text
    .split(MASKED_VALUE)
    .flatMap((part, index): TextPart[] => [...(index === 0 ? [] : [{ text: MASKED_VALUE, masked: true }]), { text: part, masked: false }])
    .filter((part) => part.text !== '');
}
