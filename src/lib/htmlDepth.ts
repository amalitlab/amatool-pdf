import { MAX_HTML_DEPTH } from '../types.js';

/**
 * Thrown when a page is nested deeper than MAX_HTML_DEPTH elements, or the converter cannot take its depth.
 * Routes answer it as 422 { error, code: 'HTML_TOO_DEEP', max }. The message is fixed text: nothing of the page or
 * of an underlying failure is carried. `max` is always the limit, also when the converter's own stack gave out on a
 * page shallower than that (the stack-overflow backstop): the caller learns the limit, not the depth.
 */
export class HtmlTooDeepError extends Error {
  readonly code = 'HTML_TOO_DEEP';
  readonly max = MAX_HTML_DEPTH;
  constructor() {
    super('The HTML is nested too deeply to convert.');
    this.name = 'HtmlTooDeepError';
  }
}

/**
 * Void elements add no depth. The sanitizer writes them self-closed (`<br />`), which the `/>` test below already
 * covers, so this set is a harmless extra: it also keeps the bare spelling (`<br>`) from counting as depth, but the
 * count is promised exact for sanitizer output only (see {@link htmlDepth}).
 */
const VOID_TAGS = new Set(['br', 'hr', 'img']);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*?(\/?)>/g;

/**
 * Greatest element nesting depth of sanitized HTML, counted without recursion.
 *
 * The scan is a flat pass over the tags, so it is exact only for sanitizer output, which guarantees:
 *  - tags are balanced and properly nested (an unclosed or stray end tag would skew the count);
 *  - `<` and `>` inside text and attribute values are escaped (`&lt;`, `&gt;`), so no `>` ends a tag early and no
 *    text looks like an element.
 *
 * With `limit`, the scan stops at the first element that goes deeper than it and returns that depth (`limit + 1`),
 * without reading the rest of the page. The tags before that element are all read. Without a limit, or at or under it,
 * the depth is exact.
 */
export function htmlDepth(html: string, limit = Infinity): number {
  let depth = 0;
  let max = 0;
  for (const m of html.matchAll(TAG)) {
    const [, closing, name, selfClosing] = m;
    if (closing) {
      depth = Math.max(0, depth - 1);
    } else if (!selfClosing && !VOID_TAGS.has(name.toLowerCase())) {
      depth++;
      if (depth > max) max = depth;
      if (max > limit) return max;
    }
  }
  return max;
}

/** True for the stack overflow a recursive converter raises on a page that is too deep. */
export function isStackOverflow(err: unknown): boolean {
  return err instanceof RangeError && /call stack/i.test(err.message);
}
