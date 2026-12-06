import { usePageContext } from '../../../../../../../shell/start/page-context';

/** The heading over the views of a scenario, in the reader's language. */
export function ScenarioTouches() {
  const { translateKey } = usePageContext();
  return <>{translateKey('explore.scenario.touches')}</>;
}
