import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import type { SettingsView } from './settings-view';
import { escapeHtml } from '../../../../support/html-escape';
import { capitalizeFirst } from '../../../../support/text/capitalize-first';

const CHECK = '<svg class="rpt-locale-check" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5l2.3 2.3 4.7-5"/></svg>';
const GEAR =
  'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z';

/** The language as it names itself: a reader who cannot read the current one still finds their own. */
function languageName(code: string): string {
  const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
  return capitalizeFirst(name);
}

function flagOf(code: string, flags: SettingsView['flags']): string {
  return flags[code] ?? `<span class="locale-flag locale-flag-code" aria-hidden="true">${code.toUpperCase()}</span>`;
}

function writeSetting(key: string, value: string): Promise<string | undefined> {
  return fetch('/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, value }) }).then(
    (response) => (response.ok ? undefined : response.text().then((text) => text || String(response.status))),
    (error: unknown) => String(error),
  );
}

/**
 * The gear: the language the reader reads in, and, served, the port of the report. Served, a language chosen
 * becomes the user's preference for every report; in a file, it holds for this reader only. Drawn by the browser: only
 * it knows whether the page is served.
 */
export function ReportSettings({ view }: { readonly view: SettingsView }) {
  const { translateKey, locale, place, actions } = usePageContext();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ readonly text: string; readonly bad: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const languages = useRef<HTMLUListElement>(null);
  const port = useRef<HTMLInputElement>(null);
  const optionsOf = () => Array.from(languages.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
  const show = () => setOpen(true);
  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  };
  // Given once: a value prop would put the saved port back over the one typed, at each render.
  useLayoutEffect(() => {
    if (port.current && view.settings !== null) port.current.value = String(view.settings.port);
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    const options = optionsOf();
    (options.find((option) => option.dataset.locale === locale) ?? options[0])?.focus();
  }, [open]);
  useEffect(() => {
    const elsewhere = (event: MouseEvent) => {
      if (open && !(event.target as Element).closest('#rptSettings')) close(false);
    };
    document.addEventListener('click', elsewhere);
    return () => document.removeEventListener('click', elsewhere);
  }, [open]);
  const choose = (code: string) => {
    if (code === locale || busy !== null) return;
    setBusy(code);
    const switchLocale = actions.switchLocale as ((code: string) => void) | undefined;
    (place.served ? writeSetting('locale', code) : Promise.resolve(undefined)).then(() => switchLocale?.(code));
  };
  const moveFocus = (step: number) => {
    const options = optionsOf();
    const index = options.indexOf(document.activeElement as HTMLElement);
    options[(index + step + options.length) % options.length]?.focus();
  };
  const onMenuKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT') {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(-1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      const code = (document.activeElement as HTMLElement | null)?.dataset.locale;
      if (code) {
        event.preventDefault();
        choose(code);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  };
  const settings = view.settings;
  return (
    <>
      <button
        type="button"
        class="rpt-settings-button"
        id="rptSettingsButton"
        aria-haspopup="true"
        aria-expanded={open ? 'true' : 'false'}
        data-i18n-aria-label="settings.open"
        data-i18n-title="settings.open"
        aria-label={translateKey('settings.open')}
        title={translateKey('settings.open')}
        ref={button}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            show();
          }
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="3.2" />
          <path d={GEAR} />
        </svg>
      </button>
      <div class="rpt-menu rpt-settings-menu" id="rptSettingsMenu" hidden={!open} aria-busy={busy === null ? undefined : 'true'} onKeyDown={onMenuKey}>
        <div class="rpt-settings-label" data-i18n="settings.language">
          {translateKey('settings.language')}
        </div>
        <ul
          class="rpt-locale-menu"
          id="rptLocaleMenu"
          role="listbox"
          tabindex={-1}
          data-i18n-aria-label="locale.selector"
          aria-label={translateKey('locale.selector')}
          ref={languages}
          onClick={(event) => {
            const code = (event.target as Element).closest<HTMLElement>('[data-locale]')?.dataset.locale;
            if (code) choose(code);
          }}
        >
          {view.locales.map((code) => (
            <li
              class={`rpt-menu-item${code === locale ? ' on' : ''}${busy === code ? ' busy' : ''}`}
              role="option"
              tabindex={-1}
              lang={code}
              data-locale={code}
              aria-selected={code === locale ? 'true' : 'false'}
              dangerouslySetInnerHTML={{ __html: `${flagOf(code, view.flags)}<span>${escapeHtml(languageName(code))}</span>${CHECK}` }}
            />
          ))}
        </ul>
        <div id="rptPortSection" hidden={!(place.served && settings !== null)}>
          <div class="rpt-settings-label" data-i18n="settings.port">
            {translateKey('settings.port')}
          </div>
          <div class="rpt-settings-row">
            <input type="number" id="rptPort" min="1024" max="65535" ref={port} />
            <button
              type="button"
              id="rptPortSave"
              data-i18n="settings.save"
              onClick={() =>
                writeSetting('port', port.current?.value ?? '').then((refusal) =>
                  setNote(refusal === undefined ? { text: translateKey('settings.portSaved'), bad: false } : { text: refusal, bad: true }),
                )
              }
            >
              {translateKey('settings.save')}
            </button>
          </div>
        </div>
        <p class={`rpt-settings-note${note?.bad === true ? ' bad' : ''}`} id="rptSettingsNote" hidden={note === null}>
          {note?.text ?? ''}
        </p>
        <p class="rpt-settings-file" id="rptSettingsFile" hidden={settings === null}>
          {settings === null ? '' : translateKey(place.served ? 'settings.file' : 'settings.fileOnly', { file: settings.file })}
        </p>
      </div>
    </>
  );
}
