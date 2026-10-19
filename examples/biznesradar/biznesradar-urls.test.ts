import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BiznesradarUrls } from './biznesradar-urls.ts';
import { REPORT_PERIODICITY } from './biznesradar.models.ts';

describe('BiznesradarUrls', () => {
  describe('incomeStatement', () => {
    it('adds ",Q" for quarterly data and nothing for yearly', () => {
      assert.equal(BiznesradarUrls.incomeStatement('DOM-DEVELOPMENT', REPORT_PERIODICITY.QUARTERLY), 'https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/DOM-DEVELOPMENT,Q');
      assert.equal(BiznesradarUrls.incomeStatement('DOM-DEVELOPMENT', REPORT_PERIODICITY.YEARLY), 'https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/DOM-DEVELOPMENT');
    });
  });

  describe('symbolFrom', () => {
    it('takes the symbol from a report URL, with or without ",Q"', () => {
      assert.equal(BiznesradarUrls.symbolFrom('https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/DOM-DEVELOPMENT,Q'), 'DOM-DEVELOPMENT');
      assert.equal(BiznesradarUrls.symbolFrom('https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/PKO/'), 'PKO');
    });

    it('returns a plain symbol trimmed', () => {
      assert.equal(BiznesradarUrls.symbolFrom(' DOM-DEVELOPMENT '), 'DOM-DEVELOPMENT');
    });
  });
});
