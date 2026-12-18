import { describe, expect, it } from 'vitest';
import { hubDeclarationOf } from '../../../src/workspace/registry/declared-hub';

describe("a project's repository, as its semantic-cucumber.json declares it", () => {
  it('is the address written, trimmed', () => {
    expect(hubDeclarationOf({ hub: ' git@gitlab.com:team/shop-semantic.git ' })).toEqual({ hub: 'git@gitlab.com:team/shop-semantic.git' });
  });

  it('is none when the project declares none, or an empty value', () => {
    expect(hubDeclarationOf({})).toEqual({});
    expect(hubDeclarationOf({ hub: ' ' })).toEqual({});
  });

  it('is refused, the value kept to be shown, when it is no address of a git repository the library accepts', () => {
    expect(hubDeclarationOf({ hub: '--upload-pack=touch /tmp/marker' })).toEqual({ refusedAddress: '--upload-pack=touch /tmp/marker' });
    expect(hubDeclarationOf({ hub: 42 as unknown as string })).toEqual({ refusedAddress: '42' });
  });
});
