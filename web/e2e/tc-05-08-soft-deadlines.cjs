/**
 * @author Preethi Seereddy (area owner); test script: Aashwat Singh
 * @description TC-05 to TC-08 (soft deadlines): a date after the final due date is refused on create and on edit, a High-priority soft
 *   deadline is saved and shown, and completing one is stored and shown.
 * @traces UC-05, UC-06, UC-07, SE-FR-06 to SE-FR-10, SE-NFR-03
 */
const L = require('./lib.cjs');
const ymd = (d) => d.toISOString().slice(0, 10);
(async () => {
  const b = await L.launch();
  const jon = await L.login(b, 'jon');
  const staff = await L.login(b, 'staff');
  const platform = (await L.api(jon.page, '/api/projects')).body.find((p) => p.name === 'ProjectForge Platform');
  const staffId = (await L.api(staff.page, '/api/auth/me')).body.id;
  // Set-up: a task assigned to the member, final due date 10 days from now at 17:00 UTC.
  const due = new Date(Date.now() + 10 * 864e5); due.setUTCHours(17, 0, 0, 0);
  const task = (await L.api(jon.page, `/api/projects/${platform.id}/tasks`, 'POST', { title: 'TC soft deadlines', assignee_id: staffId, due_date: due.toISOString() })).body;
  const list = async () => (await L.api(staff.page, `/api/tasks/${task.id}/soft-deadlines`)).body;
  const p = staff.page;
  await p.goto(`${L.BASE}/tasks/${task.id}`);
  await p.waitForSelector('[aria-label="New soft deadline title"]');
  const fillNew = async (title, date, time) => {
    await p.fill('[aria-label="New soft deadline title"]', title);
    await p.fill('[aria-label="New soft deadline date"]', date);
    await p.fill('[aria-label="New soft deadline time"]', time);
  };

  // TC-05 (UC-05): soft deadline AFTER the final due date -> error, nothing saved (form and server).
  const before = (await list()).length;
  await fillNew('Too late checkpoint', ymd(new Date(due.getTime() + 2 * 864e5)), '12:00');
  await p.click('button:has-text("Add")');
  const msg = await p.locator('[role="alert"]').first().innerText().catch(() => '(no message)');
  const direct = await L.api(p, `/api/tasks/${task.id}/soft-deadlines`, 'POST', { title: 'Too late (direct)', due_at: new Date(due.getTime() + 864e5).toISOString(), priority: 'medium' });
  const after = (await list()).length;
  L.record({ id: 'TC-05', tester: 'Preethi', uc: 'UC-05', method: 'browser (task page) + direct server request', input: 'Soft deadline after due date', expected: 'Error, nothing saved',
    actual: `Form: "${msg.trim()}"; server: ${direct.status} "${direct.body && direct.body.detail}"; saved ${after - before}`, pass: /earlier|before/i.test(msg) && direct.status === 400 && after === before });

  // TC-07 (UC-05, UC-07): High-priority soft deadline 3 days before the due date -> saved and shown as High.
  await fillNew('Draft ready', ymd(new Date(due.getTime() - 3 * 864e5)), '12:00');
  await p.click('[aria-label="New soft deadline priority"]'); await p.click('[role=option]:has-text("High")');
  await p.click('button:has-text("Add")');
  await p.waitForSelector('p:has-text("Draft ready")', { timeout: 8000 }).catch(() => {});
  const row = p.locator('li', { has: p.locator('p:has-text("Draft ready")') }).first();
  const rowText = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ');
  const saved = (await list()).find((s) => s.title === 'Draft ready');
  L.record({ id: 'TC-07', tester: 'Preethi', uc: 'UC-05, UC-07', method: 'browser (task page) + API check', input: 'Soft deadline 3 days before due, priority High', expected: 'Saved and shown as High',
    actual: saved ? `Saved (priority ${saved.priority}); row shows "${rowText.slice(0, 80)}"` : 'Not saved', pass: !!saved && saved.priority === 'high' && /High/.test(rowText) });

  // TC-06 (UC-06): edit that soft deadline to a date after the due date -> error, original value kept.
  await p.click('[aria-label="Edit Draft ready"]');
  await p.fill('[aria-label="Edit soft deadline date"]', ymd(new Date(due.getTime() + 864e5)));
  await p.click('button:has-text("Save")');
  await p.waitForTimeout(800);
  const editMsg = await p.locator('[role="alert"]').first().innerText().catch(() => '(no message)');
  const put = await L.api(p, `/api/soft-deadlines/${saved.id}`, 'PUT', { due_at: new Date(due.getTime() + 864e5).toISOString() });
  const kept = (await list()).find((s) => s.id === saved.id);
  L.record({ id: 'TC-06', tester: 'Preethi', uc: 'UC-06', method: 'browser (edit row) + direct server request', input: 'Edit soft deadline to after due date', expected: 'Error, original date kept',
    actual: `Form: "${editMsg.trim()}"; server: ${put.status}${put.body && put.body.original ? ' (returns the original)' : ''}; stored date unchanged: ${kept.due_at === saved.due_at}`, pass: /earlier|before/i.test(editMsg) && put.status === 400 && kept.due_at === saved.due_at });
  await p.goto(`${L.BASE}/tasks/${task.id}`); await p.waitForSelector('p:has-text("Draft ready")');

  // TC-08 (UC-07): tick the soft deadline as completed -> shown completed and stored.
  await p.locator('label', { has: p.locator('[aria-label="Mark Draft ready complete"]') }).click();
  await p.waitForTimeout(800);
  const cls = await p.locator('p:has-text("Draft ready")').first().getAttribute('class');
  const done = (await list()).find((s) => s.id === saved.id);
  L.record({ id: 'TC-08', tester: 'Preethi', uc: 'UC-07', method: 'browser (task page) + API check', input: 'Mark soft deadline completed', expected: 'Shown as completed, saved',
    actual: `Stored completed: ${done.is_completed}, state "${done.state}"; title ${/line-through/.test(cls || '') ? 'struck through' : 'not struck through'}`, pass: done.is_completed === true && /line-through/.test(cls || '') });

  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
