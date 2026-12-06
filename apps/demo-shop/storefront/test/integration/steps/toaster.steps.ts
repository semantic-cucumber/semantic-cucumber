import { Then, within } from '@semantic-cucumber/cucumber';
import { Layout } from '../semantics/pages/layout.page';

// The journal: a toast that appeared during the step, even if it has gone since.
Then.Fact('a success toast reads {text:string}').appears(Layout.toasts, within('5s'), (toasts, { text }) =>
  toasts.should.contain({ status: 'success', text }),
);
Then.Fact('an info toast reads {text:string}').appears(Layout.toasts, within('5s'), (toasts, { text }) =>
  toasts.should.contain({ status: 'info', text }),
);
Then.Fact('an error toast reads {text:string}').appears(Layout.toasts, within('5s'), (toasts, { text }) =>
  toasts.should.contain({ status: 'error', text }),
);

// The present: a window shorter than the toast's own delay proves it stays; a longer one, that it goes.
Then.Fact('the toast {text:string} is still shown').shown(Layout.toasts, within('2s'), (rows, { text }) =>
  rows.should.contain({ text }),
);
Then.Fact('no toast is shown anymore').shown(Layout.toasts, within('6s'), (rows) => rows.should.beEmpty());
