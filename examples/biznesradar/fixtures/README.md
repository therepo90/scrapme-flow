# Fixtures of the biznesradar example

Real captured pages, trimmed to what the tests need. Never edit values by hand - capture again.

| file | source | captured | kept |
|---|---|---|---|
| `dom-development-q.html` | https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/DOM-DEVELOPMENT,Q | 2026-10-19 | `<title>`; from `table.profileSummary.hidden` only the name row (`td[itemprop="name"]`); `table.report-table` with the 5 newest quarters (2025/Q2 – 2026/Q2) of 79 |

Capturing again: open the page in a browser and run in the console
`document.querySelector('table.report-table').outerHTML` (and `document.querySelector('td[itemprop=name]').closest('tr').outerHTML` for the name); keep the first
cell of every row and the last N period cells (the table has one column per quarter since 2007).
