import { describe, expect, it } from 'vitest';

import { blankComments, blankEveryComment, callArguments, endOfCallChain, literalField } from '../../../src/analysis/sources/source-text';

describe('the string literal a field holds', () => {
  it("keeps an apostrophe inside double quotes", () => {
    expect(literalField(`{ description: "Read a customer's account", route: 'GET /x' }`, 'description')).toBe("Read a customer's account");
  });

  it('keeps quotes of the other kinds inside a template literal', () => {
    expect(literalField('{ description: `The "default" customer\'s address` }', 'description')).toBe(`The "default" customer's address`);
  });

  it('unescapes a quote of the opening kind', () => {
    expect(literalField(String.raw`{ description: 'Read a customer\'s account' }`, 'description')).toBe("Read a customer's account");
  });

  it('reads the field named, not one that ends with its name', () => {
    expect(literalField(`{ shortDescription: 'no', description: 'yes' }`, 'description')).toBe('yes');
  });

  it('reads nothing when the field holds no literal', () => {
    expect(literalField('{ description: DESCRIPTION }', 'description')).toBeUndefined();
    expect(literalField('{ route: "GET /x" }', 'description')).toBeUndefined();
  });
});

describe('a source read without its whole-line and block comments', () => {
  const spacesFor = (comment: string) => comment.replace(/[^\n]/g, ' ');

  it('blanks both, and leaves a trailing comment', () => {
    const block = '/* c\nd */';
    expect(blankComments(`a(); // b\n  // e\n${block} f();`)).toBe(`a(); // b\n  ${spacesFor('// e')}\n${spacesFor(block)} f();`);
  });

  it.each([
    ['a single-quoted string', "'GET /orders/*'"],
    ['a double-quoted string', '"GET /orders/*"'],
    ['a string that escapes its quote', String.raw`'the cart\'s /orders/*'`],
    ['a template', '`/orders/*`'],
    ['a template past a hole that holds one', '`${f(`a`)}/orders/*`'],
    ['a regular expression', String.raw`/^\/orders[/*]'/`],
    ['a trailing comment', "b); // don't serve /orders/*"],
  ])('keeps the steps between %s that holds a slash and a star and the next comment', (_, written) => {
    const comment = '/* later */';
    const code = `route(${written});\nGiven('a cart', add);\n`;
    expect(blankComments(`${code}${comment}\nb();`)).toBe(`${code}${spacesFor(comment)}\nb();`);
  });

  it('opens nothing with the slash and star of a whole-line comment', () => {
    const line = '// serves /orders/*';
    expect(blankComments(`${line}\nGiven('a cart', add); /* x */`)).toBe(`${spacesFor(line)}\nGiven('a cart', add); ${spacesFor('/* x */')}`);
  });

  it('blanks a comment past the apostrophe of a text no quote closes', () => {
    expect(blankComments("<p>don't</p>\n/* it's */")).toBe(`<p>don't</p>\n${spacesFor("/* it's */")}`);
  });

  it.each([
    ['in the hole of a template', (comment: string) => `f(\`a \${${comment} 1} /* text */\`);`],
    ['past an apostrophe in the text of an element', (comment: string) => `const x = <p>don't {${comment}}</p>;`],
    ['past an apostrophe that follows an element that closes itself', (comment: string) => `const x = <p><Total of={cart} /> don't</p>; ${comment}`],
    ['past an apostrophe in an element within another', (comment: string) => `const x = <ul><li>don't</li></ul>; ${comment}`],
    ['past a division that follows an index', (comment: string) => `const half = prices[0] / 2; ${comment} g('/');`],
    ['between the type parameters of an arrow', (comment: string) => `const pick = <T ${comment} extends 'cart' | 'order'>(it: T) => it;`],
    ['past a regular expression that follows a condition', (comment: string) => `if (ready(now)) /["]/.test(s); ${comment}`],
    ['past a regular expression a value is compared to', (comment: string) => `const r = a > /"/.test(s); ${comment}`],
    ['past a regular expression a value is shifted by', (comment: string) => `const r = a >> /"/.test(s); ${comment}`],
    ['past an object divided', (comment: string) => `const ratio = {} / 2; ${comment}`],
    ['past an object returned and divided', (comment: string) => `return { a: { b: 1 } } / 2; ${comment}`],
    ['past a regular expression that follows a block', (comment: string) => `if (a) { b(); } /["]/.test(s); ${comment}`],
    ['past a division that follows a call', (comment: string) => `f(a) / 2; ${comment} g('/');`],
    ['past the type parameters of an arrow', (comment: string) => `const same = <T>(it: T) => it; ${comment}`],
  ])('blanks a comment %s', (_, around) => {
    const comment = "/* Given('ghost', cb); */";
    expect(blankComments(around(comment))).toBe(around(spacesFor(comment)));
  });

  it('blanks a comment before a regular expression and the one past it', () => {
    const [before, after] = ['/* note */', '/* later */'];
    expect(blankComments(`const r = ${before} /"/; ${after}`)).toBe(`const r = ${spacesFor(before)} /"/; ${spacesFor(after)}`);
  });

  it('keeps the line breaks of a Windows source', () => {
    expect(blankComments('/* a\r\nb */\r\nc();')).toBe('    \r\n    \r\nc();');
  });

  it('keeps the text of an element that reads as a comment', () => {
    const source = `const x = <a href='//shop.test'>see // here and /* there */</a>;`;
    expect(blankComments(source)).toBe(source);
  });

  it('blanks a line comment that only a block comment precedes on its line', () => {
    expect(blankComments('/* a */ // b')).toBe(' '.repeat(12));
  });

  it('reads a source of many type parameters in a time that grows with its length', () => {
    const start = performance.now();
    blankComments('const id = <T>(it: T) => it;\n'.repeat(40_000));
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it('reads a source of many comments in a time that grows with its length', () => {
    const start = performance.now();
    blankComments('a();\n// b\n'.repeat(55_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('hides nothing behind a comment left open', () => {
    expect(blankComments("/* a\nGiven('b', c);")).toBe("/* a\nGiven('b', c);");
  });
});

describe('a source read without its comments', () => {
  it('keeps its length and its lines, each comment replaced by spaces', () => {
    expect(blankEveryComment('a(); // b\n/* c\nd */ e();\r\n')).toBe('a();     \n    \n     e();\r\n');
  });

  it('keeps what looks like a comment inside a string', () => {
    const source = "a('https://shop.test', \"/* b */\", `// c`);";
    expect(blankEveryComment(source)).toBe(source);
  });

  it('keeps a string that holds an escaped quote before what looks like a comment', () => {
    const source = String.raw`a('it\'s // here');`;
    expect(blankEveryComment(source)).toBe(source);
  });

  it('blanks the quotes and parentheses a comment holds', () => {
    expect(blankEveryComment("a(); // don't 1)\nb();")).toBe(`a(); ${' '.repeat("// don't 1)".length)}\nb();`);
  });

  it('keeps a regular expression that ends with an escaped slash', () => {
    const source = String.raw`a.replace(/^\//, '');`;
    expect(blankEveryComment(source)).toBe(source);
  });

  it('blanks a block comment left open to the end', () => {
    expect(blankEveryComment('a(); /* b')).toBe('a();     ');
  });
});

describe('the arguments of a call', () => {
  it('keep a regular expression whole, whatever quotes it holds', () => {
    const source = String.raw`Then(/^the "([^"]*)" is (\d+)$/, async (name: string) => check(name));`;

    expect(callArguments(source, 4)).toBe(String.raw`/^the "([^"]*)" is (\d+)$/, async (name: string) => check(name)`);
  });

  it('keep a regular expression whole when it escapes a slash or holds one in a class', () => {
    const source = String.raw`Then(/^a\/b[/"]c$/, () => ok());`;

    expect(callArguments(source, 4)).toBe(String.raw`/^a\/b[/"]c$/, () => ok()`);
  });

  it('read a division as a division, not as the start of a regular expression', () => {
    const source = `total(width / 2, "a)", height / 3);`;

    expect(callArguments(source, 5)).toBe(`width / 2, "a)", height / 3`);
  });

  it.each([
    ['an arrow returns', `f((s) => /"(/.test(s));`],
    ['a body returns', `f(() => { return /"(/.test(s); });`],
  ])('keep a regular expression whole where %s it', (_, source) => {
    expect(callArguments(source, 1)).toBe(source.slice(2, -2));
  });

  it('read the division after a property named like a keyword as a division', () => {
    const source = `f(g(x.in / 2), y / 3);`;

    expect(callArguments(source, 1)).toBe(`g(x.in / 2), y / 3`);
  });

  it('read the division after a value asserted non-null as a division', () => {
    const source = `f(g(a! / 2), b / 3);`;

    expect(callArguments(source, 1)).toBe(`g(a! / 2), b / 3`);
  });

  it('pass over a template whose hole holds a template and a parenthesis', () => {
    const source = `f(\`a \${g(\`)\`)} b\`, c);`;

    expect(callArguments(source, 1)).toBe(`\`a \${g(\`)\`)} b\`, c`);
  });

  it('pass over a comment at the end of a line, whatever slashes and parentheses it holds', () => {
    const source = `f(a, // see: (/x) y/\n  b);`;

    expect(callArguments(source, 1)).toBe(`a, // see: (/x) y/\n  b`);
  });
});

describe('the end of a call chain', () => {
  // What the chain ends with, read back from the end it gives: the text up to it, minus the opening.
  const chainOf = (source: string, opening = source.indexOf('(')) => source.slice(opening, endOfCallChain(source, opening));

  it('ends at the parenthesis that closes the call, not at what follows it', () => {
    expect(chainOf(`Then.Result('done', () => ok());\n\nfunction serve(api) { api.read.succeedsWith(200, {}); }`)).toBe(`('done', () => ok())`);
  });

  it('takes in each call chained to it, on its line or the next ones', () => {
    expect(chainOf(`Given.Fact('a {x}').applyIn(catalog, (c) => c.read.succeedsWith(200, {}))\n  .applyIn(orders, (o) => o.list.succeedsWith(200, []));\nconst after = 1;`)).toBe(
      `('a {x}').applyIn(catalog, (c) => c.read.succeedsWith(200, {}))\n  .applyIn(orders, (o) => o.list.succeedsWith(200, []))`,
    );
  });

  it('takes in a call reached through several names, and an optional one', () => {
    expect(chainOf(`Then('gone').not.shown(Page.x, within('5s'))?.via('tab', () => go()); next();`)).toBe(`('gone').not.shown(Page.x, within('5s'))?.via('tab', () => go())`);
  });

  it('passes over a comment between two calls of the chain', () => {
    expect(chainOf(`When('x', () => go()) // the default way\n  .via('menu', () => open());`)).toBe(`('x', () => go()) // the default way\n  .via('menu', () => open())`);
  });

  it('stops before a property read that no call ends', () => {
    expect(chainOf(`Given('x', () => go()).length;`)).toBe(`('x', () => go())`);
  });

  it('is not misled by parentheses in a phrase, a string, a template, a regular expression or a comment', () => {
    expect(chainOf(`Then('the total (with tax) is {int}', (total) => check(")", total));`)).toBe(`('the total (with tax) is {int}', (total) => check(")", total))`);
    expect(chainOf(`Given(/^the code \\(\\d+\\)$/, () => go()); after();`)).toBe(`(/^the code \\(\\d+\\)$/, () => go())`);
    expect(chainOf(`Then('x', () => check(\`a \${f(\`b)\`)} c\`)); after();`)).toBe(`('x', () => check(\`a \${f(\`b)\`)} c\`))`);
    expect(chainOf(`Then('x', () => /* ) */ check(1)); after();`)).toBe(`('x', () => /* ) */ check(1))`);
  });

  it('takes in a chained call given its type arguments', () => {
    expect(chainOf(`Given.Fact('a').applyIn<Catalog>(catalog, (c) => c.read.succeedsWith(200, {})); after();`)).toBe(`('a').applyIn<Catalog>(catalog, (c) => c.read.succeedsWith(200, {}))`);
  });

  // A slash after the parenthesis that closes a condition is read as a division: a regular expression holding a
  // closing parenthesis there ends the step inside its body. Seen in no project, kept as a known limit.
  it.fails('reads a regular expression written right after the condition of an if', () => {
    expect(chainOf(`Then('x', () => {\n  if (ok) /\\)/.test(s);\n  api.read.succeedsWith(200, {});\n}).via('m', go); after();`)).toBe(
      `('x', () => {\n  if (ok) /\\)/.test(s);\n  api.read.succeedsWith(200, {});\n}).via('m', go)`,
    );
  });

  it('is undefined for a call never closed', () => {
    expect(endOfCallChain(`Given('x', () => go(`, 5)).toBeUndefined();
  });
});
