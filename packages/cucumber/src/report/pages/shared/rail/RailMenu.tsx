import { useRef } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import type { RailMenuView } from './rail-screen-view';
import { useRailDisplay } from './use-rail-display';

/** The button at the right of the rail's head, which shows the rail beside the page or hides it. */
export function RailMenu({ view }: { readonly view: RailMenuView }) {
  const { translate } = usePageContext();
  const button = useRef<HTMLButtonElement>(null);
  const { display, toggle } = useRailDisplay(button, view.page);
  const said = display === 'shown' ? 'hide' : 'show';
  return (
    <button
      class="rail-menu"
      id="railMenu"
      type="button"
      ref={button}
      aria-expanded={display === 'shown' ? 'true' : 'false'}
      aria-label={translate(view[said])}
      title={translate(view[said])}
      data-shown-title={`menu.${said}`}
      onClick={toggle}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
      </svg>
    </button>
  );
}
