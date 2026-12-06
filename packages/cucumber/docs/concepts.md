# Concepts

Cucumber understands `phrase → expression → callback`. Everything else in a scenario stays a
string. semantic-cucumber gives those strings a meaning the tooling can use: who acts, what they do,
what comes in from outside, which systems are touched, and what the scenario actually checks.

The aim is a **truthful report** of what each test means. The library never guesses, never hides a
failure, and never turns green a test that proves something other than what it says. An assertion
helper that makes a check shorter but less true is not one the library offers.

- To install and run a first suite, see [Get started](../README.md).
- For the API (signatures, options, CLI), see [Reference](reference.md).
- For browser suites (pages, DOM, UI gestures), see [Front](front.md).

## From strings to objects

```gherkin
Feature: Sign in

  Background:
    Given Alice is a customer

  Scenario: A locked account refuses even the right password
    Given Alice failed to sign in five times in a row
    When Alice signs in with the password "correct horse"
    Then Alice receives 429
    And no account is changed
```

To a human reader, this is dense: `Alice` is an actor of type `customer`, signing in is a use case of
the application, `Alice failed to sign in five times in a row` is a state set up in a database, `429` is
the use case's result, and `no account is changed` is a claim about what did *not* change in that database.

With semantic-cucumber, each step definition says which of those it is:

```ts
import { Given, immediately, Then, When } from '@semantic-cucumber/cucumber';

import { signIn } from '../semantics/domains/accounts/use-cases';
import { customersDb } from '../semantics/domains/accounts/views/customers.db';

Given.Fact('{customer} failed to sign in five times in a row').applyIn(customersDb, (customersDb, { customer }) =>
  customersDb.lock(customer.customerId),
);

When.ActorPerforms('{customer} signs in with the password {password:string}', ({ customer, password }) =>
  customer.performs(signIn, { email: customer.email, password }),
);

Then.HttpStatus('{customer} receives {status:int}');

Then.Fact('an account is created for {email:string} named {name:string}')
  .createdIn(
    customersDb.tables.customers,
    (created, { email, name }) => created.should.contain({ email, name }),
  );

Then.Fact('no account is changed').not.changedIn(customersDb.tables.customers, immediately());
```

`Given.Fact`, `When.ActorPerforms`, `Then.HttpStatus` and `Then.Fact` register with Cucumber
like `Given`, `When` and `Then` do. They also tell the library, and its static analysis, what
role each step plays. Each placeholder is named, and its type says what it holds: `{password:string}` is a
quoted string, `{customer}` an actor declared as `customer` (here Alice, introduced as one). The callback
receives one object with those names as keys; a `.createdIn` receives what was created first. The plain
`Given` / `When` / `Then` keep working: a suite adopts the semantic forms one step at a time.

## Two models: commands and facts

What starts the application's behaviour comes in two kinds. The **intention** decides which one,
not the transport.

| | Command | Fact |
|---|---|---|
| Who starts it | an **actor**, who means to act on the application | an emitter that expects nothing from it |
| What the test does | it plays the actor | it drops the fact, without playing anyone |
| Declared with | `UseCases.create({ http })` | `Events.message(…)`, named by `UseCases.create({ message })` |
| Triggered by | `When.ActorPerforms` | `When.EventReceived` |
| Answer | a **result**, read by `Then.Result` / `Then.HttpStatus` | none: only **effects** |

The rule of thumb: if a business result is sent back and used, it is a command; if nothing is sent
back, it is a fact. HTTP or a message bus does not decide it: a webhook notification is a fact that
travels over HTTP.

## Vocabulary

