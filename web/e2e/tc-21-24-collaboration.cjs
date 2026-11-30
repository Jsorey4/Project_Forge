/**
 * @author Aashwat Singh
 * @description TC-21 to TC-24 (tasks and collaboration): a <script> in a comment is removed, only managers create and assign tasks, the
 *   only owner cannot be demoted, and removing a member hands their open task to someone else.
 * @traces UC-18, UC-19, UC-20, UC-21, SE-FR-26, SE-FR-28, SE-FR-30, SE-NFR-11
 */
const L = require('./lib.cjs');
const localDt = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 16);
(async () => {
  const b = await L.launch();
  const jon = await L.login(b, 'jon');
  const staff = await L.login(b, 'staff');
  const platform = (await L.api(jon.page, '/api/projects')).body.find((x) => x.name === 'ProjectForge Platform');
  const members = (await L.api(jon.page, `/api/projects/${platform.id}/members`)).body;
  const idOf = (u) => members.find((m) => m.username === u).user_id;

  // TC-21 (UC-21): comment containing <script> -> posted, Markdown rendered, script removed, nothing runs.
  const p = jon.page;
  const task = (await L.api(p, `/api/projects/${platform.id}/tasks`)).body[0];
  let alerted = false; p.on('dialog', (d) => { alerted = true; d.dismiss(); });
  await p.goto(`${L.BASE}/tasks/${task.id}`); await p.waitForSelector('[aria-label="Comment"]');
  await p.fill('[aria-label="Comment"]', '**Looks good** <script>alert("xss")</script> please check');
  await p.click('button.btn-primary:has-text("Comment")');
  await p.waitForSelector('strong:has-text("Looks good")', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(800);
  const bold = await p.locator('strong:has-text("Looks good")').count();
  const html = await p.locator('main').innerHTML();
  const stored = (await L.api(p, `/api/tasks/${task.id}/comments`)).body.find((c) => /Looks good/.test(c.body));
  L.record({ id: 'TC-21', tester: 'Aashwat', uc: 'UC-21', method: 'browser (task page) + API check', input: 'Comment with <script>', expected: 'Script removed',
    actual: `Comment posted; bold text ${bold ? 'rendered' : 'missing'}; <script> on page: ${/<script/i.test(html) ? 'YES' : 'none'}; stored text: "${stored ? stored.body : '(not saved)'}"; alert ran: ${alerted}`,
    pass: bold > 0 && !/<script/i.test(html) && !!stored && !/<script/i.test(stored.body) && !alerted });

  // TC-22 (UC-18): a member cannot create tasks; a manager creates and assigns one and it appears at once.
  await staff.page.goto(`${L.BASE}/board?project=${platform.id}`); await staff.page.waitForTimeout(1500);
  const memberButton = await staff.page.locator('button:has-text("New task")').count();
  const memberTry = await L.api(staff.page, `/api/projects/${platform.id}/tasks`, 'POST', { title: 'Member task', due_date: L.futureIso(5) });
  const tyler = await L.login(b, 'tyler'); const t = tyler.page;
  await t.goto(`${L.BASE}/board?project=${platform.id}`); await t.click('button:has-text("New task")');
  await t.fill('#t-title', 'TC-22 new task'); await t.fill('#t-due', localDt(6));
  await t.click('#t-assignee'); await t.click('[role=option]:has-text("Staff Member")');
  const t0 = Date.now(); await t.click('button:has-text("Create task")');
  const shown = await t.waitForSelector('text=TC-22 new task', { timeout: 5000 }).then(() => Date.now() - t0).catch(() => null);
  const made = (await L.api(t, `/api/projects/${platform.id}/tasks`)).body.find((x) => x.title === 'TC-22 new task');
  L.record({ id: 'TC-22', tester: 'Aashwat', uc: 'UC-18', method: 'browser (Board as member and as manager) + direct server request', input: 'Member then manager creates and assigns a task', expected: 'Member denied; manager task appears at once',
    actual: `Member: no "New task" button (${memberButton === 0}), direct request ${memberTry.status} "${memberTry.body && memberTry.body.detail}"; manager: task created and assigned to ${made ? made.assignee && made.assignee.username || made.assignee_id === idOf('staff') && 'staff' : 'nobody'}, on the board after ${shown} ms`,
    pass: memberButton === 0 && memberTry.status === 403 && !!made && made.assignee_id === idOf('staff') && shown !== null });

  // TC-23 (UC-20): try to demote the only owner -> blocked, nothing changes.
  await p.goto(`${L.BASE}/people?project=${platform.id}`); await p.waitForSelector('article[aria-label]');
  const sel = p.locator('[role=combobox][aria-label="Role for Jon Sorey"]');
  let uiResult = 'no role control for the owner';
  if (await sel.count()) {
    if (await sel.isDisabled()) uiResult = 'role control locked';
    else { await sel.click(); await p.click('[role=option]:has-text("Manager")'); await p.waitForTimeout(1000);
      uiResult = `page says "${(await p.locator('text=/at least one owner/i').first().innerText().catch(() => '(no message)')).trim()}"`; }
  }
  const api = await L.api(p, `/api/projects/${platform.id}/members/${idOf('jon')}/role`, 'PATCH', { role: 'manager' });
  const stillOwner = (await L.api(p, `/api/projects/${platform.id}/members`)).body.find((m) => m.username === 'jon').role;
  L.record({ id: 'TC-23', tester: 'Aashwat', uc: 'UC-20', method: 'browser (People page) + direct server request', input: 'Demote the only owner', expected: 'Blocked: project keeps an owner',
    actual: `UI: ${uiResult}; server: ${api.status} "${api.body && api.body.detail}"; Jon is still ${stillOwner}`, pass: api.status === 400 && /at least one owner/i.test(api.body.detail) && stillOwner === 'owner' });

  // TC-24 (UC-19): remove a member who has an open task and hand the task to someone else.
  const open = (await L.api(p, `/api/projects/${platform.id}/tasks`, 'POST', { title: 'TC-24 open task', assignee_id: idOf('saaqib'), due_date: L.futureIso(8) })).body;
  await p.goto(`${L.BASE}/people?project=${platform.id}`); await p.waitForSelector('article[aria-label="Saaqib Shaik"]');
  await p.locator('article[aria-label="Saaqib Shaik"] button:has-text("Remove")').click();
  await p.click('#reassign-target'); await p.click('[role=option]:has-text("Staff Member")');
  await p.click('button:has-text("Remove member")'); await p.waitForTimeout(1200);
  const moved = (await L.api(p, `/api/tasks/${open.id}`)).body;
  const stillMember = (await L.api(p, `/api/projects/${platform.id}/members`)).body.some((m) => m.username === 'saaqib');
  const saaqib = await L.login(b, 'saaqib');
  const denied = (await L.api(saaqib.page, `/api/projects/${platform.id}`)).status;
  L.record({ id: 'TC-24', tester: 'Aashwat', uc: 'UC-19', method: 'browser (People: Remove with reassignment) + API checks', input: 'Remove member who has an open task', expected: 'Task reassigned; removed member loses access',
    actual: `Saaqib still a member: ${stillMember}; open task now assigned to ${moved.assignee_id === idOf('staff') ? 'staff' : moved.assignee_id}; Saaqib opening the project -> ${denied}`, pass: !stillMember && moved.assignee_id === idOf('staff') && denied === 403 });

  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
