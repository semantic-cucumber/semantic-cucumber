import { describe, expect, it } from 'vitest';
import { detectTestRoots, suiteRootOfGiven } from '../../../../src/entry-points/cli/generate/test-roots';
import { projectWith } from './fixtures';

describe('finding the suites of a project by their .feature files', () => {
  it('takes the folder above features/ as the suite, counting its files', () => {
    const root = projectWith({
      'test/integration/features/orders.feature': '',
      'test/integration/features/stock/reserve.feature': '',
    });
    expect(detectTestRoots(root)).toEqual([{ dir: 'test/integration', featureFiles: 2 }]);
  });

  it('takes the folder itself when the files are not under features/', () => {
    expect(detectTestRoots(projectWith({ 'e2e/login.feature': '' }))).toEqual([{ dir: 'e2e', featureFiles: 1 }]);
  });

  it('takes the folder of the Cucumber configuration above files not under features/: it says where its scenarios are', () => {
    const root = projectWith({ 'cucumber.mjs': '', 'specs/orders/place.feature': '', 'specs/stock/reserve.feature': '' });
    expect(detectTestRoots(root)).toEqual([{ dir: '.', featureFiles: 2 }]);
  });

  it('lists several suites, the largest first, and ignores node_modules', () => {
    const root = projectWith({
      'a/features/one.feature': '',
      'b/features/one.feature': '',
      'b/features/two.feature': '',
      'node_modules/lib/features/x.feature': '',
    });
    expect(detectTestRoots(root).map((suite) => suite.dir)).toEqual(['b', 'a']);
  });

  it('finds nothing in a project without scenarios', () => {
    expect(detectTestRoots(projectWith({ 'package.json': '{}' }))).toEqual([]);
  });
});

describe('the suite a --tests folder names', () => {
  const project = projectWith({ 'features/cart.feature': '', 'test/integration/features/orders/one.feature': '' });

  it('is the folder above when given the features folder itself, where run looks for features/', () => {
    expect(suiteRootOfGiven(project, 'features')).toBe('.');
    expect(suiteRootOfGiven(project, './features/')).toBe('.');
    expect(suiteRootOfGiven(project, 'test/integration/features')).toBe('test/integration');
  });

  it('is the folder above features when given a folder inside it', () => {
    expect(suiteRootOfGiven(project, 'test/integration/features/orders')).toBe('test/integration');
  });

  it('is the folder as given when it holds the features folder', () => {
    expect(suiteRootOfGiven(project, 'test/integration')).toBe('test/integration');
    expect(suiteRootOfGiven(project, '.')).toBe('.');
  });

  it('is the folder of the Cucumber configuration above a folder outside features/', () => {
    const suite = projectWith({ 'test/cucumber.js': '', 'test/specs/orders/one.feature': '' });
    expect(suiteRootOfGiven(suite, 'test/specs/orders')).toBe('test');
  });

  it('is the folder as given when it holds a features folder of its own, whatever its name', () => {
    expect(suiteRootOfGiven(projectWith({ 'features/features/cart.feature': '' }), 'features')).toBe('features');
  });
});
