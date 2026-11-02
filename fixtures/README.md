# Demo replay fixtures

`demo_cases.json` (schema version 2) is the deterministic source used by replay mode. It
contains five curated research records built from public documents:

- WeWork, Bed Bath & Beyond, Bird Global and SVB Financial Group as failure cases.
- Carvana as the survivor control (distress without failure).

Each case holds 12-13 sources (SEC EDGAR filing indexes, regulator releases, court/claims-agent
pages), 17-20 evidence summaries, a dated timeline, annual metrics (`FY####` periods),
competing hypotheses, verified and rejected claims, a pattern match and a narrative report.

Evidence `text` fields are concise summaries of the cited documents, not verbatim quotes.
Figures are rounded or approximate and should be verified against the original filings
before reliance. This is not investment advice.


Live or record mode must replace these summaries with fetched source text and run the normal
quote, date and numeric verification checks. Replay mode must never present fixture content
as newly fetched data.
