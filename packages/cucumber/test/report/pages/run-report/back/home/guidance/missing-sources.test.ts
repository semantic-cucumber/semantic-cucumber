import { describe, expect, it } from 'vitest';
import { reportModelOf } from '../../../../../../../src/model/facts/run/frozen-model';
import type { ReportModel } from '../../../../../../../src/model/judgements/project/model';
import { missingSources, type SourcesReading } from '../../../../../../../src/report/pages/run-report/back/home/guidance/missing-sources';
import { frozenFactsNamed } from '../../../../../invariants/bench-models';

const complete: SourcesReading = {
  actions: [{ constant: 'readOrder' }],
  http: {},
  domainCoverage: { perDomain: [{ domain: 'order' }], unclaimedTags: [] },
  execution: {},
  actorKinds: { customer: 'human', visitor: 'anonymous' },
  featureDomains: { flat: false },
  systems: [{ name: 'bus:orders' }],
  stateSystems: [{ name: 'db:shop' }],
  apis: [{ name: 'customers' }],
};

describe('the sources a report lacks', () => {
  it('reads a model frozen before the unclaimed tags were kept, telling no tag missing it cannot know of', () => {
    const before = { ...complete, domainCoverage: { perDomain: [] } } as unknown as SourcesReading;

    expect(missingSources(before)).toEqual([]);
  });

  it('lacks nothing when every source is there', () => {
    expect(missingSources(complete)).toEqual([]);
  });

  it('orders what a project just hooked up lacks, the part of the report each hides first', () => {
    const hookedUp: SourcesReading = { ...complete, http: null, domainCoverage: null, actorKinds: {}, systems: [], stateSystems: [] };

    expect(missingSources(hookedUp)).toEqual(['routeInventory', 'actors', 'systems']);
  });

  it('does not ask a front for the inventory of the HTTP routes it serves none of, though it declares no page yet', () => {
    const startedFront: SourcesReading = { ...complete, http: null, domainCoverage: null, routesUnsought: true };

    expect(missingSources(startedFront)).not.toContain('routeInventory');
  });

  it('tells a use case, a run and folders of features/ missing in their rank', () => {
    const bare: SourcesReading = { ...complete, actions: [{ constant: null }], execution: null, featureDomains: { flat: true } };

    expect(missingSources(bare)).toEqual(['useCases', 'run', 'featureFolders']);
  });

  it('tells the tags missing only when there is an inventory to carry them', () => {
    const untagged: SourcesReading = { ...complete, domainCoverage: { perDomain: [], unclaimedTags: [] } };

    expect(missingSources(untagged)).toEqual(['apiTags']);
    expect(missingSources({ ...untagged, http: null, domainCoverage: null })).toEqual(['routeInventory']);
  });

  it('tells the anonymous actor missing only beside declared actors', () => {
    expect(missingSources({ ...complete, actorKinds: { customer: 'human' } })).toEqual(['anonymousActor']);
    expect(missingSources({ ...complete, actorKinds: {} })).toEqual(['actors']);
  });

  it('never tells git missing: a frozen model does not carry it, whatever the project', () => {
    expect(missingSources({ ...complete, git: null } as SourcesReading)).toEqual([]);
  });

  it('tells the external APIs missing when none is declared', () => {
    expect(missingSources({ ...complete, apis: [] })).toEqual(['externalApis']);
  });

  it('lacks no system when the project keeps a state in a database and writes to no outbound system', () => {
    expect(missingSources({ ...complete, systems: [] })).toEqual([]);
  });

  it('lacks no system on a project whose database and APIs the Systems view shows, though no scenario checks a write', () => {
    const facts = frozenFactsNamed('demo-shop-get-started.model.json');
    const withoutWrites = { ...facts, analysis: { ...facts.analysis, models: facts.analysis.models.map((model) => ({ ...model, writes: [] })) } };

    expect(missingSources(reportModelOf(withoutWrites) as ReportModel)).not.toContain('systems');
  });
});
