import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { titleMenuScreenOf, type TitleMenuEntry, type TitleMenuScreen } from './title-menu-view';
import { brandHrefOf, projectPathToKeep } from './page-place';
import type { TitleView } from './title-view';
import { escapeHtml } from '../../../../support/html-escape';

/**
 * The title of the report: what it is (an analysis, a run) and of which project. A switch when there is something to
 * switch to, the services of a report of several or the projects of the registry; a plain label otherwise, a menu of
 * one lying about the interaction. Drawn by the browser: where a project leads depends on how the page was opened.
 */
export function ReportTitle({ view }: { readonly view: TitleView }) {
  const { translateKey, place, locale } = usePageContext();
  const screen = titleMenuScreenOf(view.services, view.projects, view.project ?? undefined, {
    served: place.served,
    site: place.site,
    file: place.file,
    locale,
  });
  // Where the page is, written once at its start, before the navigation reads the address.
  useLayoutEffect(() => {
    const kept = projectPathToKeep(view.services, view.projects, place.served, location.pathname);
    if (kept !== null) history.replaceState(history.state, '', kept + location.search + location.hash);
    const brand = brandHrefOf(location.pathname, place, view.services);
    if (brand !== null) document.getElementById('rptBrand')?.setAttribute('href', brand);
  }, []);
  const [open, setOpen] = useState<boolean>(false);
  const main = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement & { shownView?: TitleMenuScreen | null }>(null);
  useSwitchOnContainer(main, screen !== null, setOpen);
  useLayoutEffect(() => {
    const title = main.current?.parentElement;
    if (title && screen !== null) title.setAttribute('aria-expanded', String(open));
  }, [open, screen !== null]);
  useLayoutEffect(() => {
    if (menu.current && screen !== null) menu.current.shownView = screen;
  });
  return (
    <>
      <div class="rpt-title-main" ref={main}>
        <div class="rpt-titleline">
          <span class="rpt-kind" id="rptKind">
            {translateKey(view.kind === 'execution' ? 'report.kind.execution' : 'report.kind.analysis')}
          </span>
        </div>
        <span class="rpt-project" id="rptProject" title={view.project ?? undefined}>
          {view.project === null ? '' : translateKey('report.project', { project: view.project })}
        </span>
      </div>
      <svg class="rpt-caret" id="rptCaret" viewBox="0 0 10 6" {...caretHidden(screen === null)}>
        <path d="M1 1l4 4 4-4" />
      </svg>
      <div class="rpt-menu" id="rptMenu" hidden={!open} ref={menu}>
        {screen?.items.map((item, at) => (
          <MenuLine item={item} at={at} close={() => setOpen(false)} />
        ))}
      </div>
    </>
  );
}

/** An SVG element takes its attributes as written: hidden as a page writes it, never `hidden="true"`. */
function caretHidden(hidden: boolean): Record<string, string> {
  return hidden ? { hidden: '' } : {};
}

function MenuLine({ item, at, close }: { readonly item: TitleMenuScreen['items'][number]; readonly at: number; readonly close: () => void }) {
  const { translate } = usePageContext();
  if ('note' in item)
    return (
      <div
        class="rpt-menu-note"
        data-shown={`items.${at}.note`}
        dangerouslySetInnerHTML={{ __html: escapeHtml(translate(item.note)).replace(/`([^`]+)`/g, '<code>$1</code>') }}
      />
    );
  if ('heading' in item)
    return (
      <div class="rpt-menu-group" data-shown={`items.${at}.heading`}>
        {translate(item.heading)}
      </div>
    );
  return <MenuEntry entry={item} at={at} close={close} />;
}

function MenuEntry({ entry, at, close }: { readonly entry: TitleMenuEntry; readonly at: number; readonly close: () => void }) {
  const { translate } = usePageContext();
  const hint = entry.hint === null ? '' : translate(entry.hint);
  const go = () => {
    if (entry.on || entry.href === null) close();
    else location.href = entry.href;
  };
  return (
    <div
      class={`rpt-menu-item${entry.on ? ' on' : ''}${!entry.on && entry.href === null ? ' off' : ''}`}
      data-i={at}
      data-shown={`items.${at}.label`}
      onClick={go}
    >
      <span class="rpt-menu-dot"></span>
      {entry.label}
      {hint !== '' && (
        <span class="rpt-menu-hint" data-shown={`items.${at}.hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}

/**
 * The title itself is the switch, its container in the page: it is outlined and focusable, opens by a click or a
 * key, and shuts from anywhere else. The container is not the components', who draw inside it.
 */
function useSwitchOnContainer(main: { readonly current: HTMLElement | null }, switchable: boolean, setOpen: (next: (open: boolean) => boolean) => void): void {
  useLayoutEffect(() => {
    const title = main.current?.parentElement;
    if (!title || !switchable) return;
    title.classList.add('rpt-title-switch');
    title.setAttribute('role', 'button');
    title.setAttribute('tabindex', '0');
    title.setAttribute('aria-haspopup', 'true');
    const onClick = (event: MouseEvent) => {
      if (!(event.target as Element).closest('.rpt-menu')) setOpen((open) => !open);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setOpen((open) => !open);
      }
      if (event.key === 'Escape') setOpen(() => false);
    };
    const onElsewhere = (event: MouseEvent) => {
      if (!title.contains(event.target as Node)) setOpen(() => false);
    };
    title.addEventListener('click', onClick);
    title.addEventListener('keydown', onKey);
    document.addEventListener('click', onElsewhere);
    return () => {
      title.removeEventListener('click', onClick);
      title.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onElsewhere);
    };
  }, [switchable]);
}
