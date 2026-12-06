import { Given, Then, When, within } from '@semantic-cucumber/cucumber';
import { Layout } from '../semantics/pages/layout.page';

Given.BrowserIs('the visitor browses on a phone', { screen: { width: 390, height: 844 } });

When.ActorPerforms('the {actor} opens the menu', ({ actor }) => actor.click(Layout.openMenu));

Then.Fact('the tabs are folded behind the Menu button')
  .not.shown(Layout.navigation, within('5s'))
  .shown(Layout.menuButton, within('5s'));
Then.Fact('the tabs are shown, without a Menu button')
  .shown(Layout.navigation, within('5s'))
  .not.shown(Layout.menuButton, within('5s'));
Then.Fact('the menu offers the {tab:string} tab').shown(Layout.tabs, within('5s'), (tabs, { tab }) => tabs.should.contain({ name: tab }));
