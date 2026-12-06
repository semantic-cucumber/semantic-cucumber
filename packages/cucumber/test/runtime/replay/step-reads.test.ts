import { describe, expect, it } from 'vitest';
import { StepReads, outcomePlan } from '../../../src/runtime/replay/step-reads';

const projection = { subject: '/tasks::taskList', select: '.task', selectKind: 'css' as const, data: '(e) => ({})', mode: 'state' as const, capture: false };
const taskList = { name: 'dom:/tasks::taskList', screen: { projection } };
const route = { name: 'dom:route', screen: {} };
const taskApi = { name: 'taskApi:createTask' };

describe('StepReads', () => {
  it('keeps only the last read of a system, the one a within succeeded on', () => {
    const reads = new StepReads();
    reads.record(taskList, ['avant']);
    reads.record(taskList, ['après']);
    expect(reads.take()).toEqual([{ system: taskList, result: ['après'] }]);
  });

  it('starts empty again at each step, and after being taken', () => {
    const reads = new StepReads();
    reads.record(taskList, []);
    reads.begin();
    expect(reads.take()).toEqual([]);
    reads.record(taskList, []);
    reads.take();
    expect(reads.take()).toEqual([]);
  });
});

describe('outcomePlan', () => {
  const none = () => undefined;

  it('asks for no image for a Then that read only off-screen systems', () => {
    expect(outcomePlan([{ system: taskApi, result: [] }], none)).toEqual({ onScreen: false, highlights: [] });
  });

  it('asks for an image without highlight for the route, which nothing shows as an element', () => {
    expect(outcomePlan([{ system: route, result: [] }], none)).toEqual({ onScreen: true, highlights: [] });
  });

  it('highlights only the rows the assertion kept', () => {
    const rows = [{ title: 'Préparer' }, { title: 'Write tests' }];
    const plan = outcomePlan([{ system: taskList, result: rows }], (observed) => (observed === rows ? [rows[1]] : undefined));
    expect(plan.highlights).toEqual([{ projection, items: [{ title: 'Write tests' }] }]);
  });

  it('highlights the whole area read when the assertion pointed at nothing', () => {
    expect(outcomePlan([{ system: taskList, result: [] }], none).highlights).toEqual([{ projection }]);
  });

  it('highlights the area of a Then.State, which reads without a delta', () => {
    expect(outcomePlan([{ system: taskList }], none)).toEqual({ onScreen: true, highlights: [{ projection }] });
  });
});
