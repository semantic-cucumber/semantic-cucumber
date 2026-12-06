import { lendExplorerToPage } from '../../pages/run-report/back/explorer/page-link/page-explorer';
import { followTopbarHeight } from '../../pages/run-report/frame/topbar-height';
import { takeOverPage } from './page-entry';
import { startReportPage } from './page-start';
import { REPORT_SCREENS } from './screens';

const bridge = startReportPage(window);
if (bridge !== undefined) {
  lendExplorerToPage(bridge);
  followTopbarHeight(document, window);
  takeOverPage(REPORT_SCREENS);
}
