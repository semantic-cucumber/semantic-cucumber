import type { BackfillOffer as BackfillOfferView } from '../project-home-view';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import type { BackfillState } from './backfill-state';

/** The offer to rebuild the project's past from git while its history is short, then the rebuilding followed. */
export function BackfillOffer({ offer, state, onAsk }: { readonly offer: BackfillOfferView; readonly state: BackfillState; readonly onAsk: () => void }) {
  const { translate } = usePageContext();
  const classes = `backfill${state.running ? ' running' : ''}${state.failed ? ' failed' : ''}`;
  return (
    <div class={classes} id="backfillOffer">
      <p class="backfill-text" {...shownAt(state.said === null ? 'backfill.said backfill.how' : 'live.backfill.text')}>
        {state.said === null ? `${translate(offer.said)} ${translate(offer.how)}` : state.said.text}
      </p>
      <button class="btn backfill-go" type="button" {...shownAt('backfill.button')} hidden={state.goHidden} disabled={state.disabled} onClick={onAsk}>
        {translate(offer.button)}
      </button>
    </div>
  );
}
