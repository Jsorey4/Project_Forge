/**
 * @author Tyler Gaines (area owner); test script: Aashwat Singh
 * @description TC-09 to TC-12 (accounts): five wrong passwords lock the account, a weak password is refused at sign-up, the emailed unlock
 *   link unlocks, and a password reset answers the same for every email and its link works once. Uses the demo inbox
 *   (demo mode) and waits out the 5-per-minute sign-in limit instead of turning it off.
 * @traces UC-08, UC-09, UC-10, UC-11, SE-FR-11
 */
const L = require('./lib.cjs');
const local = (link) => L.BASE + link.replace(/^https?:\/\/[^/]+/, '');   // links point at FRONTEND_URL; open them on this server
const inbox = async (page) => (await (await page.request.get(`${L.BASE}/api/auth/dev-outbox`)).json());
/** One sign-in attempt on the Log in page. A 429 (5-per-minute limit) never reaches the password check, so it is not a
 *  real attempt: wait as the server asks and try again. Returns the status of the attempt the server actually judged. */
async function signIn(page, user, password) {
  for (;;) {
    await page.fill('#login-email', user); await page.fill('#login-password', password);
    const [r] = await Promise.all([page.waitForResponse((x) => x.url().endsWith('/api/auth/login')), page.click('button[type=submit]')]);
    if (r.status() !== 429) return r.status();
    const wait = Number(r.headers()['retry-after'] || 60) + 1;
    console.log(`   (sign-in limit reached; waiting ${wait} s as the server asks)`);
    await page.waitForTimeout(wait * 1000);
  }
}
const freshPage = async (b) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const pg = await c.newPage(); pg.on('pageerror', (e) => L.issues.push(`pageerror: ${e}`)); return pg; };
(async () => {
  const b = await L.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => L.issues.push(`pageerror: ${e}`));

  // TC-09 (UC-09): five wrong passwords -> account locked (shown on the next sign-in, even with the right password).
  await p.goto(`${L.BASE}/login`);
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push(await signIn(p, 'myoram', 'Wrong-pass1!'));
  const lockedStatus = await signIn(p, 'myoram', 'ProjectForge!1');
  await p.waitForTimeout(500);
  const lockText = (await p.locator('text=/locked/i').first().innerText().catch(() => '')).trim();
  L.record({ id: 'TC-09', tester: 'Tyler', uc: 'UC-09', method: 'browser (Log in page)', input: '5 wrong passwords', expected: 'Account locked',
    actual: `Wrong attempts answered ${statuses.join(', ')}; next sign-in with the right password -> ${lockedStatus} "${lockText}"`, pass: statuses.every((s) => s === 401) && lockedStatus === 423 && /locked/i.test(lockText) });

  // TC-11 (UC-10): the unlock link from the lockout email unlocks the account; the person can sign in again.
  const mail = (await inbox(p)).find((m) => m.to === 'myoram@example.com' && /locked/i.test(m.subject));
  let unlockText = '(no unlock email in the demo inbox)', signedIn = false;
  if (mail) {
    await p.goto(local(mail.link)); await p.waitForTimeout(1200);
    unlockText = (await p.locator('text=/unlocked/i').first().innerText().catch(() => '(no confirmation shown)')).trim();
    const again = await L.login(b, 'myoram').then(() => true).catch(() => false);
    signedIn = again;
  }
  L.record({ id: 'TC-11', tester: 'Tyler', uc: 'UC-10', method: 'browser (unlock link from demo inbox, then Log in)', input: 'Open unlock link from lockout email', expected: 'Account unlocked, can sign in',
    actual: `Email ${mail ? 'received' : 'missing'}; page: "${unlockText}"; sign-in afterwards ${signedIn ? 'succeeded' : 'failed'}`, pass: !!mail && /unlocked/i.test(unlockText) && signedIn });

  // TC-10 (UC-08): sign-up with a weak password -> field error, no account created. Fresh, signed-out browser.
  const p10 = await freshPage(b);
  await p10.goto(`${L.BASE}/signup`);
  await p10.fill('#su-username', 'tc_weak_pw'); await p10.fill('#su-email', 'tc.weak.pw@example.com');
  await p10.fill('#su-password', 'password'); await p10.fill('#su-confirm', 'password');
  await p10.click('button[type=submit]'); await p10.waitForTimeout(800);
  const pwError = (await p10.locator('text=/at least|uppercase|digit|special|Password must/i').first().innerText().catch(() => '')).trim();
  const stillHere = p10.url().includes('/signup');
  const direct = await p10.request.post(`${L.BASE}/api/auth/signup`, { data: { username: 'tc_weak_pw', email: 'tc.weak.pw@example.com', password: 'password' } });
  const directBody = await direct.json();
  const proof = await p10.request.post(`${L.BASE}/api/auth/signup`, { data: { username: 'tc_weak_pw', email: 'tc.weak.pw@example.com', password: 'Str0ng!Pass' } });
  L.record({ id: 'TC-10', tester: 'Tyler', uc: 'UC-08', method: 'browser (Sign up page) + direct server request', input: 'Sign up with password "password"', expected: 'Field error, no account created',
    actual: `Form stayed on Sign up with "${pwError.slice(0, 90)}"; server: ${direct.status()} (${Object.keys(directBody.errors || {}).join(', ')}); same username then registered fine (${proof.status()}), so none was created`,
    pass: stillHere && !!pwError && direct.status() === 422 && 'password' in (directBody.errors || {}) && proof.status() === 201 });

  // TC-12 (UC-11): reset request -> same message for unknown and known email; the link works once. Fresh browser.
  const p12 = await freshPage(b);
  const ask = async (email) => { await p12.goto(`${L.BASE}/reset-password`); await p12.fill('#rp-email', email); await p12.click('button[type=submit]'); await p12.waitForTimeout(800);
    return (await p12.locator('text=/inbox/i').first().innerText().catch(() => '')).trim(); };
  const unknownMsg = await ask('nobody.here@example.com');
  const knownMsg = await ask('preethi@example.com');
  const reset = (await inbox(p)).find((m) => m.to === 'preethi@example.com' && /reset/i.test(m.subject));
  let resetOk = false, reuse = null;
  if (reset) {
    await p12.goto(local(reset.link)); await p12.fill('#rp-new', 'NewPass!2345'); await p12.fill('#rp-confirm', 'NewPass!2345');
    await p12.click('button[type=submit]'); await p12.waitForTimeout(1000);
    const p2 = await freshPage(b); await p2.goto(`${L.BASE}/login`);
    resetOk = (await signIn(p2, 'preethi', 'NewPass!2345')) === 200;
    const token = new URL(local(reset.link)).searchParams.get('token');
    reuse = (await p12.request.post(`${L.BASE}/api/auth/reset-password/confirm`, { data: { token, new_password: 'Another!2345' } })).status();
  }
  L.record({ id: 'TC-12', tester: 'Tyler', uc: 'UC-11', method: 'browser (Reset password page) + direct server request', input: 'Reset password for unknown, then known email', expected: 'Same message for both; link resets once',
    actual: `Unknown: "${unknownMsg.slice(0, 60)}"; known: ${knownMsg === unknownMsg ? 'identical message' : `"${knownMsg.slice(0, 60)}"`}; new password ${resetOk ? 'works' : 'FAILED'}; reusing the link -> ${reuse}`,
    pass: !!unknownMsg && unknownMsg === knownMsg && resetOk && reuse === 400 });

  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
