import { fileURLToPath } from 'node:url';

import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Shopper } from './actors/shopper.actor';

const infra = back({ baseUrl: 'http://localhost:3914' })
  .withDatabase({ url: 'mysql://root:root@localhost:3915/shop' })
  .withExternalApis({ mockUrl: 'http://localhost:9201', baseline: { mappings: fileURLToPath(new URL('../mapping', import.meta.url)) } });

initSemantics({ actors: { shopper: Shopper }, infra });
