import { useLayoutEffect, useState } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { ARRANGE_ADDRESS, ARRANGE_COMMAND } from './arrange/arrange-gestures';
import type { RailHint } from './rail-view';

/**
 * Projects that exchange events or call each other, some in no application: the rail offers in one line to
 * group them, the dialog opening with them ticked and the reason said. Nothing is written without its saving. Refused,
 * the answer is kept by the server and the hint goes. Shown where the dialog can open: a served page.
 */
export function GroupingHint({ hint }: { readonly hint: RailHint }) {
  const { translate, place, commands } = usePageContext();
  const [offered, setOffered] = useState(false);
  useLayoutEffect(() => {
    if (place.served) setOffered(true);
  }, []);
  const group = () => commands[ARRANGE_COMMAND]?.(hint.opening.application, hint.opening.ticked, translate(hint.opening.reason));
  const refuse = () => {
    fetch(`${ARRANGE_ADDRESS}/refused`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ members: hint.opening.members }),
    })
      .then((answer) => {
        if (answer.ok) setOffered(false);
      })
      .catch(() => undefined);
  };
  return (
    <p class="rail-hint" id="groupingHint" hidden={!offered} {...shownAt('hint.text')}>
      {`${translate(hint.text)} `}
      <button type="button" class="rail-hint-go" {...shownAt('hint.go')} onClick={group}>
        {translate(hint.go)}
      </button>{' '}
      <button type="button" class="rail-hint-no" {...shownAt('hint.no')} onClick={refuse}>
        {translate(hint.no)}
      </button>
    </p>
  );
}
