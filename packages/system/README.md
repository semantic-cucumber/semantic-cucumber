# @semantic-cucumber/system

The systems side of [semantic-cucumber](https://www.npmjs.com/package/@semantic-cucumber/cucumber): what an
act leaves behind, measured.

This package describes the infrastructure a suite tests against (`back()`, its databases, message buses,
caches and external APIs) and the **views** a suite declares on it — a table of orders, a topic of events,
an external API's endpoint — each measured before and after every act.

It is imported only by the declarations of a suite (`semantics/`, `init.ts`), never by a step file: step
files import `@semantic-cucumber/cucumber`, which re-exports what they need.

Database and bus clients are optional peer dependencies, installed by the suite according to the URL it
uses: `mysql2`, `pg`, `mongodb`, `redis`, `@confluentinc/kafka-javascript`, `amqplib`.

Documentation:
[get started](https://www.npmjs.com/package/@semantic-cucumber/cucumber) ·
[systems and views](https://semantic-cucumber.dev/docs/concepts/systems-and-views) ·
[writing your own engine](https://semantic-cucumber.dev/docs/extend/writing-an-engine).
