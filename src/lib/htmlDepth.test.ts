import { describe, expect, it } from 'vitest';
import { htmlDepth, isStackOverflow } from './htmlDepth.js';

describe('htmlDepth (sanitizer output, counted without recursion)', () => {
  it('counts nesting, not elements', () => {
    expect(htmlDepth('')).toBe(0);
    expect(htmlDepth('text only')).toBe(0);
    expect(htmlDepth('<p>a</p><p>b</p><p>c</p>')).toBe(1);
    expect(htmlDepth('<div><div><p>x</p></div></div>')).toBe(3);
    expect(htmlDepth('<ul><li>a</li><li><ul><li>b</li></ul></li></ul>')).toBe(4);
  });

  it('void and self-closing elements add no depth, in either spelling', () => {
    expect(htmlDepth('<div><br><hr><img src="https://x.y/a.png"></div>')).toBe(1);
    expect(htmlDepth('<div><br /><hr /></div>')).toBe(1);
    expect(htmlDepth('<div><span /><b/></div>')).toBe(1);
  });

  it('is not fooled by a ">" inside an escaped attribute value', () => {
    expect(htmlDepth('<a href="https://x.y" title="a&gt;b&lt;div&gt;">t</a>')).toBe(1);
  });

  it('survives a depth no recursive walk could', () => {
    expect(htmlDepth('<div>'.repeat(100_000) + '</div>'.repeat(100_000))).toBe(100_000);
  });
});

describe('isStackOverflow', () => {
  it('matches only a stack-overflow RangeError', () => {
    expect(isStackOverflow(new RangeError('Maximum call stack size exceeded'))).toBe(true);
    expect(isStackOverflow(new RangeError('Invalid array length'))).toBe(false);
    expect(isStackOverflow(new Error('Maximum call stack size exceeded'))).toBe(false);
    expect(isStackOverflow('x')).toBe(false);
  });
});
