// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { FILLS_PASSWORD_SOURCE } from '../src/password-field';

const fillsPassword = new Function(`return (${FILLS_PASSWORD_SOURCE})`)() as (element: Element | null) => boolean;

function target(html: string): Element {
  document.body.innerHTML = html;
  return document.querySelector('#target')!;
}

describe('the field a fill types into', () => {
  it('is a password field when the target is one', () => {
    expect(fillsPassword(target('<input id="target" type="password">'))).toBe(true);
    expect(fillsPassword(target('<input id="target">'))).toBe(false);
  });

  it('is a password field whatever the case its type is written in', () => {
    expect(fillsPassword(target('<input id="target" type="PASSWORD">'))).toBe(true);
  });

  it('is the control of the label targeted, as the browser fills it', () => {
    expect(fillsPassword(target('<label id="target">Password <input type="password"></label>'))).toBe(true);
    expect(fillsPassword(target('<label id="target" for="secret">Password</label><input id="secret" type="password">'))).toBe(true);
    expect(fillsPassword(target('<label id="target">E-mail <input type="email"></label>'))).toBe(false);
  });

  it('is the only field of the element that wraps it', () => {
    expect(fillsPassword(target('<div id="target"><span>Password</span><input type="password"></div>'))).toBe(true);
    expect(fillsPassword(target('<div id="target"><input><input type="password"></div>'))).toBe(false);
  });

  it('is none when there is no target', () => {
    expect(fillsPassword(null)).toBe(false);
  });
});
