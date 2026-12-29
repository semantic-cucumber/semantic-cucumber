import type { JsonSchema, ValueOf } from '../../../support/json-schema/json-schema';

const NAMES = { type: 'array', items: { type: 'string' } } as const;
const STACKS_PLAYED_TOGETHER = { type: ['string', 'array'], items: { type: 'string' } } as const;

/** What `semantic-cucumber.json` may hold. The types the library reads it with derive from it, and so does the schema it publishes. */
export const RUN_CONFIG_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    $schema: { type: 'string', description: 'The address of this schema, for the editor.' },
    project: {
      type: 'object',
      description: 'The identity of the project in the results.',
      required: ['id'],
      additionalProperties: false,
      properties: {
        id: { type: 'string', description: 'What its history, its shared results and its address are kept under. init draws it, and it never changes.' },
        name: { type: 'string', description: 'The name shown in the reports. It can change at any time.' },
      },
    },
    root: { type: 'string', description: 'The folder of the integration tests.' },
    reports: { type: 'string', description: 'The folder the reports are written in.' },
    env: {
      type: 'object',
      description: 'How the environment of the tests starts and stops.',
      additionalProperties: false,
      properties: {
        up: { type: 'string', description: 'The command that starts the environment and returns.' },
        start: { type: 'string', description: 'A command that keeps running for the whole run, such as a dev server. It is stopped at the end with what it started.' },
        down: { type: 'string', description: 'The command that stops the environment.' },
        health: { type: 'string', description: 'The address that answers once the application is ready.' },
        healthTimeoutSeconds: { type: 'number', description: 'How long the health address is awaited.' },
        vars: { type: 'object', description: 'The environment variables given to the commands and to the suite.', additionalProperties: { type: 'string' } },
      },
    },
    mocks: {
      type: 'object',
      description: 'The mock servers, as the application reaches them.',
      additionalProperties: false,
      properties: {
        seenByApp: { type: 'string', description: 'The address of the mock server as the application reaches it, when it differs from the one the tests use.' },
        mountPoints: {
          type: 'object',
          description: 'The address of each backend mocked apart, by the name of the backend.',
          additionalProperties: {
            type: 'object',
            required: ['at'],
            additionalProperties: false,
            properties: {
              at: { type: 'string', description: 'A path under the mock server (/catalog), or the address of another mock server.' },
              seenByApp: { type: 'string', description: 'The address of that mock server as the application reaches it.' },
              overrides: { type: 'string', description: 'The variable of the application set to this address for env.up and env.start.' },
            },
          },
        },
      },
    },
    sequenceTrace: { type: 'string', description: 'The file the instrumented application writes its calls in. It is emptied before each run.' },
    ways: { type: 'string', enum: ['coverage', 'exhaustive'], description: 'coverage plays every other way of doing once, exhaustive plays it in each scenario that uses it.' },
    locale: { type: 'string', description: 'The language of the console and of the report, en or fr.' },
    application: { type: 'string', description: 'The name of the application the project belongs to.' },
    hub: { type: 'string', description: 'The address of the repository the results are shared in.' },
    httpRoutes: { type: 'string', description: 'The routes of the service: a tsoa routes.ts, an OpenAPI document, or the address that serves it.' },
    watchUndeclared: {
      type: 'object',
      description: 'What is watched though no view declares it.',
      additionalProperties: false,
      properties: {
        ignore: { ...NAMES, description: 'The tables left out, * matching any characters.' },
        tables: { type: 'boolean', description: 'false stops watching the undeclared tables.' },
      },
    },
    secrets: {
      type: 'object',
      description: 'The names whose value is masked in the results.',
      additionalProperties: false,
      properties: {
        mask: { ...NAMES, description: 'Names masked besides those the library masks.' },
        show: { ...NAMES, description: 'Names shown though the library would mask them.' },
      },
    },
    domainTags: { type: 'object', description: 'The API tags of each domain of features/ whose name differs.', additionalProperties: NAMES },
    stacks: {
      type: 'object',
      description: 'The engines the suite can run on, by name.',
      additionalProperties: {
        type: 'object',
        additionalProperties: false,
        properties: {
          vars: {
            type: 'object',
            description: 'The variables of the stack. A list adds up when stacks are combined.',
            additionalProperties: { type: ['string', 'array'], items: { type: 'string' } },
          },
          tags: { type: 'string', description: 'The scenarios the stack plays, as a Cucumber tag expression.' },
        },
      },
    },
    defaultStack: { ...STACKS_PLAYED_TOGETHER, description: 'The stacks played when --stack is not given.' },
    matrix: { type: 'array', description: 'What --stack all plays, one run for each entry.', items: STACKS_PLAYED_TOGETHER },
  },
} as const satisfies JsonSchema;

export type RunFileConfig = ValueOf<typeof RUN_CONFIG_SCHEMA>;
