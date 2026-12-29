import ACTOR_SCRIPT from 'virtual:ide-views-script/actor';
import { pageDocument } from './page-document';
import type { PageHost } from './page-host';
import ACTOR_SHEET from './styles/actor.css';

export function actorPage(host: PageHost, body: string): string {
  return pageDocument(host, { sheets: [ACTOR_SHEET], script: ACTOR_SCRIPT, body });
}
