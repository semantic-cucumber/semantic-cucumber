import { BRIDGE_NAME, type PageBridge } from '../navigation/page-bridge';
import { takeOverPage } from './page-entry';
import { SERVER_PAGE_SCREENS } from './screens';
import { lendServerPageNavigation } from '../navigation/server-page-navigation';

const bridge = (window as unknown as Readonly<Record<string, PageBridge | undefined>>)[BRIDGE_NAME];
if (bridge !== undefined) lendServerPageNavigation(bridge, window);
takeOverPage(SERVER_PAGE_SCREENS);
