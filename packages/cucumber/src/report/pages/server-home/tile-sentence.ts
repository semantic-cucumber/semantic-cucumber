import type { ViewText } from '../../../support/view-text';

/** A piece of a sentence, bold or not: the page joins them as they come. */
export interface SaidPart {
  readonly text: string;
  readonly bold?: true;
}

/** Where a bold part is spliced into a translated sentence. */
export const BOLD = '\u0000';

/** A piece of a tile's sentence, said apart, bold or not, a space before it when it follows another. */
export interface SentencePart {
  readonly text: ViewText;
  readonly bold?: true;
  readonly spaced?: true;
}

/** A sentence that holds its figure: said whole, the figure in bold where the sentence puts it. */
export interface SplicedSentence {
  readonly around: ViewText;
  readonly bold: ViewText;
}

export type TileSentence = readonly SentencePart[] | SplicedSentence;

/** A tile's sentence as the reader reads it, in parts, the figure of a sentence that holds it in bold where it goes. */
export function sentencePartsOf(sentence: TileSentence, translate: (text: ViewText) => string): SaidPart[] {
  if ('around' in sentence) return splicedBold(translate(sentence.around), translate(sentence.bold));
  return sentence.flatMap((part): SaidPart[] => {
    // The space stays outside the bold: only the words a part says are in bold.
    if (part.bold === true) return [...(part.spaced === true ? [{ text: ' ' }] : []), { text: translate(part.text), bold: true as const }];
    return [{ text: `${part.spaced === true ? ' ' : ''}${translate(part.text)}` }];
  });
}

/** The sentence in parts, its `BOLD` mark replaced by `figure` in bold, an empty part left out. */
function splicedBold(sentence: string, figure: string): SaidPart[] {
  const [before = '', after = ''] = sentence.split(BOLD);
  return [...(before === '' ? [] : [{ text: before }]), { text: figure, bold: true as const }, ...(after === '' ? [] : [{ text: after }])];
}
