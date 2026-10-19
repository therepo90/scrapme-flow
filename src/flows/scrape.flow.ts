import { ScrapePageCommand } from '../commands/scrape-page.command.js';
import { Flow } from '../flow/flow.js';
import { VALUE_TYPE } from '../flow/flow.models.js';

/**
 * Scrape one page: `Scrapme.create({ flow: scrapeFlow }).runOrThrow({ url })` → state.page (ScrapedPage).
 * Same retries, timeouts, error reports and stored run as any flow.
 */
export const scrapeFlow = new Flow({
  name: 'scrape',
  description: 'Render one page with scrap-anything and return it.',
  tags: { kind: 'quick-scrape' },
  params: {
    url: { required: true },
    headers: { type: VALUE_TYPE.JSON },
    priority: { type: VALUE_TYPE.NUMBER },
    allowHttpErrors: { type: VALUE_TYPE.BOOLEAN, default: false },
  },
  steps: [
    {
      key: 'page',
      command: ScrapePageCommand,
      input: {
        url: { from: 'url' },
        headers: { from: 'headers', optional: true },
        priority: { from: 'priority', optional: true },
        allowHttpErrors: { from: 'allowHttpErrors' },
      },
    },
  ],
});
