import { Given, Then, When, within } from '@semantic-cucumber/cucumber';

import { PhotosPage } from '../semantics/pages/photos.page';
import { photosApi } from '../semantics/systems/photos';

Given.Fact('the photo API serves the photo {id:string} from {path:string}').applyIn(photosApi.photo, (photo, { id, path }) =>
  photo.whenParams({ id }).succeedsWithFile(200, path),
);

When.ActorInteractsWithUI('{actor} opens the photo page', ({ actor }) => actor.open(PhotosPage));

Then.Fact('the page shows a photo {width:int} pixels wide').shown(PhotosPage.width, within('5s'), (shown, { width }) =>
  shown.should.contain({ text: String(width) }),
);

Given.Fact('the photo API is unavailable').applyIn(photosApi, (api) => api.unavailable());

Then.Fact('the page tells that the photo is unavailable').shown(PhotosPage.width, within('5s'), (shown) =>
  shown.should.contain({ text: 'unavailable' }),
);
