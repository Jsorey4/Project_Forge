/**
 * @author Jon Sorey (area owner); test script: Aashwat Singh
 * @description TC-01 to TC-04 (budgets, costs and hours): stage-cost total to the cent, a member sees only their own hours, a member cannot set
 *   estimates but can log actual hours, and the timer leaves paused time out.
 * @traces UC-01, UC-02, UC-03, UC-04, SE-FR-01, SE-FR-04, SE-FR-05, SE-NFR-01, SE-NFR-02
 */
const L = require('./lib.cjs');
(async () => {
  const b = await L.launch();
  const jon = await L.login(b, 'jon');
  const staff = await L.login(b, 'staff');
  const projects = (await L.api(jon.page, '/api/projects')).body;
  const platform = projects.find((p) => p.name === 'ProjectForge Platform');
  const staffId = (await L.api(staff.page, '/api/auth/me')).body.id;

  // TC-01 (UC-01): stage costs 0.10 + 0.20 entered on the Cost page -> total 0.30 exactly.
  const proj = (await L.api(jon.page, '/api/projects', 'POST', { name: 'TC-01 money math', status: 'active', project_type: 'work', deadline: L.futureIso(30) })).body;
  await jon.page.goto(`${L.BASE}/costs?project=${proj.id}`);
  await jon.page.waitForSelector('[aria-label="New stage name"]');
  for (const [name, amount] of [['Design', '0.10'], ['Build', '0.20']]) {
    await jon.page.fill('[aria-label="New stage name"]', name);
    await jon.page.fill('[aria-label="New stage cost"]', amount);
    await jon.page.click('button:has-text("Add stage")');
    await jon.page.waitForSelector(`td:has-text("${name}")`);
  }
  await jon.page.waitForTimeout(600);
  const foot = (await jon.page.locator('tfoot tr').first().innerText()).replace(/\s+/g, ' ').trim();
  const costs = (await L.api(jon.page, `/api/projects/${proj.id}/costs`)).body;
  L.record({ id: 'TC-01', tester: 'Jon', uc: 'UC-01', method: 'browser (Cost page) + API check', input: 'Stage costs 0.10 + 0.20', expected: 'Total = $0.30 exactly',
    actual: `Page shows "${foot}"; server total ${costs.stage_cost_sum} (${costs.sum_label})`, pass: costs.stage_cost_sum === '0.30' && costs.sum_label === 'Total' && /Total.*\$0\.30/.test(foot) });

  // TC-02 (UC-02): a member's performance report contains only their own hours.
  await staff.page.goto(`${L.BASE}/performance?project=${platform.id}`);
  await staff.page.waitForSelector('text=/Only your/i', { timeout: 10000 }).catch(() => {});
  const badge = await staff.page.locator('text=/Only your/i').count();
  const rep = (await L.api(staff.page, `/api/projects/${platform.id}/reports/performance`)).body;
  const others = rep.members.filter((m) => m.user_id !== staffId).length;
  L.record({ id: 'TC-02', tester: 'Jon', uc: 'UC-02', method: 'browser (Charts) + API check', input: 'Member opens Charts', expected: 'Only their own hours shown',
    actual: `Report scope "${rep.scope}", ${rep.members.length} person row(s), ${others} other people; page badge "Only your hours" ${badge ? 'shown' : 'missing'}`, pass: rep.scope === 'self' && others === 0 && badge > 0 });

  // TC-03 (UC-03): member logs own actual hours; setting estimated hours is refused.
  const tasks = (await L.api(staff.page, `/api/projects/${platform.id}/tasks`)).body;
  const own = tasks.find((t) => t.assignee_id === staffId && t.status !== 'done');
  const est = await L.api(staff.page, `/api/projects/${platform.id}/tasks/${own.id}/hours`, 'POST', { estimated_hours: '5' });
  const act = await L.api(staff.page, `/api/projects/${platform.id}/tasks/${own.id}/hours`, 'POST', { actual_hours: '1.5' });
  L.record({ id: 'TC-03', tester: 'Jon', uc: 'UC-03', method: 'API (same calls as the Time page)', input: 'Member sets estimated hours, then logs 1.5 actual hours', expected: 'Estimate refused; 1.5 h logged',
    actual: `Estimate -> ${est.status} "${est.body && est.body.detail}"; actual hours -> ${act.status}`, pass: est.status === 403 && act.status < 300 });

  // TC-04 (UC-04): timer run 3 s, pause 3 s, run 3 s -> about 6 s recorded, pause excluded.
  const t0 = Date.now();
  const start = await L.api(staff.page, '/api/time-entries/timer/start', 'POST', { task_id: own.id });
  await staff.page.waitForTimeout(3000); await L.api(staff.page, '/api/time-entries/timer/pause', 'POST', {});
  await staff.page.waitForTimeout(3000); await L.api(staff.page, '/api/time-entries/timer/resume', 'POST', {});
  await staff.page.waitForTimeout(3000);
  const stop = await L.api(staff.page, '/api/time-entries/timer/stop', 'POST', {});
  const wall = Math.round((Date.now() - t0) / 1000);
  const e = stop.body || {};
  L.record({ id: 'TC-04', tester: 'Jon', uc: 'UC-04', method: 'API (same calls as the Time page timer)', input: 'Timer: 3 s on, 3 s paused, 3 s on', expected: '~6 s recorded, pause excluded',
    actual: `start ${start.status}, stop ${stop.status}; ${wall} s wall clock, ${e.paused_seconds} s paused, ${e.elapsed_seconds} s recorded`, pass: start.status < 300 && stop.status < 300 && e.elapsed_seconds >= 5 && e.elapsed_seconds <= 7 && e.paused_seconds >= 2 && e.paused_seconds <= 4 });

  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
