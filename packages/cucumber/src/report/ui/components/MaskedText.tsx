import { usePageContext } from '../../shell/start/page-context';
import { maskedPartsOf } from '../../../vocabulary/masked-value';

/** A text the run wrote, each value it masked saying on hover why it is, and how to have it shown. */
export function MaskedText({ text }: { readonly text: string }) {
  const { translateKey } = usePageContext();
  const parts = maskedPartsOf(text);
  if (parts.every((part) => !part.masked)) return <>{text}</>;
  return (
    <>
      {parts.map((part, at) =>
        part.masked ? (
          <span class="masked-value" title={translateKey('masked.title')} key={at}>
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
