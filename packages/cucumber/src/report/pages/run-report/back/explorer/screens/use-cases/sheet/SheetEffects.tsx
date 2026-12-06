import { markupTranslatorOf } from '../../../../../../../shell/translation/markup-translation';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { UseCaseSheetScreen } from './use-case-sheet-view';
import { EffectIcon } from './EffectIcon';

const NOTE_STYLE = 'font-size:.8rem;margin-top:.5rem';

/** What the use case's scenarios check it changes, a generic assertion starred and explained under them. */
export function SheetEffects({
  effects,
  genericNote,
}: {
  readonly effects: UseCaseSheetScreen['effects'];
  readonly genericNote: UseCaseSheetScreen['genericNote'];
}) {
  const { translateKey, translate, locale } = usePageContext();
  return (
    <>
      <div class="subh">{translateKey('action.effects')}</div>
      {effects.map((effect, index) => (
        <div class="fx">
          <EffectIcon family={effect.family} />
          <b {...shownAt(`effects.${index}.label`)}>
            {translate(effect.label)}
            {effect.generic && <sup>*</sup>}
          </b>{' '}
          <span class="muted" {...shownAt(`effects.${index}.system`, `effects.${index}.nature`)}>
            {`${effect.system} · ${translate(effect.nature)}`}
          </span>
        </div>
      ))}
      {genericNote && (
        <p class="muted" style={NOTE_STYLE} {...shownAt('genericNote')} dangerouslySetInnerHTML={{ __html: markupTranslatorOf(translateKey, locale)(genericNote) }} />
      )}
    </>
  );
}
