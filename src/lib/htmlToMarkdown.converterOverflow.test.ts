/**
 * If the converter library still overflows its stack on a page the depth check admitted, the answer is the typed
 * HTML_TOO_DEEP refusal, never a bare 500; any other converter failure stays an unhandled error.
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
import { logger } from '../logger.js';

describe('htmlToMarkdown when the converter fails', () => {
  it('a stack overflow inside the converter becomes HtmlTooDeepError', () => {
    turndownMock.fn.mockImplementation(() => {
      throw new RangeError('Maximum call stack size exceeded');
    });
    expect(() => htmlToMarkdown('<p>x</p>')).toThrow(HtmlTooDeepError);
  });

  it('the backstop logs the page\'s own depth, metadata only', () => {
    turndownMock.fn.mockImplementation(() => {
      throw new RangeError('Maximum call stack size exceeded');
    });
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    try {
      expect(() => htmlToMarkdown('<div><div><p>secret-marker</p></div></div>')).toThrow(HtmlTooDeepError);
      expect(warn).toHaveBeenCalledTimes(1);
      const [msg, fields] = warn.mock.calls[0] as [string, Record<string, unknown>];
      expect(fields).toEqual({ reason: 'converter-stack-overflow', max: 1000, depth: 3 });
      expect(JSON.stringify([msg, fields])).not.toMatch(/secret-marker|call stack/i);
    } finally { warn.mockRestore(); }
  });

  it('any other converter failure is not mistaken for depth', () => {
    turndownMock.fn.mockImplementation(() => {
      throw new TypeError('boom');
    });
    expect(() => htmlToMarkdown('<p>x</p>')).toThrow(TypeError);
  });
});
