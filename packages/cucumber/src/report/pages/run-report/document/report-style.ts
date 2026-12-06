import reportBaseStyle from './report-base.css';
import reportSharedStyle from './report-shared.css';
import frameStyle from '../frame/frame.css';
import pageStyle from './page.css';
import uiStyle from '../../../ui/ui.css';
import incompleteStyle from '../back/explorer/screens/incomplete/incomplete.css';
import failuresStyle from '../back/explorer/screens/failures/failures.css';
import eventStyle from '../back/explorer/screens/events/event.css';
import replayStyle from '../back/explorer/screens/scenario/replay/replay.css';
import explorerStyle from '../back/explorer/explorer.css';
import homeStyle from '../back/home/home.css';
import boxStyle from '../back/explorer/screens/scenario/box/box.css';
import frontStyle from '../front/front.css';
import catalogStyle from '../back/explorer/screens/catalog.css';
import useCaseStyle from '../back/explorer/screens/use-cases/list/use-case.css';
import systemStyle from '../back/explorer/screens/systems/system.css';
import sequenceStyle from '../back/explorer/screens/scenario/sequence/sequence.css';
import payloadStyle from '../back/explorer/screens/scenario/payload/payload.css';
import sectionsStyle from '../back/home/sections/sections.css';
import wayStyle from '../shared/way/way.css';
import rightsStyle from '../back/rights/rights.css';
import scriptStyle from '../back/explorer/screens/scenario/script/script.css';
import apiStyle from '../back/explorer/screens/apis/api.css';
import holesStyle from '../back/explorer/holes/holes.css';
import clientStyle from '../../../shell/served/client.css';
import gaugeStyle from '../../../ui/components/gauge.css';
import httpCodeToneStyle from '../../../ui/http-code-tone.css';

// The cascade reads them in this order: a zone's rules come after the rules shared by all.
export const REPORT_STYLE = [
  reportBaseStyle,
  reportSharedStyle,
  frameStyle,
  pageStyle,
  uiStyle,
  incompleteStyle,
  failuresStyle,
  eventStyle,
  replayStyle,
  explorerStyle,
  homeStyle,
  boxStyle,
  frontStyle,
  catalogStyle,
  useCaseStyle,
  systemStyle,
  sequenceStyle,
  payloadStyle,
  sectionsStyle,
  wayStyle,
  rightsStyle,
  scriptStyle,
  apiStyle,
  holesStyle,
  clientStyle,
  gaugeStyle,
  httpCodeToneStyle,
].join('');
