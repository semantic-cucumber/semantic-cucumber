import type { MessageKey } from '../../../i18n';
import { BRIDGE_NAME, type PageBridge } from '../navigation/page-bridge';

const NOTICE_ID = 'noRightNotice';
const SHOWN_FOR_MS = 15_000;

export function sayNoRight(): void {
  if (document.getElementById(NOTICE_ID) !== null) return;
  const notice = document.createElement('div');
  notice.id = NOTICE_ID;
  notice.setAttribute('role', 'alert');
  notice.textContent = pageWord('served.noRight');
  notice.style.cssText =
    'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:9999;max-width:min(92vw,44rem);padding:.6rem 1rem;border-radius:12px;background:#5b1f1f;color:#fff;font:13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)';
  document.body.appendChild(notice);
  setTimeout(() => notice.remove(), SHOWN_FOR_MS);
}

function pageWord(key: MessageKey): string {
  const bridge = (window as unknown as Record<string, PageBridge | undefined>)[BRIDGE_NAME];
  return bridge === undefined ? key : bridge.createTranslator(bridge.catalogs[bridge.locale], bridge.locale)(key);
}
