/**
 * @author Aashwat Singh
 * @description Measures, 10 times each, the timings on the non-functional slide: dashboard load (SE-NFR-08), saving a soft deadline
 *   (SE-NFR-04), a progress update reaching another browser (SE-NFR-10) and a mention notification reaching the mentioned
 *   member (SE-NFR-12). THROTTLE=1 adds Chrome's "Fast 3G" network profile to every page. Prints median / max / min.
 * @traces SE-NFR-04, SE-NFR-08, SE-NFR-10, SE-NFR-12
 */
const fs = require('fs');
const L = require('../lib.cjs');
const N = 10;
const THROTTLE = process.env.THROTTLE === '1';
const stats = (xs) => { const s = [...xs].sort((a, b) => a - b); return { n: s.length, median: s[Math.floor((s.length - 1) / 2)], max: s[s.length - 1], min: s[0] }; };
async function net(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  if (THROTTLE) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5, downloadThroughput: (1.44 * 1e6) / 8, uploadThroughput: (675 * 1e3) / 8 });
  return cdp;
}
(async () => {
  const b = await L.launch();
  const jon = await L.login(b, 'jon');
  const staff = await L.login(b, 'staff');
  const platform = (await L.api(jon.page, '/api/projects')).body.find((x) => x.name === 'ProjectForge Platform');
  const staffId = (await L.api(staff.page, '/api/auth/me')).body.id;
  const due = new Date(Date.now() + 10 * 864e5); due.setUTCHours(17, 0, 0, 0);
  const sdTask = (await L.api(jon.page, `/api/projects/${platform.id}/tasks`, 'POST', { title: 'NFR save timing', assignee_id: staffId, due_date: due.toISOString() })).body;
  const toggleTask = (await L.api(jon.page, `/api/projects/${platform.id}/tasks`, 'POST', { title: 'NFR progress timing', assignee_id: staffId, due_date: L.futureIso(9), status: 'in_progress' })).body;
  const commentTask = (await L.api(jon.page, `/api/projects/${platform.id}/tasks`)).body[0];
  const jc = await net(jon.page), sc = await net(staff.page);
  const out = { version: L.LABEL, throttle: THROTTLE ? 'Fast 3G (562.5 ms RTT, 1.44 Mbit/s down)' : 'none (local)' };

  // NFR-08: dashboard load, cache cleared each time; done = every widget drawn, no loading spinner left.
  await sc.send('Network.setCacheDisabled', { cacheDisabled: true });
  const dash = [];
  for (let i = 0; i < N; i++) {
    await staff.page.goto('about:blank'); await sc.send('Network.clearBrowserCache');
    const t0 = Date.now();
    await staff.page.goto(`${L.BASE}/dashboard`);
    await staff.page.waitForFunction(() => document.querySelectorAll('main section.z-10[aria-label]').length >= 5 && !document.querySelector('main [role="status"]') && /loaded in/.test(document.body.innerText), null, { timeout: 30000, polling: 'raf' });
    dash.push(Date.now() - t0);
  }
  await sc.send('Network.setCacheDisabled', { cacheDisabled: false });
  out.nfr08_dashboard_ms = stats(dash);

  // NFR-04: save a soft deadline; done = the saved row is on screen (the row appears only after the server confirms).
  const p = staff.page; const save = [];
  await p.goto(`${L.BASE}/tasks/${sdTask.id}`); await p.waitForSelector('[aria-label="New soft deadline title"]');
  for (let i = 0; i < N; i++) {
    const title = `Speed check ${i + 1}`;
    await p.fill('[aria-label="New soft deadline title"]', title);
    await p.fill('[aria-label="New soft deadline date"]', new Date(due.getTime() - 3 * 864e5).toISOString().slice(0, 10));
    await p.fill('[aria-label="New soft deadline time"]', `09:${String(10 + i).padStart(2, '0')}`);
    const t0 = Date.now(); await p.click('button:has-text("Add")');
    await p.waitForSelector(`p:has-text("${title}")`, { timeout: 30000 });
    save.push(Date.now() - t0);
  }
  const stored = (await L.api(p, `/api/tasks/${sdTask.id}/soft-deadlines`)).body.filter((s) => /^Speed check/.test(s.title)).length;
  out.nfr04_save_ms = { ...stats(save), stored_after: stored };

  // NFR-10: member changes a task's status; done = the owner's project card shows the new "% done".
  await jon.page.goto(`${L.BASE}/projects`);
  const card = 'main article[aria-label="ProjectForge Platform"]';
  await jon.page.waitForSelector(card);
  const prog = [];
  for (let i = 0; i < N; i++) {
    const before = await jon.page.locator(card).innerText();
    const status = i % 2 === 0 ? 'done' : 'in_progress';
    const t0 = Date.now();
    const r = await L.api(staff.page, `/api/tasks/${toggleTask.id}`, 'PUT', { status });
    if (r.status !== 200) throw new Error(`status change failed ${r.status}`);
    await jon.page.waitForFunction(([sel, prev]) => { const el = document.querySelector(sel); const m = (s) => (s.match(/\d+% done/) || [''])[0]; return el && m(el.innerText) !== m(prev); }, [card, before], { timeout: 15000, polling: 'raf' });
    prog.push(Date.now() - t0);
  }
  out.nfr10_progress_ms = stats(prog);

  // NFR-12: owner posts a comment mentioning @staff; done = staff's pop-up notification appears.
  await staff.page.goto(`${L.BASE}/dashboard`); await staff.page.waitForSelector('main section.z-10[aria-label]');
  await jon.page.goto(`${L.BASE}/tasks/${commentTask.id}`); await jon.page.waitForSelector('[aria-label="Comment"]');
  const toast = '[aria-label="Dismiss notification"]'; const note = [];
  for (let i = 0; i < N; i++) {
    for (const x of await staff.page.$$(toast)) await x.click().catch(() => {});
    const before = await staff.page.locator(toast).count();
    await jon.page.fill('[aria-label="Comment"]', `Timing check ${i + 1} for @staff please look`);
    await jon.page.keyboard.press('Escape').catch(() => {});
    const t0 = Date.now(); await jon.page.click('button.btn-primary:has-text("Comment")');
    await staff.page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > n, [toast, before], { timeout: 15000, polling: 'raf' });
    note.push(Date.now() - t0);
    await jon.page.waitForSelector(`text=Timing check ${i + 1}`, { timeout: 15000 });
  }
  out.nfr12_notification_ms = stats(note);

  console.log(JSON.stringify(out, null, 1));
  fs.mkdirSync(L.RESULTS_DIR, { recursive: true });
  fs.writeFileSync(`${L.RESULTS_DIR}/nfr-timings-${THROTTLE ? 'fast3g' : 'local'}.json`, JSON.stringify({ ...out, raw: { dash, save, prog, note } }, null, 1));
  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
