/**
 * Depth limit of POST /convert/html-to-markdown (hadron-internal#164, acceptance rows 1 to 4):
 * a page nested deeper than MAX_HTML_DEPTH elements is refused whole with a typed 422.
 */
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

const app = createApp();

/** n nested divs with a unique word before and after each level: 2n words. */
function nestedDivs(n: number): string {
  let html = '';
  for (let i = 0; i < n; i++) html += `<div>w${i}a `;
  for (let i = n - 1; i >= 0; i--) html += ` w${i}b</div>`;
  return html;
}

function wordsKept(markdown: string, n: number): number {
  let kept = 0;
  for (let i = 0; i < n; i++) {
    if (new RegExp(`\\bw${i}a\\b`).test(markdown)) kept++;
    if (new RegExp(`\\bw${i}b\\b`).test(markdown)) kept++;
  }
  return kept;
}

const post = (html: string) => request(app).post('/convert/html-to-markdown').send({ html });

describe('html-to-markdown depth limit', () => {
  it('row 1: 1000 nested divs convert, every word kept (guards a limit set too low)', async () => {
    const res = await post(nestedDivs(1000));
    expect(res.status).toBe(200);
    expect(wordsKept(res.body.markdown, 1000)).toBe(2000);
  });

  it('row 2: 1001 nested divs are refused with HTML_TOO_DEEP and max 1000', async () => {
    const res = await post(nestedDivs(1001));
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('HTML_TOO_DEEP');
    expect(res.body.max).toBe(1000);
  });

  it('row 3: 3000 nested divs are refused with HTML_TOO_DEEP and max 1000', async () => {
    const res = await post(nestedDivs(3000));
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('HTML_TOO_DEEP');
    expect(res.body.max).toBe(1000);
  });

  it('row 4: 501 nested ul+li (1002 elements) are refused; 500 (1000 elements) convert', async () => {
    const lists = (n: number) => '<ul><li>x '.repeat(n) + '</li></ul>'.repeat(n);
    const refused = await post(lists(501));
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe('HTML_TOO_DEEP');
    const ok = await post(lists(500));
    expect(ok.status).toBe(200);
  });

  it('the refusal carries only the code, the limit and a fixed text, and the same text for any depth', async () => {
    const a = await post(nestedDivs(1500));
    const b = await post(nestedDivs(3000));
    expect(Object.keys(a.body).sort()).toEqual(['code', 'error', 'max']);
    expect(a.body.error).toBe(b.body.error);
    expect(JSON.stringify(a.body)).not.toMatch(/RangeError|stack|turndown|domino/i);
  });

  it('the raw text/html body mode is refused the same way', async () => {
    const res = await request(app)
      .post('/convert/html-to-markdown')
      .set('content-type', 'text/html')
      .send(nestedDivs(1500));
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('HTML_TOO_DEEP');
  });

  it('elements that sanitizing drops do not count towards the depth', async () => {
    // 1200 nested <section> wrappers are removed by the sanitizer; the text inside survives.
    const res = await post('<section>'.repeat(1200) + '<p>kept</p>' + '</section>'.repeat(1200));
    expect(res.status).toBe(200);
    expect(res.body.markdown).toContain('kept');
  });

  it('void elements (br, hr, img) add no depth: 1000 divs each holding a br and an hr convert', async () => {
    const res = await post('<div>a<br><hr>'.repeat(1000) + '</div>'.repeat(1000));
    expect(res.status).toBe(200);
  });

  it('siblings are not depth: 5000 flat paragraphs convert', async () => {
    const res = await post('<p>a</p>'.repeat(5000));
    expect(res.status).toBe(200);
  });
});
