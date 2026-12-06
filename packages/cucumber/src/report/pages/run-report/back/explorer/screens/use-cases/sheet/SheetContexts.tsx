import { usePageContext } from '../../../../../../../shell/start/page-context';
import { Text } from '../../../../../../../ui/components/Text';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { ContextShown, VerdictShown } from './use-case-sheet-view';

/** The contexts the use case was played in, each with what was answered and what that proves of the rights. */
export function SheetContexts({ contexts }: { readonly contexts: readonly ContextShown[] }) {
  return (
    <>
      <Text said={{ key: 'context.title' }} tag="div" class="subh" markup />
      <table class="ctx">
        <tbody>
          {contexts.map((context, index) => (
            <tr>
              <td class="ctx-who">
                <ContextWho context={context} path={`contexts.${index}`} />
              </td>
              <td>
                <ContextOutcomes context={context} path={`contexts.${index}`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ContextWho({ context, path }: { readonly context: ContextShown; readonly path: string }) {
  return (
    <>
      <span class="ctx-actor" {...shownAt(`${path}.actor`)}>
        {context.actor}
      </span>{' '}
      <ContextSetting context={context} path={path} />
    </>
  );
}

function ContextSetting({ context, path }: { readonly context: ContextShown; readonly path: string }) {
  const { translate } = usePageContext();
  if (context.empty === 'dash') return <span class="muted">—</span>;
  if (context.empty !== null)
    return (
      <span class="ctx-role" {...shownAt(`${path}.empty`)}>
        {translate(context.empty)}
      </span>
    );
  return (
    <>
      {context.roles.map((role, index) => (
        <span class="ctx-role" {...shownAt(`${path}.roles.${index}`)}>
          {role}
        </span>
      ))}
      {context.scopes.map((scope, index) => (
        <span class="ctx-scope" {...shownAt(`${path}.scopes.${index}`)}>
          {translate(scope)}
        </span>
      ))}
      {context.relation !== null && (
        <span class="ctx-scope" {...shownAt(`${path}.relation`)}>
          {translate(context.relation)}
        </span>
      )}
    </>
  );
}

function ContextOutcomes({ context, path }: { readonly context: ContextShown; readonly path: string }) {
  return (
    <>
      {context.outcomes.map((outcome, index) => (
        <>
          {index > 0 && <span class="muted"> · </span>}
          <span class={`code http-${outcome.tone}`} {...shownAt(`${path}.outcomes.${index}.code`)}>
            {outcome.code}
          </span>{' '}
          {outcome.faded ? (
            <span class="unproven-text">
              <ContextVerdict verdict={outcome.verdict} path={`${path}.outcomes.${index}.verdict`} />
            </span>
          ) : (
            <ContextVerdict verdict={outcome.verdict} path={`${path}.outcomes.${index}.verdict`} />
          )}
        </>
      ))}
    </>
  );
}

function ContextVerdict({ verdict, path }: { readonly verdict: VerdictShown; readonly path: string }) {
  const { translate } = usePageContext();
  const hint = verdict.hint === undefined ? {} : { title: translate(verdict.hint), 'data-shown-title': `${path}.hint` };
  return (
    <span class={`ctx-v ctx-v-${verdict.tone}`} {...hint} {...shownAt(`${path}.text`)}>
      {translate(verdict.text)}
    </span>
  );
}
