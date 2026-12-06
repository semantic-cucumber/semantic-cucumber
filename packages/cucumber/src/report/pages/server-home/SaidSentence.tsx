import { sentencePartsOf, type TileSentence } from './tile-sentence';
import { usePageContext } from '../../shell/start/page-context';

/** A sentence of the view, its bold parts in bold. */
export function SaidSentence({ sentence }: { readonly sentence: TileSentence }) {
  const { translate } = usePageContext();
  return <>{sentencePartsOf(sentence, translate).map((part) => (part.bold === true ? <b>{part.text}</b> : part.text))}</>;
}
