/**
 * @author Saaqib Shaik (area owner); test script: Aashwat Singh
 * @description TC-13 to TC-16 (projects and exports): an unknown member is flagged on New project, card order and color survive a new
 *   session, the iCal export has one event per deadline, and a member's Excel export has no financial sheets.
 * @traces UC-12, UC-13, UC-14, UC-15, SE-FR-16, SE-FR-17, SE-FR-19, SE-FR-20, SE-NFR-02
 */
const L = require('./lib.cjs');
const fs = require('fs');
const { execFileSync } = require('child_process');
const PY = L.python();
const localDt = (days) => { const d = new Date(Date.now() + days * 864e5); return d.toISOString().slice(0, 16); };
(async () => {
  const b = await L.launch();
  const jon = await L.login(b, 'jon');
  const staff = await L.login(b, 'staff');
  const platform = (await L.api(jon.page, '/api/projects')).body.find((p) => p.name === 'ProjectForge Platform');

  // TC-13 (UC-12): an unknown member in "New project" is flagged and the project is not created.
  const p = jon.page;
  await p.goto(`${L.BASE}/projects`); await p.click('button:has-text("New project")');
  await p.fill('#p-name', 'TC-13 project'); await p.fill('#p-deadline', localDt(30));
  await p.fill('#p-members', 'staff, ghost_user_tc13');
  await p.click('button:has-text("Create project")'); await p.waitForTimeout(1200);
  const warn = (await p.locator('text=/not found/i').first().innerText().catch(() => '')).trim();
  const chip = await p.locator('button:has-text("ghost_user_tc13")').count();
  const created = (await L.api(p, '/api/projects')).body.some((x) => x.name === 'TC-13 project');
  L.record({ id: 'TC-13', tester: 'Saaqib', uc: 'UC-12', method: 'browser (New project dialog) + API check', input: 'Unknown project member', expected: 'Member flagged',
    actual: `Dialog shows "${warn}" with "ghost_user_tc13" ${chip ? 'flagged (remove chip)' : 'not flagged'}; project created: ${created}`, pass: /not found/i.test(warn) && chip > 0 && !created });
  await p.keyboard.press('Escape');

  // TC-14 (UC-13): move a card earlier and recolor it -> kept in a brand-new session.
  await p.goto(`${L.BASE}/projects`); await p.waitForSelector('article[aria-label]');
  const names = async (page) => page.$$eval('article[aria-label]', (els) => els.map((e) => e.getAttribute('aria-label')));
  const order0 = await names(p);
  const target = order0[1];
  const card = p.locator(`article[aria-label="${target}"]`);
  await card.hover(); await card.locator('[aria-label="Move card earlier"]').click(); await p.waitForTimeout(800);
  await card.hover(); await card.locator('[aria-label="Change card color"]').click();
  const swatches = card.locator('[role=radiogroup][aria-label="Card color"] [aria-label^="Color #"]');
  const before = (await L.api(p, '/api/projects')).body.find((x) => x.name === target).card_color;
  let pick = null;
  for (let i = 0; i < await swatches.count(); i++) { const hex = (await swatches.nth(i).getAttribute('aria-label')).replace('Color ', ''); if (hex.toUpperCase() !== before.toUpperCase()) { pick = hex; await swatches.nth(i).click(); break; } }
  await p.waitForTimeout(800);
  const fresh = await L.login(b, 'jon');                        // a new browser session = "future session"
  await fresh.page.goto(`${L.BASE}/projects`); await fresh.page.waitForSelector('article[aria-label]');
  const order1 = await names(fresh.page);
  const color1 = (await L.api(fresh.page, '/api/projects')).body.find((x) => x.name === target).card_color;
  L.record({ id: 'TC-14', tester: 'Saaqib', uc: 'UC-13', method: 'browser (Projects page), checked in a new session', input: 'Move a card earlier and change its color', expected: 'Order and color kept next session',
    actual: `"${target}" moved from position 2 to ${order1.indexOf(target) + 1}; color ${before} -> ${color1} (picked ${pick}) in the new session`, pass: order1.indexOf(target) === 0 && !!pick && color1.toUpperCase() === pick.toUpperCase() });

  // TC-15 (UC-14): iCal export -> one calendar event per visible deadline.
  const tasks = (await L.api(staff.page, `/api/projects/${platform.id}/tasks`)).body.filter((t) => t.due_date);
  const softs = (await L.api(staff.page, `/api/projects/${platform.id}/soft-deadlines`)).body;
  const ics = await staff.page.evaluate(async (pid) => {
    const r = await fetch(`/api/projects/${pid}/export/calendar`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('pf_token')}` }, body: JSON.stringify({ target: 'ical' }) });
    return { status: r.status, type: r.headers.get('content-type'), count: r.headers.get('x-export-count'), text: await r.text() };
  }, platform.id);
  const events = (ics.text.match(/BEGIN:VEVENT/g) || []).length;
  const expectedEvents = 1 + tasks.length + softs.length;
  L.record({ id: 'TC-15', tester: 'Saaqib', uc: 'UC-14', method: 'API (same call as the export dialog), as a member', input: 'Export project deadlines to iCal', expected: '.ics with one event per deadline',
    actual: `${ics.status} ${String(ics.type).split(';')[0]}; ${events} events for ${expectedEvents} deadlines (1 project + ${tasks.length} task + ${softs.length} soft)`, pass: ics.status === 200 && /text\/calendar/.test(ics.type) && events === expectedEvents && /^BEGIN:VCALENDAR/.test(ics.text) });

  // TC-16 (UC-15): a member's Excel export has no financial sheets and only their own hours.
  const x = await staff.page.evaluate(async (pid) => {
    const r = await fetch(`/api/projects/${pid}/export/spreadsheet`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('pf_token')}` }, body: JSON.stringify({ target: 'excel' }) });
    const buf = new Uint8Array(await r.arrayBuffer()); let s = ''; for (const c of buf) s += String.fromCharCode(c);
    return { status: r.status, b64: btoa(s) };
  }, platform.id);
  fs.mkdirSync(L.RESULTS_DIR, { recursive: true }); const file = `${L.RESULTS_DIR}/tc16-member-export.xlsx`; fs.writeFileSync(file, Buffer.from(x.b64, 'base64'));
  const info = JSON.parse(execFileSync(PY, ['-I', '-c', `
import json, sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1])
users = set()
if "Time entries" in wb.sheetnames:
    ws = wb["Time entries"]; head = [c.value for c in ws[1]]
    col = next((i for i, h in enumerate(head) if h and str(h).lower() in ("person", "user", "username")), None)
    if col is not None: users = {r[col] for r in ws.iter_rows(min_row=2, values_only=True)}
print(json.dumps({"sheets": wb.sheetnames, "users": sorted(u for u in users if u)}))`, file]).toString());
  const financial = info.sheets.filter((s) => /budget|stage|expense/i.test(s));
  L.record({ id: 'TC-16', tester: 'Saaqib', uc: 'UC-15', method: 'API (same call as the export dialog), as a member; workbook opened', input: 'Member exports project to Excel', expected: '.xlsx without financial sheets',
    actual: `${x.status}; sheets: ${info.sheets.join(', ')}; financial sheets: ${financial.length ? financial.join(', ') : 'none'}; people in time entries: ${info.users.join(', ') || 'none'}`, pass: x.status === 200 && financial.length === 0 && info.users.length > 0 && info.users.every((u) => u === 'staff') });

  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
