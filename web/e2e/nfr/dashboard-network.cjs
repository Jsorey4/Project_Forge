/**
 * @author Aashwat Singh
 * @description Dashboard load time (SE-NFR-08) under a named network profile: PROFILE=fast3g-cold | fast3g-warm | fast4g-cold.
 * @traces SE-NFR-08
 */
const fs = require('fs');
const L = require('../lib.cjs');
const N = 10;
const PROFILES = {
  'fast3g-cold': { latency: 562.5, down: 1.44e6, up: 675e3, cold: true, label: 'Fast 3G, empty cache (first visit)' },
  'fast3g-warm': { latency: 562.5, down: 1.44e6, up: 675e3, cold: false, label: 'Fast 3G, browser cache on (return visit)' },
  'fast4g-cold': { latency: 165, down: 9e6, up: 1.5e6, cold: true, label: 'Fast 4G (165 ms RTT, 9 Mbit/s), empty cache' },
};
const P = PROFILES[process.env.PROFILE];
if (!P) {
  console.error(`Set PROFILE to one of: ${Object.keys(PROFILES).join(', ')}`);
  process.exit(2);
}
const stats = (xs) => { const s = [...xs].sort((a, b) => a - b); return { n: s.length, median: s[Math.floor((s.length - 1) / 2)], max: s[s.length - 1], min: s[0] }; };
(async () => {
  const b = await L.launch();
  const staff = await L.login(b, 'staff');
  const cdp = await staff.ctx.newCDPSession(staff.page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: P.latency, downloadThroughput: P.down / 8, uploadThroughput: P.up / 8 });
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: P.cold });
  if (!P.cold) { await staff.page.goto(`${L.BASE}/dashboard`); await staff.page.waitForSelector('main section.z-10[aria-label]'); } // prime the cache once
  const times = [];
  for (let i = 0; i < N; i++) {
    await staff.page.goto('about:blank');
    if (P.cold) await cdp.send('Network.clearBrowserCache');
    const t0 = Date.now();
    await staff.page.goto(`${L.BASE}/dashboard`);
    await staff.page.waitForFunction(() => document.querySelectorAll('main section.z-10[aria-label]').length >= 5 && !document.querySelector('main [role="status"]') && /loaded in/.test(document.body.innerText), null, { timeout: 30000, polling: 'raf' });
    times.push(Date.now() - t0);
  }
  const out = { version: L.LABEL, profile: P.label, nfr08_dashboard_ms: stats(times), raw: times };
  console.log(JSON.stringify(out));
  fs.mkdirSync(L.RESULTS_DIR, { recursive: true });
  fs.writeFileSync(`${L.RESULTS_DIR}/nfr08-${process.env.PROFILE}.json`, JSON.stringify(out, null, 1));
  await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
