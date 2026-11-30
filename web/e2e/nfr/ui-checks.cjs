/**
 * @author Aashwat Singh
 * @description Checks that dashboard widgets never overlap or overflow sideways at 1440, 1024, 768 and 390 px wide (SE-NFR-07) and lists
 *   the controls needed to add a soft deadline (SE-NFR-03).
 * @traces SE-NFR-03, SE-NFR-07
 */
const fs = require('fs');
const L = require('../lib.cjs');
(async () => {
  const b = await L.launch();
  const out = { version: L.LABEL, nfr07: [], nfr03: null };
  const staff = await L.login(b, 'staff');
  for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [390, 844]]) {
    await staff.page.setViewportSize({ width: w, height: h });
    await staff.page.goto(`${L.BASE}/dashboard`);
    await staff.page.waitForSelector('main section.z-10[aria-label]');
    await staff.page.waitForTimeout(600);
    const r = await staff.page.evaluate(() => {
      const boxes = [...document.querySelectorAll('main section.z-10[aria-label]')].map((e) => { const b = e.getBoundingClientRect(); return { t: e.getAttribute('aria-label'), x: b.left, y: b.top, r: b.right, b: b.bottom }; });
      let overlaps = 0;
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], c = boxes[j];
        if (a.x < c.r - 1 && c.x < a.r - 1 && a.y < c.b - 1 && c.y < a.b - 1) overlaps++;
      }
      return { widgets: boxes.length, overlaps, horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1, widest: Math.round(Math.max(...boxes.map((x) => x.r))) };
    });
    out.nfr07.push({ width: w, ...r });
  }
  // NFR-03: what a person has to do to add a soft deadline on the task page.
  const jon = await L.login(b, 'jon');
  const platform = (await L.api(jon.page, '/api/projects')).body.find((x) => x.name === 'ProjectForge Platform');
  const me = (await L.api(staff.page, '/api/auth/me')).body.id;
  const task = (await L.api(jon.page, `/api/projects/${platform.id}/tasks`, 'POST', { title: 'NFR-03 form check', assignee_id: me, due_date: L.futureIso(10) })).body;
  await staff.page.setViewportSize({ width: 1440, height: 900 });
  await staff.page.goto(`${L.BASE}/tasks/${task.id}`); await staff.page.waitForSelector('[aria-label="New soft deadline title"]');
  out.nfr03 = await staff.page.evaluate(() => {
    const row = document.querySelector('[aria-label="New soft deadline title"]').closest('div.rounded-btn');
    const fields = [...row.querySelectorAll('input, [role=combobox]')].map((e) => e.getAttribute('aria-label'));
    const buttons = [...row.querySelectorAll('button')].map((e) => e.innerText.trim()).filter((t) => t && !/^(High|Medium|Low)$/.test(t));
    return { fields, buttons, hint: (row.innerText.match(/Pick a date[^\n]*/) || [''])[0] };
  });
  console.log(JSON.stringify(out, null, 1));
  fs.mkdirSync(L.RESULTS_DIR, { recursive: true });
  fs.writeFileSync(`${L.RESULTS_DIR}/nfr-ui-checks.json`, JSON.stringify(out, null, 1));
  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