**Actor.** Who starts a command, typed by its nature under `Actors.`: `Human`, `Anonymous` (a human
without a session), `Service`, `System`, `Cron`, `Consumer`, `Webhook`. An actor class carries how
the actor authenticates (`credentials()`) and how it comes to be what a scenario says it is — its
roles, its profile at an identity provider, set through the operations of your systems ([reference
§11](reference.md#stub-a-response)) — never business logic nor an assertion. Actors are declared once in
`initSemantics({ actors })`; each one's name becomes a placeholder type (`{customer}`), and `{actor}`
stands for any of them. The actor is always written in the phrase, never implied.

**Role and property.** A role is the actor's authorization context — what decides whether it may act; the
rights matrix shows what each role allows and forbids. A property is a fact about the actor that has nothing
to do with its rights. If a sentence answers "is the actor allowed?", it sets a role.

**Use case.** What the service does, with a business name: `UseCases.create({ description, http, message })`.
A request and a message are two ways to trigger it. Its `http` entry is played by `actor.performs(useCase, { … })`
inside `When.ActorPerforms`, the object holding the values the use case takes. Any actor may play it, since the
application decides who is allowed, and a visitor who tries an authenticated route is how a refusal is tested.
Its `message` entry is played by the event a `When.EventReceived` sends (`incoming.deliver(event,
payload)`), the scenario naming the use case it tests with its `@use-case:<name>` tag.

**Action.** What the actor does: a gesture on a page (`click`, `fill`, `navigate`…) or playing a use case
(`actor.performs(useCase, { … })`).

**Event.** A fact coming in, such as a message published on a bus, declared once by the service that publishes
it: `Events.message({ topic, event, factory, key })`. Its format is its producer's, a factory declared where the
channel is; the infrastructure decides whether it travels on Kafka or RabbitMQ. It is sent from
`When.EventReceived`, whose callback receives the incoming `event`.

**System.** An outside collaborator the application uses or affects without controlling it: a
database, a cache, a message bus, a mailbox, an HTTP API it calls. A system is **passive** (the
library observes it: rows, documents, keys, messages) or **active** (it exposes **operations**, the
outgoing calls the application makes). The kinds of systems live under `Systems.` in
`@semantic-cucumber/system`.

**View.** A system seen from one **domain**: the tables of a database a domain cares about, with
the helpers that set them up. A view decodes and measures; it never holds a scenario's values.

**Operation.** One kind of outgoing call the application makes to an active system, such as
"send an order-confirmed mail". It is the mirror image of a use case: a use case comes in, an
operation goes out.

**Effect.** What a `Then.Fact` checks, one check per system that proves the fact. A check reads as it is
said: its verb follows what you observe.

- **What was stored** — `.createdIn`, `.updatedIn`, `.removedFrom` a table, a collection or a key pattern
  (`.changedIn` for any change of the whole table). The library takes a mark when the `When` starts and
  reads the delta since.
- **A call** an external API received — `.requested`. It is the side effect of an operation.
- **A message** the application sent, a mail, an event on a topic, a push — `.sent`.
- **What the screen shows** — `.appears` and `.disappears` for what changed on it during the `When`, a toast even
  gone since; `.shown` for what it shows at the check.
- **Nothing happened** — `.not` before the verb: `.not.createdIn`, `.not.requested`, `.not.sent`, `.not.appears`…
  It always says when to read: `immediately()` when the effect would already be there, `throughout('3s')`
  when it may come later.
- **What holds now**, whatever the `When` did — `.holdsIn`: a system read by a function you give, or what a page shows.
  `Given.Fact` sets a state up (seed a table, mock an API); `.holdsIn` reads it back.

Each verb refuses a target of another family and names the right one: a mail is not requested, it is sent.

A delay is explicit: `within('15s')` waits until the claim **becomes** true;
`throughout('3s')` requires it to **stay** true (for "no mail is sent").

**Domain.** A business theme. A domain is a **folder**: a use case belongs to a domain because its
file lives in `domains/<domain>/`, never because the code says so. See
[Project structure](project-structure.md).

**Infrastructure.** Where the systems really are: `back(…)` for a service, `front(…)` for a browser
application, extended one family at a time (`.withDatabase`, `.withBus`, `.withApi`, `.withCache`).
A view chooses **what** it reads (rows, documents, keys, messages); the infrastructure chooses the
**engine** through the URL scheme (`mysql://`, `postgres://`, `mongodb://`, `redis://`, `kafka://`,
`amqp://`). A view written against MySQL reads Postgres unchanged, and you can add your own engine:
see [Writing an engine](engines.md).

## Each keyword carries its own operations

A `Given` sets the scene, a `When` makes something happen, a `Then` observes. The library holds
each keyword to that role:

| Keyword | Operations |
|---|---|
| `Given` | `ActorIs`, `ActorHasRoles`, `ActorHasAccessToScope`, `ResourceInScope`, `ActorProperty`, `ActorSignedIn`, `ActorSignedOut`, `ActorHasInvalidCredentials`, `BrowserIs`, `State` |
| `When` | `ActorPerforms`, `EventReceived` |
| `Then` | `Result`, `HttpStatus`, `Fact` |

A scene is an established state, never an action or an event played again: there is no
`Given.ActorPerforms`. Effects caused by a `Given` are not measured; they belong to no act.

The operations take **Cucumber Expressions** with **named placeholders**, never regular expressions:
`an {actor} reserves {quantity:int} {sku:word}` rather than `/^an? (\w+) reserves (\d+) (\S+)$/`. The
name is the key the callback reads, the type what the phrase recognises: `{name}` alone means a type of
that name (`{int}`, `{customer}`), and a type that does not exist is refused before anything plays — the
library never guesses what a placeholder holds. The placeholders belong to the step: the library compiles
each phrase itself and declares no Cucumber parameter type, so nothing a step declares changes what
another captures. Plain `Given`/`When`/`Then` keep accepting everything Cucumber accepts. To move many
regex steps to expressions at once, `semantic-cucumber migrate-expressions` rewrites those an expression
can say. The full grammar is in the [reference](reference.md#placeholders).

A parameter type you declare with `defineParameterType` stays usable in a placeholder (`{account}`, or
`{owner:account}`), but it is **global**, and it reaches regex steps too: Cucumber gives a regex capture
group to the type whose regexp is exactly that group's source. Declare `{account}` with
`/the customer's|another/`, and every regex step that captures `(the customer's|another)` now receives
your transformer's value instead of the text — silently. semantic-cucumber warns about such a group before
the first scenario and in `semantic-cucumber check`. A finite choice needs no type at all:
`{account:(the customer's|another)}` stays local to its step.

Plain Cucumber cannot see a phrase declared with `Given` but used under `Then`: for Cucumber, the
three keywords are aliases. semantic-cucumber reports these **narrative role mismatches**:
statically with `semantic-cucumber check`, and at the end of a run once diagnostics are enabled
(`enableDiagnostics()`, or `initSemantics({ diagnostics: true })`).

## What the library measures

Because the steps say what they are, the library can count what plain Cucumber cannot:

- **Effects nobody checks.** Every state a declared view holds (a table, a collection, a key slice, a key the browser keeps)
  is fingerprinted around each `When`, unless its view says `watchUnassertedWrites: false`. A write that no effect phrase checks shows up as an effect without an assertion, a "hole".
  The library reports what happened and was not checked, not only what was checked and failed.
- **Systems nobody measures.** A system declared but never named by a phrase is listed at the end of
  a run. It may be mere scenery, but it is the only chance to ask the question. An external API mocked
  before the act counts as named, whatever step set the mock — a fact's `establish` included: the act
  depends on it.
- **Expected cases per use case.** For each use case, up to four cases are expected: the nominal case,
  the unauthenticated actor, the unauthorised actor (only on a use case declared `restricted`) and the missing resource. Each one is either covered by
  a scenario or marked *not tested*. *Not tested* only means that no scenario establishes the case. Some
  cases do not apply to every use case: a use case whose routes carry no path parameter, whatever their
  method, has no 404, shown "not applicable" (a 404 it gets still counts), and does not count in the
  coverage score. A 400 says the request was refused, not why: a malformed body, a business rule or an
  external API's answer give the same code. A scenario that checks one shows "request refused (400)", covered,
  outside the checklist and the score, like a 409 or a 422.
- **Failures of dependencies.** For each system a use case depends on, whether a scenario tests the
  use case while that system is unavailable.
- **Rights.** Which actor was allowed (2xx) or refused (401, 403) which use case, and where no scenario
  says anything. "Unknown" never reads as "forbidden". An act that targets a resource is judged against
  the scopes you declare (see the declared scope in the reference), from what the run saw:

  | The act | Its outcome | The report reads |
  |---|---|---|
  | within the actor's scope | 2xx | nominal |
  | within the actor's scope | 403 | refused, the scope ruled out as its cause: the role when the scenario set one, else no cause given |
  | within the actor's scope | 404 | the not-found case, nothing said of the right |
  | beyond the actor's scope | 403, 404 | the forbidden case covered — a 404 counts, the resource being known out of reach |
  | beyond the actor's scope | a write in 2xx that moved something, or a read in 2xx whose response is not empty | a **possible leak**, named at the end of the run and in the report |
  | beyond the actor's scope | a write in 2xx an effect phrase measured unchanged, or a read in 2xx whose response is empty | **neutralised**: an isolation, which covers the forbidden case |
  | beyond the actor's scope | 2xx nothing measured, or a read whose response body was not read | **effect not measured**, no verdict |

  A success on a resource that no `ResourceInScope` places, or by an actor without scope, is named at the end
  of the run as not checked against a scope, never assumed. An act without `{x:resource}`, a list for
  instance, is not judged: its `Then` checks its filtering. Within and beyond the scope are two branches,
  without a phrase written for each. Without a run, nothing is judged.

  The library never asserts a leak, it says a leak is possible: an effect after a write may be legitimate, such as
  an event announcing the refusal, and nothing tells which field of a response carries someone else's data. A
  response is empty when its body is `null` or `""`, bytes of no length, an empty list, an object whose fields are
  all `null`, `undefined` or `""`, or an object whose only field is an empty list. A response without a body is not
  judged: a transport may have dropped a body the service sent, so the read stays an effect not measured. An API whose empty answers are an
  envelope, such as `{ results: [], size: 0 }`, says so with `emptyWhen` on the `http` entry of the use case.

  A possible leak is a use case that succeeds on a resource the actor has no right to. The outcome read is the one the
  scenario's `Then` expects. If the application lets the request through while the scenario expects a 403, the
  scenario fails on its own: the test has already caught it. The possible leak the library names is the one a passing
  test hides: the actor is beyond its scope, the scenario expects a success — written by mistake, or copied from
  what the application answered — and the test is green.
- **Events.** Which declared events are never received, and what reactions each one produces.
- **Breadth.** When the application exposes an OpenAPI description, which routes no use case is
  attached to.

## What the report shows

`semantic-cucumber report` builds the **analysis report** from the sources alone, without running
anything. `semantic-cucumber run` runs the suite, then serves the **execution report**, which adds
what only an execution can see: the deltas, the outgoing calls, the effects nobody checked.
Commands and options are in [Reference](reference.md).

For a back-end suite:

- **Summary**: case coverage, routes covered, the share of the suite written in semantic steps,
  the use cases to cover better per domain, business questions the suite leaves open, and points to
  improve, each with how to fix it.
- **Explorer**: the suite seen by **use cases** (each with its expected cases, rights, side
  effects and the scenarios that establish them), by **scenario**, by **systems** (who writes to
  each one, and whether it is ever observed), by **APIs** (inputs and outputs, mock comparison),
  by **events** (received or never, reactions observed), and the **incomplete** scenarios.
- **Rights**: the actor × use case matrix, by actor or as a table.

For a browser suite, the report shows **Pages**, **Elements** and **Scenarios** instead: the
access rights to each page, the actions visible on screen that no test touched, and the scenarios
whose raw assertions the report cannot read. See [Front](front.md).

A scenario the analysis cannot model (no actor, no named use case) is not hidden. The report counts it
and says what is missing.

## The boundary

All the semantic declarations live in a `semantics/` folder. Technology stays inside the views,
the systems and `init.ts`, which are the only files that import `@semantic-cucumber/system`. A step
definition file imports `@semantic-cucumber/cucumber` and `semantics/`, and nothing that talks to a
system directly. That keeps the scenarios' vocabulary free of drivers, and a `grep` is enough to
check it. The layout is described in [Project structure](project-structure.md).

## What the structure buys you

Migrating a first domain does not make the code shorter: an actor, a few use cases and a view appear
where step definitions used to do everything inline. That is a one-time move, and what it buys lasts:

- **One place per concept.** The customer, the "place an order" use case and the table of orders are
  each declared once. The second domain that uses them adds phrases, not plumbing; a route or a
  column that changes is changed in one file.
- **Steps that read like the scenario.** A step definition says what the phrase means — who acts,
  which use case, which effect — and nothing about how a database or a mock server is reached.
- **A report that follows for free.** The actors, use cases and views the steps name are what the
  report draws, measures and counts. Nothing is declared twice for the report's sake.
- **Checks you cannot forget.** Because a view is declared once and watched around every act, a
  write that no effect phrase checks shows up — in every domain that touches it, not only the one you
  migrated.

Your existing helpers (a database wrapper, a token factory) are not lost: what they compute moves
into the views and actors, and the step files stop calling them directly.
