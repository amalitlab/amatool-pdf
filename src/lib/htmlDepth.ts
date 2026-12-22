import { MAX_HTML_DEPTH } from '../types.js';

/**
 * Thrown when a page is nested deeper than MAX_HTML_DEPTH elements, or the converter cannot take its depth.
 * Routes answer it as 422 { error, code: 'HTML_TOO_DEEP', max }. The message is fixed text: nothing of the page or
 * of an underlying failure is carried (hadron-internal#164).
 */
export class HtmlTooDeepError extends Error {
  readonly code = 'HTML_TOO_DEEP';
  readonly max = MAX_HTML_DEPTH;
  constructor() {
    super('The HTML is nested too deeply to convert.');
    this.name = 'HtmlTooDeepError';
  }
}

const VOID_TAGS = new Set(['br', 'hr', 'img']);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*?(\/?)>/g;

/**
 * Greatest element nesting depth of sanitized HTML, counted without recursion. The input must be sanitizer output
 * (tags balanced, `<` and `>` inside text and attribute values escaped), so a flat scan of the tags is exact.
 */
export function htmlDepth(html: string): number {
  let depth = 0;
  let max = 0;
  for (const m of html.matchAll(TAG)) {
    const [, closing, name, selfClosing] = m;
    if (closing) {
      depth = Math.max(0, depth - 1);
    } else if (!selfClosing && !VOID_TAGS.has(name.toLowerCase())) {
      depth++;
      if (depth > max) max = depth;
    }
  }
  return max;
}

/** True for the stack overflow a recursive converter raises on a page that is too deep. */
export function isStackOverflow(err: unknown): boolean {
  return err instanceof RangeError && /call stack/i.test(err.message);
}
