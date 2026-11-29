/**
 * @author Aashwat Singh
 * @description Runs functional test cases TC-01 to TC-24 in a real Chromium browser against a running ProjectForge, one
 *   area at a time, then prints and saves a results table (input, expected, actual, Pass/Fail):
 *   web/e2e/results/functional-results.md and .jsonl. Exits with code 1 if any test case fails or does not run.
 *   Needs a FRESH demo database (the cases lock, reset and remove demo accounts); see docs/testing/TEST_CASES.md.
 *   Usage (from web/):  npm run e2e            (app at http://localhost:5173)
 *                       BASE=http://localhost:8000 npm run e2e
 * @traces UC-01 to UC-22 via TC-01 to TC-24, docs/testing/TEST_CASES.md
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const L = require('./lib.cjs');

const GROUPS = [
  'tc-01-04-costs-hours.cjs',
  'tc-05-08-soft-deadlines.cjs',
  'tc-09-12-accounts.cjs',
  'tc-13-16-projects-exports.cjs',
  'tc-17-20-dashboard.cjs',
  'tc-21-24-collaboration.cjs',
];

(async () => {
  let health;
  try {
    health = await (await fetch(`${L.BASE}/api/health`)).json();
  } catch (e) {
    console.error(`Cannot reach ${L.BASE}/api/health. Start the backend and web app first (README, Setup), or set BASE.`);
    process.exit(2);
  }
  if (!health.demo_mode) {
    console.error('The server is not in demo mode. The test cases sign in with the seeded demo accounts and read the demo inbox.');
    process.exit(2);
  }
  console.log(`Functional test cases against ${L.BASE} (database: ${health.database}). This takes about 5 minutes.\n`);
  fs.mkdirSync(L.RESULTS_DIR, { recursive: true });
  fs.writeFileSync(L.OUT, '');

  for (const g of GROUPS) {
    console.log(`=== ${g}`);
    const r = spawnSync(process.execPath, [path.join(__dirname, g)], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) console.log(`   ${g} stopped early (exit ${r.status}); its remaining cases are reported as not run.`);
    console.log('');
  }

  const rows = fs.readFileSync(L.OUT, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const ids = Array.from({ length: 24 }, (_, i) => `TC-${String(i + 1).padStart(2, '0')}`);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const lines = [
    `# Functional test results`,
    '',
    `Run ${new Date().toISOString()} against ${L.BASE} (${health.database}).`,
    '',
    '| ID | Tester | Use case | Input | Expected | Actual | Status |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...ids.map((id) => {
      const r = byId[id];
      return r ? `| ${id} | ${r.tester} | ${r.uc} | ${cell(r.input)} | ${cell(r.expected)} | ${cell(r.actual)} | ${r.pass ? 'Pass' : 'Fail'} |`
        : `| ${id} | | | | | (did not run) | Fail |`;
    }),
  ];
  const passed = ids.filter((id) => byId[id] && byId[id].pass).length;
  lines.push('', `**${passed} / ${ids.length} passed.**`);
  const md = path.join(L.RESULTS_DIR, 'functional-results.md');
  fs.writeFileSync(md, lines.join('\n') + '\n');

  const tally = {};
  for (const id of ids) { const r = byId[id]; const t = r ? r.tester : '?'; tally[t] = tally[t] || [0, 0]; tally[t][1]++; if (r && r.pass) tally[t][0]++; }
  console.log(Object.entries(tally).map(([t, [p, n]]) => `${t} ${p}/${n}`).join(' · '));
  console.log(`\n${passed} / ${ids.length} passed. Table saved to ${path.relative(process.cwd(), md)}`);
  process.exit(passed === ids.length ? 0 : 1);
})();
