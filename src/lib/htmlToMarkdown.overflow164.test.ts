/**
 * If the converter library still overflows its stack on a page the depth check admitted, the answer is the typed
 * HTML_TOO_DEEP refusal, never a bare 500; any other converter failure stays an unhandled error
 * (hadron-internal#164).
 */
import { describe, expect, it, vi } from 'vitest';

const turndownMock = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('turndown', () => ({
  default: class {
    use(): void {}
    turndown(html: string): string {
      return turndownMock.fn(html);
    }
  },
}));
vi.mock('turndown-plugin-gfm', () => ({ gfm: () => undefined }));

import { htmlToMarkdown } from './htmlToMarkdown.js';
import { HtmlTooDeepError } from './htmlDepth.js';

describe('htmlToMarkdown when the converter fails', () => {
  it('a stack overflow inside the converter becomes HtmlTooDeepError', () => {
    turndownMock.fn.mockImplementation(() => {
      throw new RangeError('Maximum call stack size exceeded');
    });
    expect(() => htmlToMarkdown('<p>x</p>')).toThrow(HtmlTooDeepError);
  });

  it('any other converter failure is not mistaken for depth', () => {
    turndownMock.fn.mockImplementation(() => {
      throw new TypeError('boom');
    });
    expect(() => htmlToMarkdown('<p>x</p>')).toThrow(TypeError);
  });
});
