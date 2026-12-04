#!/usr/bin/env node
// Writes the latest Freddie Mac 30-year fixed average (FRED series MORTGAGE30US) to a small JSON file
// that the feedback page reads for its default mortgage rate. Public data, so the file is not encrypted.
// Never fails the build: if FRED cannot be reached, the existing file (the committed seed) stays.
//
//   node scripts/fetch-rate.mjs <out/rate.json>
import fs from 'node:fs';
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/fetch-rate.mjs <out/rate.json>'); process.exit(1); }
const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
try {
  const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=MORTGAGE30US&cosd=${since}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = (await res.text()).trim().split('\n').slice(1).map((l) => l.split(',')).filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && isFinite(parseFloat(v)));
  if (!rows.length) throw new Error('no observations');
  const [date, v] = rows.at(-1);
  const rate = parseFloat(v);
  if (rate < 2 || rate > 12) throw new Error(`implausible rate ${v}`);
  fs.writeFileSync(out, JSON.stringify({ series: 'MORTGAGE30US', date, rate, source: 'Freddie Mac Primary Mortgage Market Survey, via FRED (Federal Reserve Bank of St. Louis)', fetched: new Date().toISOString() }) + '\n');
  console.log(`rate.json: ${rate}% (week of ${date})`);
} catch (e) {
  console.warn(`fetch-rate: kept the existing file (${e.message})`);
}
