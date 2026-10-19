/**
 * Scrape anything in one command: the page goes through scrap-anything (real browser, proxy, retries; it waits
 * until the page — SPA or not — has rendered, so there is nothing to tune),
 * the HTML is saved, and optional CSS selectors are printed with cheerio.
 *
 *   ./scripts/scrape.sh <url> [-s "css selector"]... [--out dir] [--json]      (npm run scrape -- …)
 *   ./scripts/scrape.sh https://www.biznesradar.pl/notowania/DOM-DEVELOPMENT -s "h1" -s "span.q_ch_act"
 */
import { load } from 'cheerio';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Container } from 'inversify';
import { FlowFailedError, Scrapme, Text, scrapeFlow, type ScrapedPage } from '../../src/index.js';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    select: { type: 'string', short: 's', multiple: true, default: [] },
    out: { type: 'string', short: 'o', default: 'out' },
    json: { type: 'boolean', default: false },
  },
});
const url = positionals[0];
if (!url) {
  console.error('usage: scrape.sh <url> [-s "css selector"]... [--out dir] [--json]');
  process.exit(2);
}

const scrapme = Scrapme.create({ container: new Container(), flow: scrapeFlow });
try {
  const { page } = await scrapme.runOrThrow<{ page: ScrapedPage }>({ url });
  const $ = load(page.html);
  await mkdir(values.out, { recursive: true });
  const file = resolve(join(values.out, `${new URL(page.finalUrl).hostname}-${page.jobId}.html`));
  await writeFile(file, page.html);

  const selected = Object.fromEntries(
    values.select.map((css) => [css, $(css).map((_, el) => Text.normalizeSpace($(el).text())).get().filter(Boolean)]),
  );
  if (values.json) {
    console.log(JSON.stringify({ url: page.url, finalUrl: page.finalUrl, httpStatus: page.httpStatus, title: page.title, file, selected }, null, 2));
  } else {
    console.log(`\n${page.httpStatus} ${page.finalUrl}`);
    console.log(`title : ${page.title ?? $('title').text().trim()}`);
    console.log(`h1    : ${Text.normalizeSpace($('h1').first().text()) || '—'}`);
    console.log(`size  : ${page.html.length} chars, ${$('a[href]').length} links, ${$('table').length} tables`);
    console.log(`saved : ${file}`);
    for (const [css, texts] of Object.entries(selected)) {
      console.log(`\n${css}  (${texts.length})`);
      for (const text of texts.slice(0, 20)) console.log(`  - ${text.slice(0, 160)}`);
      if (texts.length > 20) console.log(`  … +${texts.length - 20}`);
    }
  }
} catch (err) {
  console.error(err instanceof FlowFailedError ? `scrape failed: ${err.message}` : err);
  process.exit(1);
}
