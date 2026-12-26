import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import sanitizeHtml from 'sanitize-html';
import type { HtmlToMarkdownResult } from '../types.js';
import { MAX_HTML_DEPTH, MAX_TITLE_CHARS } from '../types.js';
import { logger } from '../logger.js';
import { HtmlTooDeepError, htmlDepth, isStackOverflow } from './htmlDepth.js';

/**
 * The structural tags we keep before converting to Markdown. Anything not in
 * this list is dropped (its text is preserved by sanitize-html unless it is a
 * `nonTextTags` member below). Presentational wrappers (span/div) are kept so
 * their inline content survives, but their attributes are stripped.
 */
const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'a', 'ul', 'ol', 'li', 'blockquote',
  'pre', 'code', 'em', 'strong', 'b', 'i', 'del', 's', 'ins', 'sub', 'sup',
  'hr', 'br', 'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'span', 'div',
];

// A single reusable converter — turndown holds no per-call state, mirroring the
// shared `marked` instance in markdownToHtml.ts.
const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
  emDelimiter: '_',
  linkStyle: 'inlined',
});
turndown.use(gfm); // GFM tables, strikethrough, task lists

// Named entities that commonly appear in <title> text. Not exhaustive — an
// exotic entity degrades to its raw form, which is acceptable for a title.
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'",
};

function extractTitle(html: string): string | undefined {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!m) return undefined;
  const title = m[1]
    .replace(/<[^>]*>/g, '') // strip any nested tags (<title>My <b>Page</b></title>)
    .replace(/&(#?\w+);/g, (whole, ref: string) =>
      Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, ref) ? NAMED_ENTITIES[ref] : whole,
    )
    .replace(/\s+/g, ' ')
    .trim();
  // Cap to the same bound the request-side option enforces.
  return title ? title.slice(0, MAX_TITLE_CHARS) : undefined;
}

// Spec: cor:cnv:010:01 (HTML→Markdown import)
/**
 * Convert HTML to Markdown for node import — e.g. a web page's main article,
 * already extracted client-side (reader mode) by the caller, not a raw full
 * page. The HTML is sanitized first: scripts, styles, event handlers, and
 * non-http(s) URLs are removed so nothing executable survives into the Markdown
 * (which may later be re-rendered or exported to PDF). Conversion is lossy by
 * design — complex layout and some table structure will not round-trip.
 */
export function htmlToMarkdown(html: string, options?: { title?: string }): HtmlToMarkdownResult {
  const clean = sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title'],
    },
    // Keep only http(s) link targets; drop javascript:, mailto:, data:, file:, etc.
    allowedSchemes: ['http', 'https'],
    // Remove these tags *and their contents* entirely (not just the wrapper).
    // `title` is included so the <title> text does not leak into the body.
    nonTextTags: ['script', 'style', 'noscript', 'textarea', 'title'],
  });

  // Refuse a page nested too deeply, whole, before converting any of it. The scan stops past the limit, so the depth
  // is "at least" this much. The warning carries metadata only, never a word of the page.
  const depth = htmlDepth(clean, MAX_HTML_DEPTH);
  if (depth > MAX_HTML_DEPTH) {
    logger.warn('html refused: nested too deeply', { reason: 'depth-limit', max: MAX_HTML_DEPTH, depthAtLeast: depth });
    throw new HtmlTooDeepError();
  }

  let converted: string;
  try {
    converted = turndown.turndown(clean);
  } catch (err) {
    // The depth check is the guard; a stack overflow that still gets through is the same refusal, never a bare 500.
    // The answer's `max` stays the limit although this page is shallower than it: the stack, not the limit, gave out.
    if (isStackOverflow(err)) {
      logger.warn('html refused: converter stack overflow', { reason: 'converter-stack-overflow', max: MAX_HTML_DEPTH, depth });
      throw new HtmlTooDeepError();
    }
    throw err;
  }
  const markdown = converted.replace(/\n{3,}/g, '\n\n').trim();

  const title = options?.title?.trim() || extractTitle(html);

  return { markdown, ...(title ? { title } : {}) };
}
