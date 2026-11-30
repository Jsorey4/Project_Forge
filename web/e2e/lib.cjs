/**
 * @author Aashwat Singh (test harness); test cases agreed with each area owner
 * @description Shared helpers for the browser test cases in web/e2e/: sign in through the real Log in page (filling the
 *   6-digit code when the 2FA step appears and waiting politely when the 5-per-minute sign-in limit answers 429), call
 *   the API from the signed-in browser exactly as the web app does, and record each test case's input, expected
 *   result, actual result and Pass/Fail. Results go to web/e2e/results/ (ignored by Git).
 * @traces SE-NFR-11 (every check runs through the real permission checks), docs/testing/TEST_CASES.md
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = (process.env.BASE || 'http://localhost:5173').replace(/\/$/, '');
const LABEL = process.env.LABEL || 'local';
const RESULTS_DIR = path.join(__dirname, 'results');
const OUT = path.join(RESULTS_DIR, 'functional-results.jsonl');
const PASSWORD = 'ProjectForge!1';
const issues = [];

function launch() {
  return chromium.launch();
}

/** Signs in through the Log in page. Fills the 6-digit demo code if the 2FA step appears. */
async function login(browser, username, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => issues.push(`[${username}] page error: ${String(e).slice(0, 160)}`));
  page.on('console', (m) => {
    // Refused requests (403, 400, ...) are expected in several test cases; only other console errors are reported.
    if (m.type() === 'error' && !/status of (400|401|403|404|409|422|423|429|501|503)/.test(m.text())) issues.push(`[${username}] console: ${m.text().slice(0, 160)}`);
  });
  await page.goto(`${BASE}/login`);
  // The server allows 5 sign-ins per minute per address (UC-09). If a run hits that, wait as a person would.
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.fill('#login-email', username);
    await page.fill('#login-password', PASSWORD);
    const [r] = await Promise.all([page.waitForResponse((x) => x.url().endsWith('/api/auth/login')), page.click('button[type=submit]')]);
    if (r.status() !== 429) break;
    const wait = Number(r.headers()['retry-after'] || 60) + 1;
    console.log(`   (sign-in limit reached; waiting ${wait} s as the server asks)`);
    await page.waitForTimeout(wait * 1000);
  }
  const step = await Promise.race([
    page.waitForURL(/\/dashboard/, { timeout: 10000 }).then(() => 'dashboard'),
    page.waitForSelector('input[aria-label="Digit 1"]', { timeout: 10000 }).then(() => 'mfa'),
  ]);
  if (step === 'mfa') {
    for (let i = 0; i < 6; i++) await page.fill(`input[aria-label="Digit ${i + 1}"]`, '123456'[i]);
    for (let attempt = 0; attempt < 3; attempt++) {
      const [r] = await Promise.all([page.waitForResponse((x) => x.url().endsWith('/api/auth/verify-mfa')), page.click('button:has-text("Verify and log in")')]);
      if (r.status() !== 429) break;
      const wait = Number(r.headers()['retry-after'] || 60) + 1;
      console.log(`   (2FA limit reached; waiting ${wait} s as the server asks)`);
      await page.waitForTimeout(wait * 1000);
    }
    await page.waitForURL(/\/dashboard/, { timeout: 10000 });
  }
  return { ctx, page, mfa: step === 'mfa' };
}

/** Calls the API from the signed-in browser with its own token, exactly like the web app. */
function api(page, url, method = 'GET', body) {
  return page.evaluate(async ([p, m, b]) => {
    const t = localStorage.getItem('pf_token');
    const r = await fetch(p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) });
    let json = null;
    try { json = await r.json(); } catch (_) { /* not JSON */ }
    return { status: r.status, body: json };
  }, [url, method, body]);
}

const futureIso = (days) => new Date(Date.now() + days * 864e5).toISOString().replace(/\.\d+Z$/, 'Z');

/** The backend's Python (it has openpyxl), used to open exported .xlsx files. */
function python() {
  if (process.env.PYTHON) return process.env.PYTHON;
  const venv = path.resolve(__dirname, '../../backend/.venv');
  for (const p of [path.join(venv, 'bin', 'python'), path.join(venv, 'Scripts', 'python.exe')]) if (fs.existsSync(p)) return p;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function record(tc) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const row = { label: LABEL, base: BASE, at: new Date().toISOString(), ...tc, pass: !!tc.pass };
  fs.appendFileSync(OUT, JSON.stringify(row) + '\n');
  console.log(`${row.pass ? 'PASS' : 'FAIL'}  ${tc.id} (${tc.tester}, ${tc.uc})  expected: ${tc.expected}  |  actual: ${tc.actual}`);
}

function done() {
  if (issues.length) {
    console.log(`\nbrowser errors (${issues.length}):`);
    [...new Set(issues)].forEach((i) => console.log('  ' + i));
  } else console.log('\nbrowser errors: none');
}

module.exports = { BASE, LABEL, OUT, RESULTS_DIR, launch, login, api, futureIso, python, record, done, issues };
