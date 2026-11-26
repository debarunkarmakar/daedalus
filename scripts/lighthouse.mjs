// Lighthouse (mobile, simulated slow 4G and 4x CPU slowdown) for each page.
// Usage: node scripts/lighthouse.mjs <baseUrl> [--out file.json] [--assert]
// --assert exits non-zero if a page misses the budget below.
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--') && a !== args[args.indexOf('--out') + 1]) || 'https://debarunkarmakar.github.io/daedalus/').replace(/\/?$/, '/');
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const assert = args.includes('--assert');
// Accessibility is gated by axe in the Playwright tests (desktop and phone); Lighthouse's copy of axe
// misreads one heading on Linux CI, so its score is reported here but not enforced.
const BUDGET = { perf: 90, bp: 95, seo: 100, cls: 0.05 };
const pages = ['', 'what-we-build/', 'work/sarvesh-analytics/', 'approach/', 'about/', 'contact/'];

const chrome = await chromeLauncher.launch({
  ...(process.env.CHROME_PATH ? { chromePath: process.env.CHROME_PATH } : {}),
  chromeFlags: ['--headless=new', '--no-first-run', '--no-sandbox'],
});
const rows = [];
for (const p of pages) {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    // Third-party calls (the live Sarvesh endpoint) are blocked so the budget measures only this site.
    const r = await lighthouse(base + p, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'], blockedUrlPatterns: ['*sarveshanalytics.com*', '*challenges.cloudflare.com*'] });
    runs.push(r.lhr);
  }
  // Median run by performance score, to damp noise on shared machines.
  const lhr = runs.sort((a, b) => a.categories.performance.score - b.categories.performance.score)[1];
  const a = lhr.audits;
  rows.push({
    page: '/' + p,
    perf: Math.round(lhr.categories.performance.score * 100),
    a11y: Math.round(lhr.categories.accessibility.score * 100),
    bp: Math.round(lhr.categories['best-practices'].score * 100),
    seo: Math.round(lhr.categories.seo.score * 100),
    lcp: (a['largest-contentful-paint'].numericValue / 1000).toFixed(2) + 's',
    cls: Number(a['cumulative-layout-shift'].numericValue.toFixed(3)),
    tbt: Math.round(a['total-blocking-time'].numericValue) + 'ms',
    kb: Math.round(a['total-byte-weight'].numericValue / 1024),
    failing: ['accessibility', 'seo', 'best-practices'].flatMap((c) => lhr.categories[c].auditRefs)
      .map((r) => a[r.id]).filter((x) => x && x.score === 0)
      .map((x) => `${x.id} (${(x.details?.items || []).slice(0, 3).map((i) => `${i.node?.selector} :: ${(i.node?.explanation || '').replace(/\s+/g, ' ').slice(0, 220)}`).join(' ;; ')})`),
  });
}
await chrome.kill();
console.table(rows.map(({ failing, ...r }) => r));
for (const r of rows) if (r.failing.length) console.log(`${r.page} failing: ${r.failing.join(' | ')}`);
if (out) writeFileSync(out, JSON.stringify(rows, null, 2));
if (assert) {
  const misses = rows.flatMap((r) => [
    r.perf < BUDGET.perf && `${r.page} performance ${r.perf} < ${BUDGET.perf}`,
    r.bp < BUDGET.bp && `${r.page} best practices ${r.bp} < ${BUDGET.bp}`,
    r.seo < BUDGET.seo && `${r.page} SEO ${r.seo} < ${BUDGET.seo}`,
    r.cls > BUDGET.cls && `${r.page} layout shift ${r.cls} > ${BUDGET.cls}`,
  ].filter(Boolean));
  if (misses.length) { console.error('Budget missed:\n' + misses.join('\n')); process.exit(1); }
  console.log('All pages within budget.');
}
