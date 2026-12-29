import { Given, Then, When, within } from '@semantic-cucumber/cucumber';

import { ConditionsPage } from '../semantics/pages/conditions.page';

Given.BrowserIs('it is {instant:string}', ({ instant }) => ({ clock: instant }));
Given.BrowserIs('the browser is offline', { online: false });
Given.BrowserIs('the screen is {width:int} by {height:int}', ({ width, height }) => ({ screen: { width, height } }));
Given.BrowserIs('the page may locate the user', { permissions: ['geolocation'] });

When.ActorInteractsWithUI('{actor} opens the conditions page', ({ actor }) => actor.open(ConditionsPage));

Then.Fact('the page reads {instant:string} as now').shown(ConditionsPage.now, within('5s'), (shown, { instant }) => shown.should.contain({ text: instant }));
Then.Fact('the page says it is {network:string}').shown(ConditionsPage.network, within('5s'), (shown, { network }) => shown.should.contain({ text: network }));
Then.Fact('the page is {width:int} wide').shown(ConditionsPage.width, within('5s'), (shown, { width }) => shown.should.contain({ text: String(width) }));
Then.Fact('locating the user is {state:string}').shown(ConditionsPage.geolocation, within('5s'), (shown, { state }) => shown.should.contain({ text: state }));
