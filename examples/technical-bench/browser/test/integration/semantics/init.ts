import { initSemantics } from '@semantic-cucumber/cucumber';
import { front } from '@semantic-cucumber/system';

import { Member } from './actors/member.actor';
import { Newcomer } from './actors/newcomer.actor';
import { ArchivePage } from './pages/archive.page';
import { CrowdPage, DraftsPage, MisplacedPage, WidgetsPage } from './pages/capture.page';
import { BoardPage } from './pages/board.page';
import { ClubEventsPage, ClubPage, ClubProfilePage, LetterPage, LettersPage, LockersPage, StoragePage } from './pages/club.page';
import { ConditionsPage } from './pages/conditions.page';
import { KeptPage } from './pages/kept.page';
import { LatePage } from './pages/late.page';
import { NotesPage } from './pages/notes.page';
import { PhotosPage } from './pages/photos.page';
import { DialogsPage } from './pages/dialogs.page';
import { BoxesPage, FieldsPage, RadiosPage, RemovalsPage, SignInPage, StatesPage, WishlistPage, OrdersPage } from './pages/forms.page';
import { FrontDeskPage, Layout, NewsletterPage } from './pages/frame.page';
import { OrderListPage } from './pages/order-list.page';
import { PostcodePage } from './pages/postcode.page';
import { PricePage } from './pages/price.page';
import { SessionPage } from './pages/session.page';

const infra = front({
  baseUrl: process.env['BENCH_URL'] ?? 'http://localhost:3910',
  headless: process.env['HEADLESS'] !== 'false',
  replay: process.env['REPLAY'] === 'true',
}).withExternalApis('interception');

initSemantics({
  actors: { member: Member, newcomer: Newcomer },
  pages: [ArchivePage, SessionPage, NotesPage, KeptPage, LatePage, ConditionsPage, PhotosPage, PricePage, PostcodePage, DialogsPage, Layout, FrontDeskPage, NewsletterPage, OrderListPage, BoardPage, RadiosPage, StatesPage, SignInPage, BoxesPage, FieldsPage, RemovalsPage, WishlistPage, OrdersPage, ClubPage, ClubEventsPage, ClubProfilePage, LettersPage, LetterPage, LockersPage, StoragePage, MisplacedPage, DraftsPage, CrowdPage, WidgetsPage],
  infra,
});
