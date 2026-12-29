import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

class GiftCards extends Systems.SqlDatabase.with({ name: 'db:gift-cards', tables: { rows: table<Row>('gift_cards', { key: 'id' }) } }) {}

export const giftCards: GiftCards = GiftCards.create();
