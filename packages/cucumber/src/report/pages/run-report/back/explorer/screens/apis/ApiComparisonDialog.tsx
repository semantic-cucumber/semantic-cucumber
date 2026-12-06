import { MaskedText } from '../../../../../../ui/components/MaskedText';
import { Fragment } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { apiComparisonScreenOf, type ExchangeLabels } from './api-compare';
import type { ApiItemShown } from './api-view';
import { useCommand } from '../../../../../../shell/navigation/page-link';
import { usePageContext, type Translate } from '../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../ui/text/shown';
import { OPEN_COMPARISON_COMMAND } from './open-comparison';

/** What the dialog compares: the mocks of an endpoint, the one chosen, the one it is compared with, each opening counted. */
interface Compared {
  readonly items: readonly ApiItemShown[];
  readonly base: number;
  readonly other: number;
  readonly opening: number;
}

type Viewed = HTMLElement & { shownView?: unknown };

function exchangeLabelsOf(translateKey: Translate): ExchangeLabels {
  return {
    noBody: translateKey('apis.compare.noBody'),
    nonJson: translateKey('apis.compare.nonJson'),
    uncaptured: translateKey('apis.compare.uncaptured'),
    servedFile: translateKey('apis.compare.servedFile', { name: '{name}', type: '{type}', size: '{size}' }),
  };
}

/**
 * The comparison of two mocks of an endpoint, side by side: what each returned, the lines that differ marked. Opened
 * from the APIs view on a mock, compared with the first of the others; another is chosen in its list.
 */
export function ApiComparisonDialog() {
  const { translateKey } = usePageContext();
  const head = useRef<HTMLDivElement>(null);
  const [compared, compare] = useState<Compared | null>(null);
  const dialog = () => head.current?.parentElement as HTMLDialogElement | null | undefined;
  const screen = useMemo(() => {
    if (compared === null) return null;
    const of = (index: number) => ({ title: compared.items[index]!.title, sample: compared.items[index]!.sample });
    return apiComparisonScreenOf(of(compared.base), of(compared.other), exchangeLabelsOf(translateKey));
  }, [compared]);

  useCommand(OPEN_COMPARISON_COMMAND, (items: readonly ApiItemShown[], base: number) =>
    compare((now) => ({ items, base, other: items[base]!.choices[0]!.index, opening: (now?.opening ?? 0) + 1 })),
  );
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown || compared === null || screen === null) return;
    (shown as Viewed).shownView = { ...screen, choices: compared.items[compared.base]!.choices };
    if (!shown.open) shown.showModal();
  }, [compared]);
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown) return undefined;
    const closeOnBackdrop = (event: Event) => {
      if (event.target === event.currentTarget) shown.close();
    };
    shown.addEventListener('click', closeOnBackdrop);
    return () => shown.removeEventListener('click', closeOnBackdrop);
  }, []);

  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <h4 class="uc-dlg-h" data-i18n="apis.compare.title">
          {translateKey('apis.compare.title')}
        </h4>
        <button
          type="button"
          class="uc-dlg-x"
          id="apiCmpClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog()?.close()}
        >
          ×
        </button>
      </div>
      <div class="api-cmp-top">
        <span data-i18n="apis.compare.mockFor">{translateKey('apis.compare.mockFor')}</span>{' '}
        <b id="apiCmpTitle" {...(screen ? shownAt('title') : {})}>
          {screen?.title ?? ''}
        </b>{' '}
        <span data-i18n="apis.compare.comparedWith">{translateKey('apis.compare.comparedWith')}</span>{' '}
        <select
          id="apiCmpSel"
          onChange={(event) => {
            const other = Number((event.currentTarget as HTMLSelectElement).value);
            compare((now) => (now === null ? now : { ...now, other }));
          }}
        >
          {compared && (
            <Fragment key={compared.opening}>
              {compared.items[compared.base]!.choices.map((choice, at) => (
                <option value={choice.index} {...shownAt(`choices.${at}.title`)}>
                  {choice.title}
                </option>
              ))}
            </Fragment>
          )}
        </select>
      </div>
      <div id="apiCmpBody">
        {screen && (
          <div class="diff2">
            <div class="d2 d2-hd" {...shownAt('headings.0')}>
              {screen.headings[0]}
            </div>
            <div class="d2 d2-hd" {...shownAt('headings.1')}>
              {screen.headings[1]}
            </div>
            {screen.rows.map((row, at) => (
              <>
                <div class={`d2 d2-${row.leftTone}`} {...shownAt(`rows.${at}.left`)}>
                  <MaskedText text={row.left} />
                </div>
                <div class={`d2 d2-${row.rightTone}`} {...shownAt(`rows.${at}.right`)}>
                  <MaskedText text={row.right} />
                </div>
              </>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
