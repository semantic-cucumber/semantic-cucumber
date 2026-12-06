import type { BlindSource, HomeBlindView } from './home-guidance-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { Disclosure } from '../../../../../ui/components/Disclosure';
import { Text } from '../../../../../ui/components/Text';

/** A source the report lacks: what it is, what the report cannot show without it, the remedy. */
export function MissingSource({ source, path }: { readonly source: BlindSource; readonly path: string }) {
  return (
    <>
      <Text class="blind-what" said={source.what} path={`${path}.what`} markup />
      <Text class="blind-effect" said={source.effect} path={`${path}.effect`} />
      <Text class="blind-fix" said={source.fix} path={`${path}.fix`} markup />
    </>
  );
}

/** What the report cannot see: the sources missing for the whole project, the gravest shown, the others folded. */
export function HomeGuidance({ blind }: { readonly blind: HomeBlindView | null }) {
  const { translate } = usePageContext();
  const lines = (sources: readonly BlindSource[], path: string) => (
    <ul>
      {sources.map((source, at) => (
        <li>
          <MissingSource source={source} path={`${path}.${at}`} />
        </li>
      ))}
    </ul>
  );
  return (
    <div id="homeBlind" class="home-blind" hidden={!blind}>
      {blind && (
        <>
          <Text tag="div" class="blind-head" said={blind.head} path="blind.head" />
          {lines(blind.shown, 'blind.shown')}
          {blind.more && (
            <Disclosure summary={translate(blind.more)} path="blind.more">
              {lines(blind.folded, 'blind.folded')}
            </Disclosure>
          )}
        </>
      )}
    </div>
  );
}
