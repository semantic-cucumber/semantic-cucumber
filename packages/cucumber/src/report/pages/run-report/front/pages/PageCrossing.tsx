import { useLayoutEffect, useRef } from 'preact/hooks';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import type { CrossingLead, OutsideScopesLead, PageCrossingScreen } from './page-crossing';
import { ActionCounts } from './ActionCounts';

type Viewed = HTMLElement & { shownView?: unknown };

/** The use cases crossing a page, each opening its sheet, and the two leads folded under their count. */
export function PageCrossing({ leads, onUseCase }: { readonly leads: PageCrossingScreen; readonly onUseCase: (name: string) => void }) {
  const { translate } = usePageContext();
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (place.current as Viewed).shownView = leads;
  }, [leads]);
  return (
    <div class="fp-crossing" ref={place}>
      {leads.counts.length > 0 && (
        <p class="fp-counts">
          <ActionCounts lines={leads.counts} path="counts" />
        </p>
      )}
      {leads.useCases && <CrossingUseCases useCases={leads.useCases} onUseCase={onUseCase} />}
      {leads.outsideOnly && <Lead lead={leads.outsideOnly} path="outsideOnly" />}
      {leads.untouched && <Lead lead={leads.untouched} path="untouched" />}
      {leads.seenOnlyDisabled && <Lead lead={leads.seenOnlyDisabled} path="seenOnlyDisabled" />}
      {leads.outsideScopes && <OutsideScopes lead={leads.outsideScopes} />}
      {leads.inShadow && <p class="fp-lead-note" {...shownAt('inShadow')} dangerouslySetInnerHTML={{ __html: translate(leads.inShadow) }} />}
    </div>
  );
}

function Lead({ lead, path }: { readonly lead: CrossingLead; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <details class="fp-lead">
      <summary
        title={lead.hint && translate(lead.hint)}
        {...(lead.hint ? { 'data-shown-title': `${path}.hint` } : {})}
        {...shownAt(`${path}.label`)}
        dangerouslySetInnerHTML={{ __html: translate(lead.label) }}
      />
      <ul>
        {lead.actions.map((action, at) => (
          <li {...shownAt(`${path}.actions.${at}`)}>{translate(action)}</li>
        ))}
      </ul>
    </details>
  );
}

function OutsideScopes({ lead }: { readonly lead: OutsideScopesLead }) {
  const { translate } = usePageContext();
  return (
    <details class="fp-lead">
      <summary {...shownAt('outsideScopes.label')}>{translate(lead.label)}</summary>
      <p class="fp-lead-note" {...shownAt('outsideScopes.invitation')}>
        {translate(lead.invitation)}
      </p>
      <ul>
        {lead.actions.map((action, at) => (
          <li>
            <span {...shownAt(`outsideScopes.actions.${at}.label`)}>{translate(action.label)}</span>
            {action.declared && (
              <>
                {' '}
                <span class="fp-lead-tag" {...shownAt(`outsideScopes.actions.${at}.declared`)}>
                  {translate(action.declared)}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function CrossingUseCases({ useCases, onUseCase }: { readonly useCases: NonNullable<PageCrossingScreen['useCases']>; readonly onUseCase: (name: string) => void }) {
  const { translate } = usePageContext();
  return (
    <p class="fp-crossed">
      <span class="fs-journey-l" {...shownAt('useCases.label')}>
        {translate(useCases.label)}
      </span>{' '}
      {useCases.names.map((name, at) => (
        <>
          {at > 0 && ' · '}
          <a
            href="#"
            onClick={(clicked) => {
              clicked.preventDefault();
              onUseCase(name);
            }}
            {...shownAt(`useCases.names.${at}`)}
          >
            {name}
          </a>
        </>
      ))}
    </p>
  );
}
