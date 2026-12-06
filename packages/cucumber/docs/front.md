# Testing a front end

This page is the complete reference for testing a web front end with semantic-cucumber: wiring a
browser, describing pages, acting as a user, checking what the screen shows, signing actors in, and
reading the replay of a scenario in the report.

It assumes you know the basics from the [get started](../README.md). The rest of the surface (actors,
use cases, events, back-end systems, assertions, CLI) lives in the [reference](reference.md), the
ideas behind it in [concepts](concepts.md), and where each file goes in
[project structure](project-structure.md).

## Contents

1. [How a front is tested](#1-how-a-front-is-tested)
2. [Wire the browser](#2-wire-the-browser)
3. [Describe a page](#3-describe-a-page)
4. [Find an element](#4-find-an-element)
5. [Say what an element is](#5-say-what-an-element-is)
6. [Act on the page](#6-act-on-the-page)
7. [Check what the page shows](#7-check-what-the-page-shows)
8. [Check navigation, storage and cookies](#8-check-navigation-storage-and-cookies)
9. [Mock and observe the API the front calls](#9-mock-and-observe-the-api-the-front-calls)
10. [Push real-time events to the page](#10-push-real-time-events-to-the-page)
11. [Sign actors in and out](#11-sign-actors-in-and-out)
12. [Several ways to do the same step](#12-several-ways-to-do-the-same-step)
13. [Replay a scenario in the report](#13-replay-a-scenario-in-the-report)
14. [Plug in another browser tool](#14-plug-in-another-browser-tool)
15. [Pitfalls and error messages](#15-pitfalls-and-error-messages)

The examples follow one small application throughout, a shop's storefront: a catalog, a cart with its
checkout dialog, a toaster, order pages fed by a WebSocket, an account menu and a sign-in page.

---

## 1. How a front is tested

A front end is a system under test like any other:

- **Inputs** are the user's gestures (navigate, click, type…) and the events pushed to the page
  (a WebSocket message).
- **Outputs** are what changes on screen, the current route, `localStorage`, cookies, and the calls
  the page makes to its API.

You never assert HTML. A page declares its elements once, each with a **reading** that turns a DOM
element into a plain object (`{ title, status }`), and your `Then` steps assert those objects the
same way they assert database rows or published messages.

Three packages are involved:

| Package | What you use it for | Where you import it |
|---|---|---|
| `@semantic-cucumber/cucumber` | steps, `UI`, `Browser`, actors, CLI | steps, `semantics/` |
| `@semantic-cucumber/playwright` | `front()`, the reference Playwright client | `semantics/` only |
| `@semantic-cucumber/system` | `Systems.ExternalAPI`, `Operation`, the ports | `semantics/` and `init.ts` only, never a steps file |

`@semantic-cucumber/playwright` has `@playwright/test` (>= 1.42) as a peer dependency; older versions download a Chromium that no longer starts on recent macOS:

```bash
npm install --save-dev @semantic-cucumber/cucumber @semantic-cucumber/system \
  @semantic-cucumber/playwright @playwright/test
npx playwright install chromium
```

---

## 2. Wire the browser

### The `front()` builder

`front()` builds the infrastructure of a front: it launches a browser through the reference
Playwright client and derives the browser driver from it. Declare it in `semantics/` and hand it to
`initSemantics`:

```ts
// semantics/browser.ts
import { front } from '@semantic-cucumber/playwright';

export const infra = front({
  baseUrl: process.env['APP_BASE_URL'],
  headless: process.env['HEADLESS'] !== 'false',
  replay: process.env['REPLAY'] === 'true',
})
  .withApi('interception')
  .withPush('websocket', { url: '**/live', messageFactories: { relay: (eventName, payload) => ({ type: eventName, ...(payload as object) }) } });

export const browserClient = infra.client;
```

```ts
// semantics/init.ts
import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { infra } from './browser';
import { Customer } from './actors/customer.actor';
import { Layout } from './pages/layout.page';
import { CatalogPage } from './pages/catalog.page';
import { CartPage } from './pages/cart.page';

initSemantics({
  actors: { customer: Customer, visitor: Actors.Anonymous },
  pages: [Layout, CatalogPage, CartPage],
  infra,
});
```

`front(config?)` options, all optional:

| Option | Default | Meaning |
|---|---|---|
| `baseUrl` | `http://localhost:4300` | the application under test; relative paths given to `navigate` resolve against it |
| `headless` | `true` | `false` shows the browser window |
| `replay` | `false` | records the scenario for the report's replay (see [§13](#13-replay-a-scenario-in-the-report)) |
| `locale` | the machine's | the browser's language (`fr-FR`), Playwright's option: a date or a price reads the same on every machine |
| `timezoneId` | the machine's | the browser's time zone (`Europe/Paris`), Playwright's option |

A `When` that acts in the browser waits for its element as long as Playwright does (30 s), plus a margin, rather than
Cucumber's 5 s: a slow element ends on Playwright's error, which names it. A `timeout` written on the step wins;
Cucumber's global timeout does not move.

Then, one line per family:

| Builder method | What it adds |
|---|---|
| `.withApi('interception')` | the API the page calls is mocked and observed by intercepting the browser's `fetch`/XHR requests — nothing else to run. A mock answers the calls WireMock would answer (method, path, query, headers, `contains`, `equals`); a call no mock answers goes on to the network and is kept among the calls |
| `.withApi({ baseUrl, baseline? })` | the page calls a real WireMock server at `baseUrl` (when the app itself is configured with the mock's URL) |
| `.withPush('websocket', { url: urlGlob, messageFactories })` | intercepts the WebSocket the page opens on `urlGlob` and pushes events through it, the suite playing the server; a `Systems.PushChannel` view observes what the page sends on it, its subject read from `type` or from `subjectField` / `codec` (see [§10](#10-push-real-time-events-to-the-page)); `'websocket'` only, the transport the browser lets the library intercept |

There is no default API transport: without `.withApi`, no API driver is registered, and an operation
that needs one fails with a clear message. `.withApi` is declared once: a second one is refused, since it would
replace the first without a word. One WireMock serves every external API, told apart by their paths.

What `initSemantics` does with it:

- **Listing pages is enough.** Before the first scenario the library opens the browser on the base
  URL and installs the observers of every toaster declared on a listed page. You don't declare a
  browser system anywhere else.
- **Each actor key is a placeholder type.** A UI phrase names its actor like any other:
  `'the {customer} opens the catalog'`, `'a {visitor} opens the catalog'`. No actor is implied: a phrase
  whose features say "the user opens the catalog" declares the actor under that word
  (`actors: { user: Customer }`) and writes `'the {user} opens the catalog'`.
- **Isolation.** Before each scenario the library clears the browser's cookies, `localStorage`,
  `sessionStorage` and IndexedDB.
  You don't write a `Before` hook for it.

### Using your own client class

A real application often needs something app-specific: an init script installed before the app
boots, a wait for the framework to be ready, a way to push events that cannot be intercepted at the
network edge. Subclass the reference client and pass the instance:

```ts
// semantics/browser.ts
import { Playwright, front } from '@semantic-cucumber/playwright';
import type { BrowserContext, Page } from '@playwright/test';

class ShopBrowserClient extends Playwright.BrowserClient {
  readonly pushChannel = 'WebSocket';

  protected override async prepareContext(context: BrowserContext): Promise<void> {
    await context.addInitScript({ path: 'test/support/bridge.js' });
  }

  protected override async afterInitialLoad(page: Page): Promise<void> {
    await page.waitForSelector('app-root[ready]');
  }

  async pushEvent(topic: string, message: unknown): Promise<void> {
    await this.page.evaluate(([t, m]) => (window as any).__bridge.emit(t, m), [topic, message] as const);
  }
}

export const infra = front({ client: new ShopBrowserClient({ baseUrl: 'http://localhost:4200' }) })
  .withApi({ baseUrl: 'http://localhost:8080' });
```

- `Playwright.BrowserClient` is the reference client class. Its constructor takes the same config as
  `front()`. `page` and `context` are `protected`.
- `prepareContext(context)` runs before the first page is created: install init scripts here.
- `afterInitialLoad(page)` runs after the first navigation. If your app redirects at boot (an auth guard,
  say), wait for it here. The toaster observers need no wait: the browser installs them on every document,
  a reload or a redirect the application makes included.
- A client that has a `pushEvent(topic, message)` method (the `EventPushingClient` interface) pushes into the
  page itself: declare that channel with `.withPush('client', { messageFactories })`. A client that cannot push
  is refused there. The optional `pushChannel` names the channel in the replay ("message WebSocket received").
- `front({ client })` keeps the client's type: `infra.client` exposes your own methods.

What the browser keeps for the application (a cart, a preference) is not set through the client: it is a
system you declare and set in a `Given.Fact`, like a table on the back (see [§8](#8-check-navigation-storage-and-cookies)).
The reference client also has `seedCookie(name, value)`, for a cookie that is not a session. Never use it to sign
someone in: a session belongs to the actor (see [§11](#11-sign-actors-in-and-out)).

### Lower-level pieces

`Drivers.browser(client)` and `Drivers.browserApi(network)` (from `@semantic-cucumber/system`) build
the drivers that `front()` derives. You only need them to assemble an infrastructure by hand (see
[§14](#14-plug-in-another-browser-tool)). `FrontInfra` is the class `front()` returns, and
`BrowserSurface` is the type of a client it accepts (`BrowserClient & BrowserNetwork`).

---

## 3. Describe a page

A page is a named view of the browser, with a route and a scope. It **owns** what it shows: the elements built
with `UI.components.*`, which you read and act on, and the bare `UI.by.*` locators you only act on, all declared
under `elements`.

```ts
// semantics/pages/catalog.page.ts
import { UI } from '@semantic-cucumber/cucumber';

export const CatalogPage = UI.page({
  route: '/products',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The catalog',
  elements: {
    products: UI.components.list(UI.by.testId('product-row'), {
      fields: { name: '.name', price: '.price' },
      description: 'The products on sale',
    }),
    suggestions: UI.components.list(UI.by.css('#catalog-suggestions [role="option"]')),
    loadError: UI.components.alert(UI.by.testId('catalog-error')),
    category: UI.components.dropdown('Category'),
    retry: UI.components.button('Retry'),
    search: UI.by.label('Search'),
  },
});
```

```ts
// semantics/pages/cart.page.ts
import { UI } from '@semantic-cucumber/cucumber';

export const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'authenticated',
  description: 'The cart',
  elements: {
    lines: UI.components.list(UI.by.testId('cart-line'), {
      fields: { name: '.name', quantity: '.quantity', total: '.line-total' },
      description: 'The lines of the cart',
    }),
    checkout: UI.components.dialog('Place your order', { confirm: 'Place the order', dismiss: 'Cancel' }),
    checkOut: UI.components.button('Check out'),
    giftWrap: UI.by.label('Gift wrapping'),
  },
});
```

```ts
// semantics/pages/layout.page.ts — what every page shares
import { UI } from '@semantic-cucumber/cucumber';

export const Layout = UI.layout({
  description: 'Application chrome',
  scope: [UI.by.css('header'), UI.by.css('footer'), UI.by.css('app-toaster')],
  elements: {
    toasts: UI.components.toaster(UI.by.css('app-toaster .toast'), {
      data: (element) => ({
        status: element.classList.contains('error') ? 'error' : 'success',
        text: element.querySelector('.text')?.textContent?.trim() ?? '',
      }),
    }),
    tabs: UI.components.tabs(UI.by.css('header nav'), { tab: 'link' }),
    accountMenu: UI.components.menu(UI.by.testId('signed-in-as')),
  },
});
```

| `UI.page({ … })` field | Meaning |
|---|---|
| `route` | the page's path, written from its first `/`; also what `Then.UI.RouteIs` expects for a typed page. A route without its first `/` is refused when the page loads, by `check` and by `generate page` |
| `scope` | the element the page is shown in. What stands in it counts for the page. `UI.by.css('…')` or `UI.by.testId('…')`, a list of them, or `UI.wholeScreen` for a page that takes the whole screen without the layout. Required, see [The scope of a page](#the-scope-of-a-page) |
| `access` | who may see the page: `'public'`, `'authenticated'` (any signed-in user) or `'restricted'` (a signed-in user with a particular right, the only access that expects a signed-in user refused, a 403). Required on a content page, as a use case's access is: the run proves it, it never deduces it. Refused on a page a refusal lands on |
| `description` | the business name the report shows |
| `role` | optional `PageRole`, `CONTENT` by default (see [§8](#8-check-navigation-storage-and-cookies)) |
| `elements` | what the page shows, each under a name that becomes a property of the page. An element built with `UI.components.*`, `UI.components.button` and `UI.components.link` included, is read by a `Then.Fact` and passed to the actor's gestures: `actor.click(page.checkOut)`, `actor.choose`, `confirm`, `expand`… A bare `UI.by.*` locator is a place you act on without reading it, for instance `actor.fill(page.email, …)` |

Every name on the page is yours. An element may be called `description`, `route` or `scope` without changing the
route, description or scope the page declares. Open a page with `actor.open(page)`, giving the parameters its route names.

`UI.layout({ description, scope, elements })` is the same thing for the application chrome:
toaster, navigation bar. It has no route, and its scope is most often a list: the header, the footer, the toaster.

### The scope of a page

The scope says where the page is shown on the screen. Write it under the route:

- **one element**, found by CSS or by a test id: `scope: UI.by.css('main')`. When every page is shown in the same element,
  one constant of the project does it, `const CONTENT = UI.by.css('main')`.
- **a list**, for the several roots of the layout: `scope: [UI.by.css('header'), UI.by.css('footer')]`.
- **`UI.wholeScreen`**, for a page shown without the layout, a sign-in on the whole screen.

A scope found by a role, a label or a text is refused by TypeScript, since the browser tells which element holds
another only by a CSS selector or a test id. A CSS selector that only a test engine understands (`>>`, `text=`, `:has-text(`) is refused when the page
loads, with what to write instead.

In Angular, a routed page is not shown inside `<router-outlet>` but beside it, in the element of its component. Its
scope is that element, `UI.by.css('app-cart-page')`. The parent of `<router-outlet>` most often holds the header too.

Every page that you read must be listed in `initSemantics({ pages })`. A toaster on an unlisted page
throws instead of silently seeing nothing.

`semantic-cucumber generate page <name> --route <route> --scope <css> --access <public|authenticated|restricted>` creates
the file under `semantics/pages/` and lists it in `init.ts` (see the [reference](reference.md) for the CLI).
`--whole-screen` takes the place of `--scope` for a page shown on the whole screen. For a page the
application leads a refused user to, `--role <unauthenticated|forbidden|not-found>` takes the place of `--access`, and
the page declares its role, `role: PageRole.UNAUTHENTICATED` for a 401. In a front, `semantic-cucumber init` asks for
these pages after the grid, one address per status, Enter for none. It asks once where the pages are shown, and writes
that scope in each page it creates.

A page's access and a use case's access are two things. The page says who may see the screen: a guard refuses at the
navigation. The use case says who may do the action: the screen refuses the gesture. A public product page can hold an
"add to the cart" reserved to a signed-in user. A use case cannot be more open than the page it starts on, though: a
`public` or `login` use case that opens an `authenticated` page could not be played by a visitor, and `check` refuses
it.

---

## 4. Find an element

`UI.by.` says **how to find** an element. A locator is plain data. The browser client resolves it with
its own engine, so your declarations never depend on Playwright.

| Locator | Finds | Notes |
|---|---|---|
| `UI.by.role(role, name?)` | an element by ARIA role and accessible name | the name is matched **exactly** by default; `UI.by.role('button', { name: 'Save', exact: false })` matches a substring |
| `UI.by.label(text)` | a form field by its `<label>` or `aria-label` | a **part** of the label is enough, as a label often runs on (`Gift wrapping` in `Gift wrapping €4.00 per parcel`). `UI.by.label('Password', { exact: true })` asks for the whole label, when a part also finds another element |
| `UI.by.text(text)` | an element by the text it shows | |
| `UI.by.testId(id)` | `[data-testid="id"]` | the most stable across refactors |
| `UI.by.css(selector)` | a CSS selector | explicit on purpose: a class is styling, and it changes with the design |

The accessible name comes from the element's text, `aria-label`, `aria-labelledby` or `title`.

`UI.by.role` follows **implicit** roles: `UI.by.role('option')` also matches the `<option>`s of a native
`<select>`. When you need the options of a custom listbox only, scope it:
`UI.by.css('[role="listbox"] [role="option"]')`.

Build a locator in a step when it depends on the data. Giving each row's buttons a name that includes
the product's name makes the target unambiguous:

```ts
When.ActorPerforms('the {customer} removes {name:string} from their cart', ({ customer, name }) =>
  customer.click(UI.by.role('button', { name: `Remove ${name}` })),
);
```

---

## 5. Say what an element is

`UI.components.` says **what an element is**. There is one factory per interface pattern, named after the
ARIA pattern and never after a look (`menu`, not `burgerMenu`). The factory fixes the kind of
element, gives it a default reading and, for some kinds, a gesture.

A factory's target is either a **string**, always the accessible name as shown on screen (never
parsed, never interpreted as CSS), or a **locator** from `UI.by.`.

### Elements you read

| Factory | A string target means | Default reading (one row per element) | Read as |
|---|---|---|---|
| `UI.components.toaster(locator, options?)` | (locator only, `UI.by.css` or `UI.by.testId`) | `{ text }` | journal |
| `UI.components.dialog(target, options?)` | a dialog with that name | `{ heading }`: the visible title first, else `aria-label` | state |
| `UI.components.list(locator, options?)` | (locator only) | `{ text }` per item | state |
| `UI.components.table(target, options?)` | a table with that name | one row per data `<tr>`, keyed by the column headers | state |
| `UI.components.alert(target, options?)` | an `alert` with that name | `{ text }` | state |
| `UI.components.tooltip(target, options?)` | a `tooltip` with that name | `{ text }` | state |
| `UI.components.section(target, reading?, options?)` | a `region` with that name | `{ text }` | state |
| `UI.components.element(locator, reading?, options?)` | (locator only) | `{ text }` | state |

- A **journal** catches each element as it appears, and keeps it. That is what you want for toasts,
  which vanish on their own. A **state** is read on demand, as the screen shows it now.
- The locator of `UI.components.list` designates the **items**: a list row has no structure of its own (`li`,
  `[role=option]`…). The locator of a `table`, `tabs` or `menu` designates the **container**.
- `UI.components.section` is a named region of the page: a `<section>` with its heading, a `role="region"`.
  `UI.components.element` is the last resort, for a block that matches no pattern (a total, a photo, a notice):
  it takes a `UI.by` locator only, since a name means nothing without a role. Both take, second, a
  reading function or an options object, and are often read only for their presence,
  with `.shown(element)` and no callback.
- `UI.components.dialog(target, { confirm, dismiss })` also declares the dialog's buttons, looked up **inside**
  the dialog. A string is the name of a button in the dialog.

### Elements you read and act on

| Factory | Default reading | Gesture |
|---|---|---|
| `UI.components.dropdown(target, options?)` | `{ value, options }`. A string target is the field's **label** | `actor.choose(field, option)` selects the option |
| `UI.components.tabs(target, { tab? })` | `{ name, selected }` per tab. A string target is a `tablist` with that name | `actor.choose(tabs, name)` clicks the tab of that name inside the bar. `tab: 'link'` for a navigation bar made of links |
| `UI.components.menu(trigger, { entry? })` | `{ expanded }`. A string target is the trigger button's name | `actor.choose(menu, entry)` opens the menu, then clicks the entry (role `menuitem`, or the `entry` role you give) |
| `UI.components.disclosure(trigger, { content? })` | `{ expanded: boolean \| null }` | `actor.expand(it)` / `actor.collapse(it)` click the trigger only if needed |

A tab counts as selected when it has `aria-selected="true"`, `aria-current="page"` or the class
`active`.

A disclosure reads its state from the trigger's `aria-expanded`. If the trigger has none, name the
content it shows with `content: UI.by.css('…')`. The content then counts as open when it is laid out
with a width and a height, so a panel collapsed with `max-height: 0` reads as closed even though it
is still in the DOM.

### Buttons and links

| Factory | A string means | Reads |
|---|---|---|
| `UI.components.button(target, options?)` | `UI.by.role('button', name)` | `{ text, enabled }` |
| `UI.components.link(target, options?)` | `UI.by.role('link', name)` | `{ text, href }`, `href` as written in the page |

A button or a link is declared under `elements` like any other element: the actor clicks it with
`actor.click(CartPage.checkOut)`, and a `Then.Fact(…).shown(CartPage.checkOut, …)` reads it. A button is disabled
when it matches `:disabled`, by its own attribute or by a disabled `fieldset` around it, or when it carries
`aria-disabled="true"` or stands inside an element that does, such as a group of buttons. The nearest element that
carries `aria-disabled` prevails, whatever its case, so a group marked `"false"` inside keeps its buttons enabled. The
library applies this rule everywhere it needs to know: in the reading `{ enabled }`, in a
refusal `Then.UI.AccessDenied(…).disables`, and in the report's inventory of actions. A place you only act on
without reading it is a bare `UI.by.` locator among the elements: `search: UI.by.label('Search')`, then
`actor.fill(CatalogPage.search, term)`.

### Text fields

| Factory | A string means | Reads |
|---|---|---|
| `UI.components.textbox(target, { error? })` | `UI.by.label(label)` | `{ value, invalid, error, enabled }` |

A text field you also read is a `UI.components.textbox` under `elements`. The actor fills it with
`actor.fill(ProductPage.comment, text)` and empties it with `actor.clear(ProductPage.comment)`, and a `Then` reads what
it holds: `(field) => field.should.match({ value: 'Lovely mug' })`. The field is disabled by the same rule as a
button. It is invalid when its `aria-invalid` holds any value other than `"false"` or an empty
value (`true`, `spelling` or `grammar`, whatever its case), or when it matches `:user-invalid`. In a browser that does not
support `:user-invalid`, only `aria-invalid` counts.

The value of a password field, an `<input type="password">`, is not read in plain text. While the field is empty,
`value` is `''`, so that you can still check that it is empty. As soon as something is typed in it, `value` holds eight
dots (`••••••••`), whatever the length of the password, and you compare the value with these dots to check that a
password was typed. The other keys read as they do for any field. The library also replaces with these dots the text
that `actor.fill` types into such a field, so the password appears neither in the report nor in the message of a step
that fails. When the page shows the password in plain text by switching the field to `type="text"`, the library reads
it in plain text, since the user sees it at that moment.

`error` is the text of the message linked to the field, read only while the field is invalid, as ARIA reads it. The
library looks for it in this order:

1. the elements whose ids `aria-errormessage` lists;
2. the elements whose ids `aria-describedby` lists, an attribute that often designates a hint as well;
3. the element you declare with `error`, when the page links no message to the field:
   `UI.components.textbox('E-mail', { error: UI.by.testId('email-error') })`. It takes `UI.by.css` or `UI.by.testId`.

The ids are looked up in the root the field stands in, a shadow root included, then in the document. When nothing
links a message to the field, `error` is `null`. When the declared message is not in the page, or is empty, it is
`''`. When an attribute lists ids none of which is in the page, the reading also carries
`danglingLink: { attribute, ids }`, and a failed check names that link.

### Checkboxes and switches

| Factory | A string means | Reads |
|---|---|---|
| `UI.components.checkbox(target, options?)` | `UI.by.label(label)` | `{ label, checked, enabled }` |

A checkbox you also read is a `UI.components.checkbox` under `elements`, and so is a switch (`role="switch"`). The actor ticks it
with `actor.check(CartPage.giftWrap)` and unticks it with `actor.uncheck(CartPage.giftWrap)`, and neither gesture
changes a box already in the state it asks for. A switch named only by its content is not found by its label: declare it with
`UI.components.checkbox(UI.by.role('switch', 'Dark mode'))`.

Many fronts hide the box itself and draw their own. When a click cannot reach the box, the actor clicks one of its
labels that shows. When no label shows, declare what the user clicks with `toggleWith`, for example
`UI.components.checkbox('Alerts', { toggleWith: UI.by.css('.alerts-track') })`. Since such a click toggles the box, the actor clicks
only when the state must change, then reads the box again and fails if it did not change. Without a label or
`toggleWith`, the gesture fails once the wait for the box runs out, and says what to declare. A disabled box is
refused at once. This applies to a `UI.components.checkbox` or a `UI.components.radioGroup` a page declares: a bare `UI.by` locator is
checked by the browser driver, as before.

A native `<input type="checkbox">`, or a radio given to the factory, is read by its current state, not by the
attribute it was rendered with. `aria-checked` on it is ignored: ARIA in HTML forbids it on a native box, whose own
state prevails. Any other element is read by its `aria-checked`. `checked` is `'mixed'` for a box partly ticked, an
`indeterminate` input or `aria-checked="mixed"`. A switch, native or not, and a radio have no such state, so they read
off then. `label` is read from `aria-labelledby` (its ids looked up in the box's root, a shadow root included, then in
the document), else `aria-label`, else its `<label>` elements, else its own text, else its `title`. It is the name
the browser computes: what the page hides is left out, including an icon marked `aria-hidden`, and white space is
collapsed. The name read can still differ from the browser's for a text a component renders in its shadow root, the
`alt` of an image inside the label, and an icon drawn by CSS. The box is disabled by the same rule as a button.

A failed check names the element by the string its factory was given, `"Gift wrapping"`, the same for a
`UI.components.button` and a `UI.components.textbox`: the label read holds the whole text of the `<label>`, a hint included. An element
found by a locator is named by what it reads.

### Radio groups

| Factory | A string means | Reads |
|---|---|---|
| `UI.components.radioGroup(target, options?)` | `UI.by.role('radiogroup', name)` | `{ name, chosen, options, enabled }` |

A group of radio buttons is a `UI.components.radioGroup` under `elements`. A string finds the element of role `radiogroup` by its
accessible name, a `<fieldset role="radiogroup">` named by its `<legend>` included. A `<fieldset>` without a `role`
attribute has the role `group`, which the string does not find: declare it with `UI.components.radioGroup(UI.by.role('group', 'Delivery'))`. `UI.by.label` is
not used because it misses a name given by a `<legend>`, and matches any field whose label contains the name.

The group reads its own name, `name`, and its radios, `options`, each one `{ value, label }`. `chosen` is the radio
checked now, or `null` while none is. A native radio is read by its current state, an element of role `radio` by its
`aria-checked`. The value of either is its `value` attribute: a radio without that attribute, native or not, takes its
name as its value, where a browser would give a native one the value `"on"`. Names are the ones the browser
computes: what the page hides is left out, including an icon marked `aria-hidden`, a `title` names an element nothing
else names, and white space is collapsed. The radios in the open shadow roots of the group's descendants are read too. The group is disabled by
the same rule as a `UI.components.button`, and also when every radio in it is.

The actor picks a radio with `actor.choose(ProductPage.rating, '4')`. The library reads the radios of the group, takes
the one whose value is `'4'`, else the one whose name is `'4'`, and checks it. A radio found by its value is located by
that value, the data of the step, since a radio does not always have a name. When no radio has that value or name, the gesture fails and lists
the radios the group offers. When the group or the radio is disabled, it fails at once and says so. In both cases it
checks nothing. The library reads the radios by its own reading, so a group whose reading you replaced with `fields`
or `data` can still be chosen. `should.haveChosen` and `should.beEnabled` check what `.shown` reads, so such a
reading keeps them only while it still gives their keys.

When the page hides the radio, as a Bootstrap button group or a star rating does, the actor clicks one of its labels
that shows. When no label shows, declare what the user clicks with `chooseWith`, which receives the value of the radio:
``UI.components.radioGroup('Your rating', { chooseWith: (value) => UI.by.css(`.star[data-value="${value}"]`) })``. Unless the radio
is already chosen, the actor clicks it, then reads the group again and fails if the radio is not chosen. Without a
label or `chooseWith`, the gesture fails once the wait for the radio runs out, and says what to declare. In the report,
the radio counts as acted on, and the replay frames what was clicked.

### Reading options

Every reading factory takes these options:

| Option | Meaning |
|---|---|
| `fields: { key: 'css' }` | each key is the trimmed text of the sub-element the CSS designates. This is the common case, and it needs no code |
| `data: (element) => T` | a reading of your own. It runs **inside the page**, serialized: keep it pure, with no reference to variables of your test code |
| `read: 'journal' \| 'state'` | changes how the element is read, without changing its kind |
| `description` | the caption shown in the report (defaults to the key) |
| `capture: true \| 'css'` | attaches a screenshot of the element, or of another element given by CSS, to the effect in the report. It is shown, never asserted |

The reading's type flows into your steps. `CatalogPage.products` reads `{ name, price }`
as strings, so a step's callback receives typed rows with no annotation, and
`rows.should.contain({ nmae: 'x' })` fails to compile.

### Escape hatch

- An element is never located by a function: the analysis and the report could not name it. The
  last of several is read with the whole list, and the phrase says which one counts; an element by
  its content is `UI.by.css` (`tr:has(.status--late) button.cancel`); what CSS cannot express gets a
  `data-testid` in the application.

---

## 6. Act on the page

### The actor does the gestures

A UI action is an ordinary `When.ActorPerforms`. The actor carries the gestures, which are provided
by the library and the same in every application:

```ts
import { When } from '@semantic-cucumber/cucumber';
import { CatalogPage } from '../semantics/pages/catalog.page';

When.ActorPerforms('the {customer} opens the catalog', ({ customer }) => customer.navigate('/products'));

When.ActorPerforms('the {customer} searches for {term:string}', ({ customer, term }) =>
  customer.fill(CatalogPage.search, term),
);
```

`{customer}` is the actor declared as `customer` in `initSemantics`: the word `customer`, or a name introduced
as one. The article is the phrase's own, written before the placeholder. The callback receives it under that key, with the phrase's other placeholders
([reference](reference.md#placeholders)).

A gesture acts on **one** element. When its target finds several on screen, three `Remove` buttons in a cart of
three lines, the actor waits up to 2 seconds for a rendering to settle, then fails the step with
`The button "Remove" matches 3 elements on screen`, and says how to tell them apart. It never
clicks the first: the test would then depend on the order the page shows the lines in. A copy the browser does not
display, kept for another screen size (`display: none`, `visibility: hidden`), does not count. One only made
transparent or moved off screen does. A button repeated in each row of a list is declared in the list's `actions`, and the
gesture names its row: `actor.click(CartPage.lines.row({ name: 'Lamp' }).remove)`.

| Gesture | Effect |
|---|---|
| `actor.navigate(path)` | goes to that address (a full load, like a deep link) |
| `actor.open(page, params?)` | goes to a declared page's route, its parameters filled in (`open(OrderPage, { orderId })` for `/orders/:orderId`) |
| `actor.click(target)` | clicks a page element (`CartPage.checkOut`), a `Dom.*` element or a `By.*` locator (`CartPage.giftWrap`) |
| `actor.fill(target, value)` | types into a field |
| `actor.select(target, option)` | selects an option in a native `<select>` |
| `actor.press(key)` | presses a key (`'Escape'`, `'Enter'`, `'ArrowDown'`) on the focused element |
| `actor.focus(target)` | gives focus to an element without clicking it, for the key press that follows |
| `actor.check(target)` / `actor.uncheck(target)` | ticks / unticks a checkbox (no-op if already in that state) |
| `actor.hover(target)` | hovers, revealing a tooltip or a menu |
| `actor.waitFor(target)` | waits for a target to be shown, and does nothing to it |
| `actor.clear(target)` | empties a field |
| `actor.dragTo(source, destination)` | drags one element onto another |

Waiting and actionability (visible, enabled, stable) are the browser tool's job. With the reference
client, Playwright's auto-waiting applies to every gesture.

`actor.focus(target)` gives focus without clicking and without moving the mouse, so that the next
`actor.press(key)` reaches that element whatever the tab order of the screen. With the reference client, it
fails when the element cannot receive focus, rather than letting the key go elsewhere. A test that checks the
keyboard path itself plays `actor.press('Tab')` instead.

A gesture waits for its own target. When that target is shown before the application can answer it, as a
button drawn before the data it acts on has loaded, wait first for a sign that the application is ready:
`actor.waitFor(target)`, then the gesture. A fixed pause would be too short on a slow machine and wasted on
a fast one.

Each gesture waits for its element as long as the client says (30 s with Playwright), then fails naming it.
A `When` that plays a use case of the screen is not bounded as a whole: it may play as many gestures as its
use case needs, and fails only when it goes longer than a gesture may without making one, naming the last.
A `timeout` written on the `When` bounds the whole step instead.

### Gestures on page elements

Some elements bring their own gestures. Pass the page element itself, not a locator:

| Gesture | On | Does |
|---|---|---|
| `actor.choose(element, option)` | `UI.components.dropdown` | selects `option` |
| | `UI.components.tabs` | clicks the tab named `option` inside the bar |
| | `UI.components.menu` | opens the menu, then clicks the entry |
| | `UI.components.radioGroup` | checks the radio whose value is `option`, else whose name is `option` |
| `actor.confirm(dialog)` / `actor.dismiss(dialog)` | `UI.components.dialog` with `confirm` / `dismiss` | clicks that button inside the dialog |
| `actor.expand(element)` / `actor.collapse(element)` | `UI.components.disclosure` | reads `{ expanded }`, then clicks the trigger only if needed |

```ts
When.ActorPerforms(
  'the {customer} orders their cart gift-wrapped',
  async ({ customer }) => {
    await customer.navigate('/cart');
    await customer.check(CartPage.giftWrap);
    await customer.click(CartPage.checkOut);
    await customer.confirm(CartPage.checkout);
  },
);
```

A composed gesture (open, tick, confirm) is just a step written as a sequence. It needs no library
primitive.

### Name what the user wants: a use case of the screen

When the gestures of a step add up to something the user wants, such as placing an order or cancelling
one, declare it as a use case with a `ui` entry. The report then names the intention instead of a
list of clicks.

```ts
import { UseCases } from '@semantic-cucumber/cucumber';
import { OrderPage } from '../../pages/order.page';

export const cancelOrder = UseCases.create({
  description: 'Cancel an order',
  ui: {
    access: 'authenticated',
    exec: async (customer, { orderId }: { orderId: string }) => {
      await customer.open(OrderPage, { orderId });
      await customer.click(OrderPage.cancel);
      await customer.confirm(OrderPage.cancelDialog);
    },
  },
});
```

The step plays it the way a back plays its use cases:

```ts
When.ActorPerforms('the {customer} cancels the order {orderId:string}', ({ customer, orderId }) =>
  customer.performs(cancelOrder, { orderId }),
);
```

- **`access`** is required, as on an `http` entry: `'authenticated'`, `'restricted'`, `'public'` or `'login'`. Only
  `'restricted'` expects a signed-in user to be refused (403): `'authenticated'` lets any signed-in user play it.
- **`exec`** receives the actor, then the input the step passes, always one object (`{ orderId }`), or nothing when
  the use case takes no value. The gestures go through the actor, which is why a `ui` entry receives it. The entry
  types it as the library's `Actor`, so you name the parameter and write no annotation. An `exec` annotated with a
  class of your project that has members of its own does not compile.
- **Any actor may perform it**, as with an `http` entry. `visitor.performs(cancelOrder, { orderId })` compiles, and
  the application is what refuses the visitor, which a `Then.UI.AccessDenied` checks as the unauthenticated case. What
  the `exec` needs to know about the actor is passed in the input, as in
  `customer.performs(openAccount, { email: customer.email })`. A helper that several `exec` share takes
  `actor: Actor` (`import { type Actor } from '@semantic-cucumber/cucumber'`).
- **The exec starts with `actor.open(<page>)`.** It says where the use case starts, and the page loads
  once every `Given` has set the state. A gesture played before any `open` or `navigate` is refused, and
  the message names the use case.
- **The route's parameters are typed.** `open(OrderPage)` without `{ orderId }` does not compile, and
  `open(CartPage, { orderId })` neither, since `/cart` names none.
- **Several ways to play it** form a table of named triggers, chosen with `.by`, as on an `http` entry:
  `ui: { fromCart: { access, exec }, fromProduct: { access, exec } }`, then
  `customer.performs(placeOrder.by('fromProduct'), { sku })`. Each trigger has its own input object. Every trigger
  declares the same access, since a gesture has one whichever way the actor reaches it. `check` and the loading
  refuse a table whose triggers declare different accesses.
- **`semantic-cucumber check`** warns when it cannot tell which page an exec opens: a page held by a
  variable, or opened by a helper. Write the page as its declared constant.

### Two kinds of navigation

- `actor.navigate(url)` is navigation by address: the document reloads, like a deep link.
- A click on a link (`actor.click(UI.components.link('Cart'))`, or `actor.choose(Layout.tabs, 'Cart')`) is
  in-app navigation: the router handles it, nothing reloads, and in-page state survives.

Pick the one the user does, never the one that suits the framework.

### The rules of a UI action

- A UI action has **no result** to assert. Its effects are checked by `Then.Fact` steps.
- The actor is written in the sentence (`{customer}`, `{actor}`): an action naming none is refused before
  the first scenario.
- Gestures need a browser driver. Without `front()` in `initSemantics`, the first gesture throws a
  clear error.

---

## 7. Check what the page shows

Each element of a page is an observable that a `Then.Fact` reads (described in the
[reference](reference.md)). Three verbs read it:

- **`.appears`**: something new showed during the `When`. On a toaster, a toast it caught, even gone since. On an
  element read as it stands, an occurrence it did not show when the `When` began: a row, a dialog that opened.
- **`.disappears`**: something shown when the `When` began is gone at the check: a dialog confirmed, a row removed,
  a toast closed.
- **`.shown`**: what the page shows at the check. Bare, the element is visible; a callback reads what it shows.

The callback of `.appears` receives the new occurrences, the callback of `.disappears` the ones gone, the callback of
`.shown` everything the element shows. The route, the storage and the cookies of the browser are read by `.holdsIn`.
A key of a storage you declared is also checked as a change, by `.changedIn`
([Declare what the browser keeps](#declare-what-the-browser-keeps)).

```ts
import { Then, within } from '@semantic-cucumber/cucumber';
import { Layout } from '../semantics/pages/layout.page';
import { CartPage } from '../semantics/pages/cart.page';
import { CatalogPage } from '../semantics/pages/catalog.page';

// What appeared: every toast caught during the step's window.
Then.Fact('a success toast reads {message:string}').appears(Layout.toasts, within('5s'),
  (toasts, { message }) => toasts.should.contain({ status: 'success', text: message }));

// What is shown: read again until it matches, for up to 5 seconds.
Then.Fact('the cart holds {quantity:string} {name:string} for {total:string}').shown(CartPage.lines, within('5s'),
  (rows, { quantity, name, total }) => rows.should.contain({ name, quantity, total }));

// Visible or not, decided by the browser.
Then.Fact('the catalog failed to load').shown(CatalogPage.loadError, within('5s'));
Then.Fact('no suggestion is shown').not.shown(CatalogPage.suggestions, within('5s'));

// The state of a button, read again until it matches.
Then.Fact('checking out is not offered').shown(CartPage.checkOut, within('5s'), (button) => button.should.beDisabled());

// A field refused, with its message.
Then.Fact('the e-mail is refused').shown(SignUpPage.email, within('5s'), (field) => field.should.beInvalid('Enter a valid e-mail'));

// A box ticked, or not.
Then.Fact('gift wrapping is ticked').shown(CartPage.giftWrap, within('5s'), (box) => box.should.beChecked());

// The radio chosen in a group, by its value or its name.
Then.Fact('four stars are given').shown(ProductPage.rating, within('5s'), (group) => group.should.haveChosen('4'));

// What went away during the When.
Then.Fact('the order dialog is closed').disappears(CartPage.checkout, within('5s'));
```

- **`within('5s')`** matters on a front. Rendering is asynchronous, so the element is read again and again until
  the check passes or the time runs out.
- **A check on the screen reads the elements the browser displays.** An element the page keeps hidden
  (`display: none`, `visibility: hidden`, an empty box) is not read, so a hidden copy never passes for what the user
  sees. One only made transparent or moved off screen is read. A checkbox is read when the box or one of its labels
  shows, since a page often hides the box and draws its label. A box that declares `toggleWith` is read as long as it
  is in the page, so `.not.shown` does not apply to it.
- **`.shown` and `.not.shown`** answer "is it shown?". `.not.shown` passes when no element is displayed.
  **`rows.should.haveAtLeast(1)` / `rows.should.beEmpty()`**, in the callback of a `.shown`, answer "did the reading
  find anything?", on the same elements.
- **A button, a link, a text field, a checkbox and a radio group are each declared as one element**, and `.shown` on
  one of them needs exactly one on screen. With none, the step fails as for an element that is not shown. With several,
  it fails with `The button "Remove" matches 3 elements on screen` and the way to tell them apart, and the callback
  is not called. Under a `within`, the reading is done again until one is left or the time runs out.
- **The callback of a `.shown` on one of these five elements reads the element itself**, not a list, and its `should`
  carries the checks of its kind beside `match`, `equal` and `satisfy`. The library runs the callback again within the
  budget until the check passes. A failure names the check, then the element by the string its page declared it with
  (`UI.components.button('Check out')`), else by its description or its key in the page, then what was read. `.appears` and `.disappears` still
  read a list of occurrences.
- **`should.beEnabled()` and `should.beDisabled()`** check the state of a button, a text field, a checkbox or a radio
  group. The failure gives the state the element stayed in, as in
  `should.beDisabled failed on "Check out". It is enabled.` A link has no such state, and the step does not compile.
- **`should.beInvalid(message?)`** checks that a `UI.components.textbox` is invalid and, given a message, that its
  error reads that message, compared as a whole. When the page links no message to the field, the failure gives the
  ways to link one, which are `aria-errormessage`, `aria-describedby` on a field marked `aria-invalid="true"`, and
  the `error` option of the factory. A message taken from a parameter of the step is passed the same way,
  `(field, { text }) => field.should.beInvalid(text)`. A callback that returns the check without calling it,
  `(field) => field.should.beInvalid`, does not compile, and fails at run time if it is async.
- **`should.beChecked()` and `should.beUnchecked()`** check that a `UI.components.checkbox` is ticked or not, as in
  `should.beChecked failed on "Gift wrapping". It is unchecked.` A box partly ticked (`'mixed'`) is neither, and both
  checks fail on it with that state.
- **`should.haveChosen(choice)`** checks that a `UI.components.radioGroup` has the radio of that value checked, else
  the radio of that name, the rule `actor.choose` follows. The failure names both radios, as in
  `should.haveChosen failed on "Your rating". Expected "4" (4 stars), but "5" (5 stars) is chosen.` A choice that no
  radio of the group has fails and lists the radios.
- **A check is offered only where the element can be in that state.** A button has no invalid state and a text field
  no checked one, so the step does not compile. An element whose reading you replaced with `data` or `fields` keeps
  the checks of the states that reading still gives. When that reading is no object, a text for instance, the
  callback reads a list as for any other element.
- **A use case that opens its page measures the screen from that page.** When the use case opens its page and then
  makes a gesture on it, `.appears` and `.disappears` compare what the screen shows at the check with what the page
  showed at that gesture, once the page has no call under way, not with the start of the `When`, before the page was
  there. The library knows the page has finished rendering from its calls alone: a page that renders after a timer or
  an animation, with no call, is read too early, and so is one whose calls are more than 100 ms apart. A long-polling
  request holds the wait to its bound of 3 seconds. What the page shows as it loads is
  not new, and something shown at the opening can go. A use case that only opens its page is its arrival: what the page
  shows as it loads is then what it produced. The measure of the scenario also closes on a page at rest, so what the
  application does after the last `Then` passed can show up as an effect nobody checked.
- **`.disappears` needs something to go.** On an element not shown when the `When` began, it fails: "… was not shown
  when the When began: it could not disappear". `.not.disappears(element, immediately() | throughout(…))` checks that
  everything is still there, with the same condition.
- **An absence is `.not` before the verb**: `.not.appears(Layout.toasts, throughout('3s'))` for no toast during three
  seconds, a filter keeping the ones that count.
- The DocString or DataTable attached to the step is compared in the callback, which receives it under `docString`
  or `table`:

  ```ts
  Then.Fact('a toast is shown with:').appears(Layout.toasts, within('5s'), (toasts, { docString }) =>
    toasts.should.contain(docString));
  ```

  A step played with one that no callback reads is refused.
- **`rows.should.contain(subset)`** passes when one row contains the subset; given the step's DataTable, when
  each of its rows has a row of its own. The other checks, and how a cell is read, are in the
  [reference](reference.md#12-checks-should).

### A toaster, read two ways

A toaster keeps every toast that appeared during the `When`: `.appears` reads that, and a toast that showed then
went counts. `.shown` reads what it shows at the check, for a toast that stays until it is closed:

```ts
Then.Fact('the toast {text:string} is still shown').shown(Layout.toasts, within('2s'),
  (rows, { text }) => rows.should.contain({ text }));

Then.Fact('no toast is shown anymore').not.shown(Layout.toasts, within('6s'));
```

A toaster read as a journal is located with `UI.by.css` or `UI.by.testId`: its observer runs inside the page and
catches each toast as it appears, before an accessible name can be computed. A role or a label is refused.

---

## 8. Check navigation, storage and cookies

The browser itself exposes three outputs, on `Browser`:

| Observable | One row per | Row |
|---|---|---|
| `Browser.route` | the current page | `{ route }`: the path, origin removed |
| `Browser.storage` | `localStorage` entry | `{ key, value }` |
| `Browser.cookies` | cookie | `{ name, value }` |

```ts
import { Browser, Then, within } from '@semantic-cucumber/cucumber';

Then.Fact('the browser keeps a cart').holdsIn(Browser.storage, within('5s'),
  (rows) => rows.should.contain({ key: 'cart' }));

Then.Fact('a session cookie is set').holdsIn(Browser.cookies, within('5s'),
  (cookies) => cookies.should.contain({ name: 'session' }));
```

### Declare what the browser keeps

A cart kept in `localStorage` is the front's own data, as a table is a service's. Declare it once in `semantics/`,
with its keys and the type of their values:

```ts
// semantics/storage.ts
import { key, Systems } from '@semantic-cucumber/system';

export const shopStorage = Systems.BrowserStorage.create({
  name: 'storage:shop',
  area: 'local',
  keys: {
    cart: key<CartLine[]>('cart'),
    theme: key<string>('pref.theme', { format: 'text' }),
  },
});
```

A `Given.Fact` sets it, and a `Then` checks one of its keys as it checks a table:

```ts
// steps/cart.steps.ts
Given.Fact('the customer has previously put {quantity:int} {sku:string} in their cart').applyIn(shopStorage, (storage, { quantity, sku }) =>
  storage.keys.cart.write([{ sku, quantity }]),
);

// The When wrote the key: an output of the use case.
Then.Fact('the browser keeps {quantity:int} {sku:string} in the cart').changedIn(shopStorage.keys.cart, within('5s'), (lines, { quantity, sku }) =>
  lines.should.contain({ sku, quantity }),
);

// What the key keeps at the check, whoever wrote it: a state.
Then.Fact('the cart still keeps {sku:string}').holdsIn(shopStorage.keys.cart, (lines, { sku }) => lines.should.contain({ sku }));

// The key is no longer there, which an emptied cart is not.
Then.Fact('the browser forgets the cart').changedIn(shopStorage.keys.cart, within('5s'), (lines) => lines.should.beAbsent());
```

| Verb | What it checks | In the report |
|---|---|---|
| `.changedIn(key, …)` | The `When` changed what the browser keeps under the key. It fails when the key kept its value, a value a `Given` posed included. | An output of the use case, checked. |
| `.not.changedIn(key, immediately())` | The `When` left the key as it was. | Nothing: an absence. |
| `.holdsIn(key, …)` | What the key keeps at the check. It says nothing of who wrote it. | Nothing. A write of the `When` it reads stays « not checked ». |

- The callback of `.changedIn` receives what the browser keeps now under the key, as the callback of `.holdsIn` does.
  It is not called when nothing changed. A change is given time by `within`, never held by `throughout`.
- What the callback receives carries `should`. A list or an object is observed, as what a `.shown` reads
  (`lines.should.contain(…)`, `lines.where(…)`), and a text or a number is verified by `equal` and `satisfy`, a text
  by `match` too (`offer.should.equal('closed')`, `offer.should.match(/^closed/)`).
- `should.beAbsent()` passes when the browser keeps nothing under the key. An empty list and an empty text are values
  the browser keeps, verified by `beEmpty()` and `equal('')`. When nothing is kept, every other check fails with a
  message that names the key.
- A definition is shared by every scenario that says its phrase. Where a `Given` poses the value and the `When` leaves
  it, `.changedIn` fails: give that state a phrase of its own, checked by `.holdsIn`.
- A key keeps one value, which changes as a whole: `.createdIn`, `.updatedIn` and `.removedFrom` are those of a
  table, and `.not.changedIn` takes no filter.
- The change is measured from the moment the page of the use case opened, when the use case then makes a gesture:
  what a page writes as it opens, the products seen for instance, is not what the gesture wrote. A use case played by
  its opening alone, or a `When` whose gestures begin before a use case opens its page, is measured from the start of
  the `When`. The session the library puts in the browser for the actor is never counted.
- When a `Then` reads by `.holdsIn` a key or a table the `When` wrote and nothing checks that write, the report says
  so under the effect, and the editor on that step, with the verb to write. A step that read the very key, table or
  store comes first. A step that read the whole system is named too, as a guess, since it may have looked at another
  table. On a key or a store, a quick fix changes the verb.

- A value is written and read as JSON; `{ format: 'text' }` keeps a plain text as is. A stored value that is not JSON
  fails the step that reads it, with the key and the start of the text.
- A key the browser does not hold is checked with `should.beAbsent()`.
- Each declared key is watched like a table, with what the browser keeps under it. `watchUnassertedWrites: false` in
  the declaration takes the storage out of that watch. What counts as an effect nobody checked is said in
  [Effects nobody checked on a front](#effects-nobody-checked-on-a-front).
- The `Given` writes before the scenario loads the app: the library leaves the browser on an empty page of the
  application's origin between two scenarios, and empties the storage.
- The report shows the state the scenario set, in the system it declares, and no longer counts the `Given` as a
  classic one.
- `area` says where the keys live, and which methods of the client read and write them; the reference client has
  them all:

| `area` | Where | Client methods |
|---|---|---|
| `'local'` | `localStorage` | `readStorage()`, `seedStorage(entries)` |
| `'session'` | `sessionStorage`, the tab's | `readSessionStorage()`, `seedSessionStorage(entries)` |
| `'cookies'` | cookies that are not a session, set on the application's address | `readCookies()`, `seedCookie(name, value)` |

An IndexedDB database has stores of records rather than keys. Declare it with `Systems.BrowserDatabase`, giving the
version the application opens and the options it gives each store:

```ts
// semantics/systems/drafts.ts
import { store, Systems } from '@semantic-cucumber/system';

export const draftsDb = Systems.BrowserDatabase.create({
  name: 'storage:drafts',
  database: 'drafts',
  version: 1,
  stores: { notes: store<Note>('notes', { keyPath: 'id' }) },
});

// steps/drafts.steps.ts
Given.Fact('the browser keeps the note {text:string}').applyIn(draftsDb, (db, { text }) => db.stores.notes.write([{ id: 'n1', text }]));
Then.Fact('the browser now keeps the note {text:string}').holdsIn(draftsDb.stores.notes, within('5s'), (notes, { text }) =>
  notes.should.contain({ text }),
);
```

- `write(records)` puts each record. When the application has not created the database yet, the library creates it
  at the declared version with every declared store, so the application opening that version finds it ready; declare
  a lower version and the application's own upgrade runs over the seeded records.
- A store is checked as a key is: `.changedIn(draftsDb.stores.notes, …)` when the `When` wrote it, `.holdsIn` for what
  it holds at the check. Either callback receives the records the store holds, observed. A store always reads a
  list, so what it does not hold is verified by `beEmpty()`, on the list or on a selection of it.
- A `Then` reads the records the store holds, none when the database or the store does not exist (reading creates
  nothing). The client methods are `readIndexedDb(database, store)` and `seedIndexedDb(database, store, records)`.
- A store is watched like a key.

### Effects nobody checked on a front

A `When` that plays a use case of the screen is judged like a call to the back, however many gestures it makes. What
moved after its page opened and no effect phrase checks is an effect nobody checked, whichever gesture wrote it. The `open` is
not a gesture, and what a page wrote while opening, or by itself before the use case left it without a gesture,
belongs to the page, not to the use case. A use case that opens a second page is judged on each of them. A use case
whose `exec` only opens its page means that arrival. Everything that moved during the `When` is its own, and what no
effect phrase checks is an effect nobody checked. A `When` of gestures outside a
use case, or that plays two use cases or one twice, says nothing about whose effect is whose. Its unchecked effects are listed apart,
as other effects, never as holes. A `When` without gestures keeps the rule of the back. The measure closes once the
page is at rest after the last step, so a write the application makes after the last `Then` passed counts as well.

### Calls observed but not verified

A front calls by itself services no use case aims at: its sign-in, its feature flags, what its shell loads on every
page. So a scenario that plays in the browser, from a gesture of its `Given` on, claims no undeclared call missing. Its undeclared calls go under "Observed but
not verified", in the Box and on the use case sheet, sorted by what the library saw around them:

- **Seem to be about authentication**: on a standard route of OpenID Connect or OAuth
  (`.well-known/openid-configuration`, `token`, `authorize`, `jwks`…). A guess, since a business route may bear one of
  these words.
- **After the page opened**: made once `open` or `navigate` returned, or in a `When` that opens no page.
- **While the page loaded**: made while `open` or `navigate` ran, the actor's sign-in included when it opens a page.

A page goes on calling after `open` returned: the moment says when a call was seen, not who made it. A declared route
stays an input or an output of the use case. A scenario of the back keeps "Also touched, not declared".

### Play a scenario under conditions of the browser

What the page reads of the browser it runs in, and no test measures: the time, the network, the screen, a
permission. `Given.BrowserIs` states it, with the conditions written after the phrase, or computed from it:

```ts
Given.BrowserIs('the browser is offline', { online: false });
Given.BrowserIs('the screen is {width:int} by {height:int}', ({ width, height }) => ({ screen: { width, height } }));
Given.BrowserIs('it is {instant:string}', ({ instant }) => ({ clock: instant }));
Given.BrowserIs('the page may locate the user', { permissions: ['geolocation'] });
```

| Condition | What the page reads |
|---|---|
| `clock` | this instant as now, fixed (ISO 8601 or milliseconds); its timers still run |
| `online: false` | no network once the page has loaded: a page cannot load offline, and the network cut fails the mocks too |
| `screen: { width, height }` | this size of window |
| `permissions` | these permissions granted to the application's origin, as the browser names them |

- The report reads it as a set-up, never as a classic `Given`; it is no system, so it shows nowhere among the
  scenario's inputs.
- The library gives the browser back before the next scenario: real time flowing, the network, its own screen size,
  no permission granted.
- The language and the time zone are set for the whole run (`locale`, `timezoneId` of the reference client).
- The client needs `applyConditions(conditions)`; the reference client has it.

### `Then.UI.RouteIs`

`Then.UI.RouteIs` is a shortcut over `Browser.route`, easier to discover when you type `Then.UI.`.
It comes in two forms:

```ts
import { Then, within } from '@semantic-cucumber/cucumber';
import { CatalogPage } from '../semantics/pages/catalog.page';

// The expected route comes from the sentence: the placeholder named `route`, otherwise its only text one.
Then.UI.RouteIs('the customer lands on {route:string}', within('5s'));

// The expected route is the typed page's route.
Then.UI.RouteIs('the customer lands on the catalog', CatalogPage, within('5s'));
```

### Typed pages: access outcomes

Give the pages your app sends a refused user to a `PageRole`:

```ts
import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const ForbiddenPage = UI.page({
  route: '/forbidden',
  scope: UI.by.css('main'),
  role: PageRole.FORBIDDEN,
  description: 'Access denied',
  elements: {
    notice: UI.components.alert(UI.by.testId('forbidden'), { fields: { heading: 'h2' } }),
  },
});
```

| `PageRole` | Meaning |
|---|---|
| `CONTENT` | an ordinary page (default) |
| `UNAUTHENTICATED` | where a signed-out user is sent (401) |
| `FORBIDDEN` | where a user without the right role is sent (403) |
| `NOT_FOUND` | where an unknown address leads (404) |

The role lives on the page. When a scenario reaches such a page, the report counts it as a refusal in
its **Access rights** table (who reaches which page, who is refused) rather than as a destination.
Assert the outcome, not the redirect mechanism. Check the arrival on a refusal page with
`Then.UI.AccessDenied('…').notifiedBy(page)` rather than with `Then.UI.RouteIs`. The When then stops at
the refusal, and the refusal counts among the cases of its use case. `check` flags a `RouteIs` towards
a page of role `UNAUTHENTICATED` or `FORBIDDEN`.

### A use case refused: `Then.UI.AccessDenied`

A front cannot answer 401 or 403. It refuses in its own ways, and `Then.UI.AccessDenied` tells the library
which one the scenario expects:

```ts
Then.UI.AccessDenied('the visitor cannot place the order').hides(CartPage.checkOut);
Then.UI.AccessDenied('the customer cannot check out yet').disables(CartPage.checkOut);
Then.UI.AccessDenied('the visitor is sent to sign in').notifiedBy(LoginPage);
Then.UI.AccessDenied('the customer is told it is not allowed').notifiedBy(Layout.accessDenied);
```

| Form | The front refuses by | The When |
|---|---|---|
| `.hides(target)` | leaving out the button, link or menu entry | stops on that target, without failing |
| `.disables(target)` | showing the target disabled | stops on that target, its state read before the click |
| `.notifiedBy(page)` | sending the user to that page | may stop early, then the route reached judges |
| `.notifiedBy(element)` | showing that element, a toast or a notice | may stop early, then the element shown judges |

- **The library reads the scenario's steps before the When.** It knows which refusal to expect while the
  gestures play, so a hidden button does not make Playwright wait its whole timeout.
- **A hidden or disabled target.** Before each gesture on it, the library waits a few seconds for it to
  appear, then reads its state. Absent or disabled, the When stops there and the steps after it are not
  played. If the When goes to its end, the `Then` fails: the refusal never came. A gesture on another
  target that is missing fails as it would without a refusal.
- **A refusal the page tells.** A gesture that fails ends the When, and so does an `open` that lands on
  another page than the one asked, as a guard of the route does. The `Then` then checks the page reached
  or the element shown, within five seconds. Without the notification, it fails.
- `hides` and `disables` take a `UI.components.button` or a `UI.components.link` of the page, or one of its locators. What a page only
  shows, such as a price left out for a role, is not a refusal: check it with `Then.Fact(…).not.shown(element)`.
- A scenario without `Then.UI.AccessDenied` plays as before: a gesture that cannot act fails the When.

### A use case refused on business grounds: `Then.UI.BusinessRefusal`

An API may answer no to a use case the actor is allowed to play. An order already shipped, for example,
cannot be cancelled. The front plays the use case to its end, then tells the refusal. The scenario declares it:

```ts
Then.UI.BusinessRefusal('the cancellation is refused').notifiedBy(Layout.toasts);
```

```gherkin
When the customer cancels the order "o-1001"
Then the cancellation is refused
And an error toast reads "This order can no longer be cancelled"
```

- `.notifiedBy(page)` checks the route reached, `.notifiedBy(element)` checks that the element shows
  something, within five seconds by default. A second argument gives another budget.
- The When is never stopped. Every gesture plays, and a gesture that fails fails the When.
- The step checks that the element shows something, not what it says. A toaster passes with any toast
  on screen, so read the message with a `Then.Fact` on the next line.
- The report lists the scenario under the case **business refusal** of its use case, as a case observed.
  No use case owes one. Without this step, a scenario whose API answers a `4xx` counts as a nominal
  play, because a play that succeeds may receive such an answer too.
- The step only takes a scenario out of the nominal case. A scenario that also expects a refusal of
  access, or that puts an API down, keeps that case.

---

## 9. Mock and observe the API the front calls

The API your page calls is an ordinary `Systems.ExternalAPI`, declared exactly as for a back end.
Only the driver changes: browser interception or a real WireMock, chosen by `.withApi`.

A front often calls its APIs through its own address, each under a path that its development server routes, such as
`/api/catalog/…` for `catalog`. That path stands for the domain name the API has in production: it tells apart two
APIs that have a route of the same name. Given once in `semantic-cucumber.json`, it lets the routes be declared as
the API exposes them. The library places the mocks under the path and reads only the calls that arrive there, the
path removed. `semantic-cucumber init` asks for it after its grid, one line per external API, Enter for none, and
`semantic-cucumber generate system <name> --mount-path <path>` writes it for an API declared later. The
[reference](reference.md#mount-points) describes the file.

```ts
// semantics/systems/orders.ts
import { Operation, Systems } from '@semantic-cucumber/system';

export const orders = Systems.ExternalAPI.create({
  name: 'orders',
  operations: {
    myOrders: Operation.query({ description: 'List my orders', match: { method: 'GET', path: '/api/orders/orders' } }),
    placeOrder: Operation.command({ description: 'Place an order', match: { method: 'POST', path: '/api/orders/orders' } }),
  },
});
```

```ts
// steps/orders.steps.ts
import { Given, Then, within } from '@semantic-cucumber/cucumber';
import { orders } from '../semantics/systems/orders';

Given.Fact('orders fails to list the orders').applyIn(orders.myOrders, (myOrders) => myOrders.failsWith(500));

Then.Fact('orders received an order for {quantity:int} {sku:string}').requested(orders.placeOrder, within('5s'), (calls, { quantity, sku }) =>
  calls.should.contain({ body: { quantity, sku } }));
```

With `.withApi('interception')`, only `fetch` and XHR requests are intercepted: the document,
scripts and styles go to the real server. Matching covers the method, the path (with `:param`
segments), bound query parameters and the body, as WireMock does. Mocks are reset before each
scenario. A callback of `.requested` receives the calls, `{ path, query, body, request }`, each `body`
already decoded by its `Content-Type` as with WireMock. Declaring operations, mocking (`succeeds`, `failsWith`) and observing
(`.requested`) are described in the [reference](reference.md).

---

## 10. Push real-time events to the page

An event pushed to the page is an input like any other, played with `When.EventReceived` (see the
[reference](reference.md)). The transport comes from the infrastructure:

```ts
// semantics/browser.ts
export const infra = front({ baseUrl })
  .withApi('interception')
  .withPush('websocket', { url: '**/live', messageFactories: { relay: (eventName, payload) => ({ type: eventName, ...(payload as object) }) } });
```

```ts
// semantics/events/notifications.ts — what notifications pushes to the page
import { Events } from '@semantic-cucumber/cucumber';

export const orderShipped = Events.message<{ orderId: string; trackingNumber: string }>({ topic: 'live', event: 'orderShipped' });
```

```ts
// steps/orders.steps.ts
import { Then, When, within } from '@semantic-cucumber/cucumber';
import { orderShipped } from '../semantics/events/notifications';
import { OrderPage } from '../semantics/pages/order.page';

When.EventReceived('the parcel of {orderId:string} ships with tracking {tracking:string}',
  (incoming, { orderId, tracking }) => incoming.deliver(orderShipped, { orderId, trackingNumber: tracking }));

Then.Fact('the delivery shows {status:string} with tracking {tracking:string}').appears(OrderPage.delivery, within('5s'),
  (rows, { status, tracking }) => rows.should.contain({ status, tracking }));
```

With `.withPush('websocket', { url: urlGlob, messageFactories: { relay: (eventName, payload) => ({ type: eventName, ...payload }) } })`:

- the app opens a **real** WebSocket, and the browser intercepts it, so no server runs behind it.
  Each message is sent as a JSON frame and arrives through the app's own `onmessage`;
- a push sent before the app has opened its socket waits for it (up to 5 seconds, then fails with
  "WebSocket … never opened by the app");
- after a reload, pushes go to the new socket.

When the app's socket cannot be intercepted at the network edge, give your client a `pushEvent`
method instead and declare `.withPush('client', { messageFactories })` (see [§2](#using-your-own-client-class)).

### What the page sends on its socket

What the page sends on the intercepted socket is an output, proved as a back proves what its service pushes: a
`Systems.PushChannel` view declares the messages by their subject, and `sent` / `notSent` read them.

```ts
// semantics/systems/notifications.ts
export const live = Systems.PushChannel.create({ name: 'live', messages: { mute: message<{ readonly orderId: string }>('mute') } });

// steps/orders.steps.ts
Then.Fact('the page asks notifications to stop telling about {orderId:string}').sent(live.messages.mute, within('5s'),
  (frames, { orderId }) => frames.should.contain({ orderId }));
Then.Fact('the page asks notifications to stop telling about no order').not.sent(live.messages.mute, throughout('1s'));
```

- the subject is the frame's `type` field, the rest of the frame its body; give `.withPush('websocket', { …,
  subjectField })` or a `codec` for another convention, as on the back;
- one interception serves both ways: the suite pushes to the page and hears it on the same socket, across reloads;
- a message of a declared subject that no effect phrase checks is an effect nobody checked; a frame of a subject no view
  declares is ignored;
- a client that pushes itself (`.withPush('client')`) is the one to see what the page sends, the socket not being
  intercepted: it hands it as `pageSends`, a `PushClient` whose `open` receives each message the page sends; without
  it, nothing the page sends is observed.

**Across services**, name the event after what the page listens to on the wire: `event` is the name of
the pushed message, not a logical event name upstream. That name is what joins the front to the service
that pushes it.

---

## 11. Sign actors in and out

The session lives in the browser and carries over from one gesture to the next. **The library sets
it, not your steps.** Before each gesture it:

1. signs the acting actor in, if that hasn't happened yet in this scenario (lazily, once all the
   `Given` steps have run);
2. if a different actor acted before, removes **that** actor's session: only the keys it knows
   belong to that session, so a preference stays;
3. applies the acting actor's session. There is none for `Actors.Anonymous`, for an actor without
   credentials, or after the actor has been signed out. When an actor acts again later, the library
   applies the session again without replaying the login.

### Declare how an actor signs in

Either declare credentials. Cookies (and `localStorage` entries) are set in the browser, with no
gesture:

```ts
// semantics/actors/customer.actor.ts
import { Actors, type Credentials } from '@semantic-cucumber/cucumber';
import { tokenFor } from '../tokens';

export class Customer extends Actors.Human {
  override credentials(): Credentials {
    return { cookies: { session: tokenFor(this.name, this.roles.includes('merchandiser') ? 'merchandiser' : 'customer') } };
  }
}
```

`Credentials` is `{ headers?, query?, cookies?, storage?, sessionStorage? }`. A browser uses
`cookies`, `storage` (`localStorage`) and `sessionStorage`. A cookie given as a value is set on the
application's address; given whole, `{ value, domain, path, httpOnly, secure, sameSite, expires }`,
it keeps where it goes.
An HTTP request uses `headers` and `query`.

Or sign in through the application, with `authenticate()`:

```ts
import { Actors } from '@semantic-cucumber/cucumber';
import { LoginPage } from '../pages/login.page';

export class Customer extends Actors.Human {
  override async authenticate(): Promise<void> {
    await this.navigate('/login');
    await this.fill(LoginPage.email, `${this.name.toLowerCase()}@shop.test`);
    await this.fill(LoginPage.password, 'demo');
    await this.click(LoginPage.signIn);
  }
}
```

The library reads the browser's cookies (`httpOnly` included, with their domain, path and
attributes), `localStorage` and `sessionStorage` before and after `authenticate()`. What changed is
the actor's session: a login that keeps its token in `sessionStorage`, as MSAL and oidc-client-ts
do, switches from one actor to another like any other. A session kept in IndexedDB, as Firebase
does, is not put back once another actor has acted: one such actor per scenario. `authenticate()` may also return
`Credentials`, which are added to the ones it captured.

- `actor.signOut()` stops presenting the actor's credentials. The library provides it, and
  declaring an actor class that overrides it throws.
- `Actors.Anonymous` is a signed-out user by construction. Declare it under your own name
  (`{ visitor: Actors.Anonymous }`). It cannot be extended.

### The three sign-in state steps

```ts
// steps/access.steps.ts
import { Given } from '@semantic-cucumber/cucumber';

Given.ActorSignedIn('the {actor} is signed in');
Given.ActorSignedOut('the {actor} is signed out');
Given.ActorHasInvalidCredentials("the {customer}'s session has expired", 'expired session',
  ({ customer }) => customer.expireSession());
```

| Step | Callback | Effect |
|---|---|---|
| `Given.ActorSignedIn(pattern)` | none | states it. The actor is signed in on its first gesture anyway. Throws if the actor presents no credentials, or is anonymous |
| `Given.ActorSignedOut(pattern)` | none | the library calls `signOut()` |
| `Given.ActorHasInvalidCredentials(pattern, reason, callback)` | required | your callback damages what the actor presents. The `reason` label names the case in the report |

```gherkin
Background:
  Given the customer is signed in

Scenario: a visitor is sent to the sign-in page
  When a visitor asks for "/orders"
  Then the visitor must sign in first
```

When the visitor acts, the customer's session is removed: the `Background` holds for the customer, and
the visitor still arrives signed out.

### Rules

- **Don't seed a session cookie in a step.** That amounts to building a request's `Authorization`
  header by hand. `seedCookie` is for a cookie that isn't a session; a cart or a preference is a declared browser
  storage (§8).
- **To test the sign-in form itself**, play it as an anonymous actor and observe the cookie the
  app sets with `Browser.cookies`. That cookie is an output, not an actor's session.
- **Limits.** A session the library neither set nor saw being set is not undone. An app that reads
  its session only at load time sees a change of actor at the next `navigate`. The before/after
  difference around `authenticate()` also picks up a non-session cookie set during it.
- Every gesture records whether the actor was authenticated. That is where the report's access
  rights table gets its **Anonymous** column.

---

## 12. Several ways to do the same step

A step can often be done in several ways: type the address, or click the tab. Name the default way
as the second argument of `When.ActorPerforms`, and declare each alternative with `.via`:

```ts
// steps/through-tabs.ts
import type { Customer } from '../semantics/actors/customer.actor';
import { Layout } from '../semantics/pages/layout.page';

export const throughTab = (tab: string) => async ({ customer }: { customer: Customer }): Promise<void> => {
  await customer.navigate('/');
  await customer.choose(Layout.tabs, tab);
};
```

```ts
When.ActorPerforms('the {customer} opens their cart', 'by address', ({ customer }) => customer.navigate('/cart'))
  .via('through the Cart tab', throughTab('Cart'));
```

- `.via` throws if the default way is not named.
- Each way receives exactly what the default way receives: the same object.
- A way provides its own precondition: to click a tab, it first lands on the app.
- Ways must be interchangeable wherever the step is used. A scenario where the tab doesn't exist
  (signed out, missing role) needs a different sentence, because it is a different action.
- `actor.choose(tabs, name)` reads the bar before clicking. A missing tab fails fast and names the
  tabs that are there: `choose "Admin": no tab of that name in the tab bar — it shows "Catalog", "Cart".`

The alternatives are only played by `semantic-cucumber run`. With the default plan, `coverage`, each
other way is replayed once more, in the first scenario that uses the step. The `exhaustive` plan
(`"ways": "exhaustive"` in `semantic-cucumber.json`) replays them in every scenario that uses it.
In the report, the **Ways of doing** panel lists each way with its scenarios and failures, and a
scenario is green only if every way it played is green. Details are in the [reference](reference.md).

---

## 13. Replay a scenario in the report

### Turn it on

Replay is opt-in, because it takes a DOM snapshot at every gesture:

```ts
export const infra = front({ baseUrl, replay: true }).withApi('interception');
```

A common setup reads it from the environment (`replay: process.env['REPLAY'] === 'true'`) and sets
`"REPLAY": "true"` in the `env.vars` of `semantic-cucumber.json`, so that `semantic-cucumber run`
records while a plain local run stays fast. Replay comes with the reference Playwright client:
there is nothing else to install.

### What is recorded

- an image of the page (its real DOM, not a screenshot) **before each gesture**: `navigate`,
  `click`, `fill`, `select`, `check`, `uncheck`, `hover`, `focus`, `clear`, `press`, `dragTo`, together
  with the element the gesture targets;
- an image **before each pushed event**;
- an image **after each `Then`**, with the elements the assertion read highlighted, and the rows it
  retained marked as checked;
- an image of the screen for **every failing step**, even a `When` whose gesture never happened;
- the page the browser opened on, used as the first image of a scenario that starts with a
  navigation;
- the stylesheets, fonts and images the pages use, collected during the run so the report replays
  offline, after the app has stopped. A resource that could not be collected is listed, never
  hidden. Scripts are never collected, because the replay doesn't run them.

### Where to read it

Open the report (`semantic-cucumber run` writes and serves it, `semantic-cucumber report` serves the
last run, see the [reference](reference.md)):

- **Journey**, in the scenario view: the scenario replayed screen by screen. Gestures are animated
  (pointer, typing, drag and drop). The page and the elements a `Then` checked are real; the pointer
  and its movement are illustrative, rebuilt from the action. The gesture's target is named the way
  the test designated it, for example 'button "Check out"'. Use space to play or pause, ← and → to
  step through. The journey skips the sign-in of an actor through `authenticate()`, whose gestures are not counted
  among those of the `When`, and an actor who signs in after another one acted is shown signing in.
- **Ways**, on a scenario played several ways: one journey per way.
- **Pages**: each declared page with its scenarios, a real capture of the page, and its elements
  (used by which scenarios, or ignored by the tests).
- **Pages to strengthen**: each image records the actions the user could take at that instant
  (buttons, links, fields, tabs). The report lists, page by page, the actions no test gesture
  touched. A scenario without a journey isn't measured.

Without replay, the report still shows your pages, effects and access rights, but no journey, no
page capture and no action coverage.

---

## 14. Plug in another browser tool

The library never talks to Playwright directly. It talks to a **port**, `BrowserClient`, which the
reference client implements. To drive the browser with another tool, implement the port yourself.
The types come from `@semantic-cucumber/system`.

```ts
interface BrowserClient {
  open(journals: readonly DomProjection[], onApparition: (apparition: DomApparition) => void): Promise<void>;
  navigate(url: string): Promise<void>;
  currentUrl(): Promise<string>;
  snapshot(projection: DomProjection): Promise<DomApparition>;
  isVisible(projection: DomProjection): Promise<boolean>;
  countVisible?(locator: SerializedLocator): Promise<number>;    // how many elements a locator finds on screen, hidden copies left out
  click(locator: SerializedLocator): Promise<void>;
  fill(locator: SerializedLocator, value: string): Promise<void>;
  select(locator: SerializedLocator, option: string): Promise<void>;
  close(): Promise<void>;

  // Optional facets: implement the ones your steps use, otherwise the library throws a clear error.
  press?(key: string): Promise<void>;
  check?(locator: SerializedLocator): Promise<void>;
  uncheck?(locator: SerializedLocator): Promise<void>;
  hover?(locator: SerializedLocator): Promise<void>;
  focus?(locator: SerializedLocator): Promise<void>;            // throws when the element cannot receive focus
  waitFor?(locator: SerializedLocator): Promise<void>;          // actor.waitFor: shown, nothing done to it
  clear?(locator: SerializedLocator): Promise<void>;
  dragTo?(source: SerializedLocator, destination: SerializedLocator): Promise<void>;
  settled?(): Promise<void>;                          // once the page opened has no call under way, bounded
  readStorage?(): Promise<Record<string, string>>;   // Browser.storage, a Systems.BrowserStorage key
  seedStorage?(entries: Record<string, string>): Promise<void>; // writes a Systems.BrowserStorage key
  readSessionStorage?(): Promise<Record<string, string>>;      // area: 'session'
  seedSessionStorage?(entries: Record<string, string>): Promise<void>;
  seedCookie?(name: string, value: string): Promise<void>;     // area: 'cookies'
  readIndexedDb?(database: string, store: string): Promise<readonly unknown[]>;               // Systems.BrowserDatabase
  seedIndexedDb?(database: IndexedDbShape, store: string, records: readonly unknown[]): Promise<void>;
  applyConditions?(conditions: BrowserConditions): Promise<void>; // Given.BrowserIs; reset() gives them back
  readCookies?(): Promise<Record<string, string>>;   // Browser.cookies
  readSession?(): Promise<SessionState>;             // actor sessions (whole cookies, localStorage, sessionStorage)
  applySession?(session: SessionState): Promise<void>;
  removeSession?(session: SessionState): Promise<void>; // remove only these keys
  reset?(): Promise<void>;                           // called before each scenario
  readonly replay?: ReplayCapture;                   // replay capture
  readonly gestureTimeout?: number;                  // how long a gesture waits: a When acting in the browser may go that long, plus a margin, without a gesture
}
```

What each part has to do:

- **`open`** launches the browser, opens the app, and installs an observer for each **journal**
  projection (the toasters). Each new matching element is projected and passed to `onApparition`.
  If you take a screenshot (`capture`), take it here and pass it as a data URI.
- **`navigate`** must keep the journal observers alive. Reinstall them if the document reloads.
- **`snapshot`** reads a projection now, and gives only the elements shown. They are the ones you see displayed, or,
  when the projection carries `shownWhen`, the ones this serialized `(element) => boolean` keeps once run in the page.
  **`isVisible`** tells whether one element at least of the scope is displayed, whichever comes first in the page.
  The library asks it for a projection that reads `items`, whose scope is on screen before it has any.
- **A gesture acts on one element.** When the locator of `click`, `fill`, `select`, `check`, `hover`, `focus`,
  `waitFor`, `clear` or `dragTo` finds several elements on screen, the gesture fails and acts on none of them, by
  itself or because you implement **`countVisible`**. Never take the first: the test would depend on the order the page
  shows its elements in. `countVisible` counts what a locator finds on screen, one the browser does not display left
  out (`display: none`, `visibility: hidden`, an empty box). The library reads it before each gesture, reads again for
  2 seconds while several are shown, then fails the step saying how many it found. Without it, your gesture is the
  only guard.
- **`SerializedLocator`** is what `UI.by.` produces: `{ kind: 'role', role, name?, exact? }`,
  `{ kind: 'label' | 'text' | 'testId' | 'css', value }` (a label also takes `exact?`, a part of it by default), plus an
  optional `within` (look inside that other element: a dialog's button, a bar's tab). A role's name
  is exact unless `exact: false`.
- **`DomProjection`** is a declared element in serialized form: `subject`, a scope (`select` with
  `selectKind` `'css' | 'locator'`, and `locator` for the last), optional `items` (CSS of the
  rows read inside the scope: a table's rows, a bar's tabs), `data` (the reading function's
  source, to run in the page on each element), `mode` (`'journal' | 'state'`), `capture` and
  `description`.
- **`DomApparition`** is `{ subject, items, capture?, description? }`. `items` are the projected
  plain objects.

To mock the page's API by interception and to push WebSocket frames, also implement
`BrowserNetwork`:

```ts
interface BrowserNetwork {
  route(handle: (request: InterceptedRequest) => InterceptedResponse | null): Promise<void>; // null: let it through
  routeWebSocket(urlGlob: string): WebSocketRouteHandle;                                    // { send(message), onMessage(listener) }
}
```

`InterceptedRequest` is `{ method, url, headers, body }` and `InterceptedResponse` is
`{ status, body, contentType }`.

Then wire it. `front({ client })` accepts any `BrowserClient & BrowserNetwork`. If you don't want
the Playwright package installed, build the infrastructure yourself. It is an object with an
`activate()` method, plus an optional `publishEvent`:

```ts
// semantics/browser.ts
import type { Infra } from '@semantic-cucumber/cucumber';
import { Drivers, useDrivers } from '@semantic-cucumber/system';
import { MyBrowserClient } from './my-browser-client';

const client = new MyBrowserClient();

export const infra: Infra = {
  activate: () => useDrivers({ browser: Drivers.browser(client), http: Drivers.browserApi(client) }),
};
```

The replay capture engine ships inside the reference Playwright client. A custom client that leaves
`replay` undefined runs normally, without journeys in the report.

---

## 15. Pitfalls and error messages

| Symptom | Cause and fix |
|---|---|
| `The page "…" is not listed in initSemantics({ pages })` | a toaster on an unlisted page would see nothing happen. Add the page to `pages` |
| `UI.components.toaster read as a journal requires UI.by.css(…) or UI.by.testId(…)` | the journal observer runs in the page and only understands CSS or a test id |
| `UI.components.disclosure: its content is designated by UI.by.css(…)` | same reason: the content's state is read in the page |
| `choose expects an element declared on a page (e.g. CatalogPage.category), not a locator.` (also `confirm`, `expand`…) | element gestures need the page element, which carries its declaration |
| `This dialog does not declare its confirm action` | add `{ confirm: '…' }` (or `dismiss`) to `UI.components.dialog` |
| `expand: the state of this element cannot be read — its trigger has no aria-expanded.` | add `content: UI.by.css('…')` to `UI.components.disclosure` |
| `choose "…": no tab of that name in the tab bar — it shows …` | the tab doesn't exist on this screen: check the name, or the scenario's context |
| `UI.components.element takes a UI.by locator: "…" names nothing without a role.` | give `UI.components.element` a `UI.by` locator, or use `UI.components.section('…')` for a region of that name |
| `"…" is said to be signed in, but presents no credentials` | give the actor's class a `credentials()` or an `authenticate()` |
| `Actor "…" overrides signOut()` | remove the override. To test the app's sign-out, write its gestures in a `When` |
| a state assertion fails on a slow render | add `within('…')` so the reading is retried |
| `UI.by.role('option')` matches too much | implicit roles: native `<option>`s count too. Scope it with `UI.by.css` |
| a dialog's `heading` isn't its `aria-label` | the default reading takes the visible title first |
| `cucumber-js` never exits after the run | the browser keeps handles open. Pass `--exit` when you run cucumber-js directly |
