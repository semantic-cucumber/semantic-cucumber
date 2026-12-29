import { postJson, serverReading } from '../../../../shell/served/server-request';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { localeFlag } from '../../../../ui/text/locale-flags';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { LOCALE_STORAGE_KEY } from '../../../../shell/start/page-start';
import {
  portAnswerOf,
  settingsShownOf,
  SETTINGS_ADDRESS,
  type PortAnswerShown,
  type ServerSettings,
  type SettingsShown,
  type SettingsView,
} from './settings-view';
import { escapeHtml } from '../../../../../support/html-escape';

const GEAR =
  '<svg class="settings-gear" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const CHECK = '<svg class="lang-check" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5l2.3 2.3 4.7-5"/></svg>';
// The report keeps the reader's choice in the browser too: it follows the homes.

/** What the guard reads of the panel: its view, the settings read and the answer on the port. */
interface SettingsPanelShown {
  readonly view: SettingsView;
  readonly shown: SettingsShown | null;
  readonly answer: PortAnswerShown | null;
}

function writeSetting(key: string, value: string): Promise<string | undefined> {
  return postJson('/settings', { key, value }).then(
    (response) => (response.ok ? undefined : response.text().then((said) => said || String(response.status))),
    (error: unknown) => String(error),
  );
}

/**
 * The user's settings at the foot of the rail, the ones the report's gear shows: the language, the port of the
 * served pages, the file that keeps them. They are the machine's, not a project's: every page with a rail offers
 * them. Only a served page can write them; a page written to a file hides the panel. It opens upwards.
 */
export function RailSettings({ view }: { readonly view: SettingsView }) {
  const { translate, locale, place } = usePageContext();
  const words = useMemo(() => ({ portSaved: translate(view.words.portSaved), file: translate(view.words.file) }), [view]);
  const root = useRef<HTMLDivElement & { shownView?: SettingsPanelShown }>(null);
  const button = useRef<HTMLButtonElement>(null);
  const languages = useRef<HTMLUListElement>(null);
  const port = useRef<HTMLInputElement>(null);
  const [offered, setOffered] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState<SettingsShown | null>(null);
  const [answer, setAnswer] = useState<PortAnswerShown | null>(null);
  const options = () => Array.from(languages.current?.querySelectorAll<HTMLElement>('[data-locale]') ?? []);

  useLayoutEffect(() => setOffered(place.served), []);
  useLayoutEffect(() => {
    if (offered && root.current) root.current.shownView = { view, shown, answer };
  });
  // Read when opened: the server's settings, the port and the file, whichever page the panel sits on.
  const load = () => {
    serverReading(SETTINGS_ADDRESS)
      .then((response) => (response.ok ? (response.json() as Promise<ServerSettings>) : undefined))
      .then(
        (settings) => {
          if (!settings) return;
          const read = settingsShownOf(settings, words);
          setShown(read);
          if (port.current) port.current.value = read.port;
        },
        () => undefined,
      );
  };
  const show = () => {
    setOpen(true);
    load();
    (languages.current?.querySelector<HTMLElement>('.on') ?? options()[0])?.focus();
  };
  const close = (back: boolean) => {
    setOpen(false);
    if (back) button.current?.focus();
  };
  const move = (step: number) => {
    const all = options();
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };
  const choose = (option: HTMLElement) => {
    if (option.classList.contains('on') || busy !== null) return;
    const code = option.getAttribute('data-locale') ?? '';
    setBusy(code);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, code);
    } catch {
      // A browser that keeps nothing still has the server's setting.
    }
    writeSetting('locale', code).then(() => location.reload());
  };
  useEffect(() => {
    const elsewhere = (event: MouseEvent) => {
      if (open && !(event.target as Element).closest('#railSettings')) close(false);
    };
    document.addEventListener('click', elsewhere);
    return () => document.removeEventListener('click', elsewhere);
  }, [open]);
  const onPanelKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if ((event.target as HTMLElement).tagName === 'INPUT') return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if ((event.key === 'Enter' || event.key === ' ') && (document.activeElement as HTMLElement | null)?.getAttribute('data-locale')) {
      event.preventDefault();
      choose(document.activeElement as HTMLElement);
    }
  };

  return (
    <div class="rail-lang" id="railSettings" hidden={!offered} ref={root}>
      <button
        class="lang-button"
        id="settingsButton"
        type="button"
        aria-haspopup="true"
        aria-expanded={open ? 'true' : 'false'}
        title={translate(view.open)}
        data-shown-title="view.open"
        ref={button}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            show();
          }
        }}
        dangerouslySetInnerHTML={{
          __html: `${GEAR}<span data-shown="view.open">${escapeHtml(translate(view.open))}</span>${localeFlag(locale)}<span class="lang-caret" aria-hidden="true"></span>`,
        }}
      />
      <div class="lang-menu settings-panel" id="settingsPanel" hidden={!open} aria-busy={busy === null ? undefined : 'true'} onKeyDown={onPanelKey}>
        <div class="settings-label" {...shownAt('view.language')}>
          {translate(view.language)}
        </div>
        <ul
          class="settings-languages"
          id="languageMenu"
          role="listbox"
          aria-label={translate(view.languagesLabel)}
          ref={languages}
          onClick={(event) => {
            const option = (event.target as Element).closest<HTMLElement>('[data-locale]');
            if (option) choose(option);
          }}
        >
          {view.languages.map((language, index) => (
            <li
              class={`lang-option${language.on ? ' on' : ''}${busy === language.code ? ' busy' : ''}`}
              role="option"
              tabindex={-1}
              lang={language.code}
              data-locale={language.code}
              aria-selected={language.on ? 'true' : 'false'}
              dangerouslySetInnerHTML={{
                __html: `${localeFlag(language.code)}<span data-shown="view.languages.${index}.name">${escapeHtml(language.name)}</span>${CHECK}`,
              }}
            />
          ))}
        </ul>
        <div id="settingsPort" hidden={shown === null}>
          <div class="settings-label" {...shownAt('view.port')}>
            {translate(view.port)}
          </div>
          <div class="settings-row">
            <input type="number" id="settingsPortValue" min="1024" max="65535" ref={port} />
            <button
              type="button"
              id="settingsPortSave"
              {...shownAt('view.save')}
              onClick={() => writeSetting('port', port.current?.value ?? '').then((refusal) => setAnswer(portAnswerOf(refusal, words)))}
            >
              {translate(view.save)}
            </button>
          </div>
        </div>
        <p
          class={`settings-note${answer?.bad === true ? ' bad' : ''}`}
          id="settingsNote"
          hidden={answer === null}
          {...(answer === null ? {} : shownAt('answer.text'))}
        >
          {answer?.text ?? ''}
        </p>
        <p class="settings-file" id="settingsFile" hidden={shown === null} {...(shown === null ? {} : shownAt('shown.file'))}>
          {shown?.file ?? ''}
        </p>
      </div>
    </div>
  );
}
