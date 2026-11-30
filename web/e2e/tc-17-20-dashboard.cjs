/**
 * @author Myoram Langwang (area owner); test script: Aashwat Singh
 * @description TC-17 to TC-20 (dashboard): a widget dropped on another snaps back, a move to a free spot is saved, Hide then Restore default
 *   brings the default layout back, and a removed widget can be added again. Uses real mouse drags in Customize mode.
 * @traces UC-16, UC-17, SE-FR-21 to SE-FR-25, SE-NFR-07
 */
const L = require('./lib.cjs');
(async () => {
  const b = await L.launch();
  const u = await L.login(b, 'staff'); const p = u.page;
  const widgets = async () => (await L.api(p, '/api/dashboard/widgets')).body.widgets;
  const byType = async (t) => (await widgets()).find((w) => w.widget_type === t);
  p.on('dialog', (d) => d.accept());
  const customize = async () => { await p.goto(`${L.BASE}/dashboard`); await p.waitForSelector('button:has-text("Customize")'); await p.click('button:has-text("Customize")'); await p.waitForSelector('[aria-label^="Move "]'); };
  const drag = async (title, dx, dy) => {
    const h = await p.locator(`[aria-label^="Move ${title}"]`).boundingBox();
    const sx = h.x + h.width / 2, sy = h.y + h.height / 2;
    await p.mouse.move(sx, sy); await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(sx + (dx * i) / 12, sy + (dy * i) / 12);
    await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(1200);
  };
  const box = async (title) => p.locator(`[aria-label="${title}"]`).first().boundingBox();

  // TC-17 (UC-17): drop "Task progress" on top of "Projects" -> refused, snaps back to where it was.
  await customize();
  const tp = await byType('task_progress'), pr = await byType('project_progress');
  const b0 = await box(tp.title), target = await box(pr.title);
  await drag(tp.title, target.x + 30 - b0.x, target.y + 30 - b0.y);
  const tpAfter = await byType('task_progress'), b1 = await box(tp.title);
  const direct = await L.api(p, `/api/dashboard/widgets/${tp.id}/position`, 'PUT', { grid_x: pr.grid_x, grid_y: pr.grid_y });
  L.record({ id: 'TC-17', tester: 'Myoram', uc: 'UC-17', method: 'browser (mouse drag in Customize) + direct server request', input: 'Drop widget on another', expected: 'Snaps back',
    actual: `"${tp.title}" dropped on "${pr.title}": stored spot (${tp.grid_x},${tp.grid_y}) -> (${tpAfter.grid_x},${tpAfter.grid_y}); on screen moved back ${Math.abs(b1.x - b0.x) < 3 && Math.abs(b1.y - b0.y) < 3 ? 'exactly' : `by ${Math.round(b1.x - b0.x)},${Math.round(b1.y - b0.y)} px`}; server answers an overlapping move with ${direct.status}`,
    pass: tpAfter.grid_x === tp.grid_x && tpAfter.grid_y === tp.grid_y && Math.abs(b1.x - b0.x) < 3 && Math.abs(b1.y - b0.y) < 3 && direct.status === 409 });

  // TC-18 (UC-17): drag "Task progress" to the free row under every widget -> saved, still there after reload.
  const all = (await widgets()).filter((w) => !w.is_hidden);
  const bottom = Math.max(...all.map((w) => w.grid_y + w.height));
  const rows = bottom - tp.grid_y;
  await drag(tp.title, 0, rows * (72 + 24) + 10);
  await p.reload(); await p.waitForSelector(`[aria-label="${tp.title}"]`);
  const moved = await byType('task_progress');
  L.record({ id: 'TC-18', tester: 'Myoram', uc: 'UC-17', method: 'browser (mouse drag in Customize), checked after reload', input: 'Drag widget to an empty spot', expected: 'New position saved',
    actual: `"${tp.title}" (${tp.grid_x},${tp.grid_y}) -> (${moved.grid_x},${moved.grid_y}) after reload; free row was y=${bottom}`, pass: moved.grid_y === bottom && moved.grid_x === tp.grid_x });

  // TC-19 (UC-16): hide "Upcoming deadlines", then Restore default -> the default layout is back.
  await customize();
  const ud = await byType('upcoming_deadlines');
  await p.click(`[aria-label="Hide ${ud.title}"]`); await p.waitForTimeout(800);
  const hidden = (await byType('upcoming_deadlines')).is_hidden;
  await p.click('button:has-text("Restore default")'); await p.waitForTimeout(1200);
  const after = (await widgets());
  const layout = after.filter((w) => !w.is_hidden).map((w) => `${w.widget_type}@${w.grid_x},${w.grid_y}`).sort().join(' ');
  const expected = ['upcoming_deadlines@0,0', 'task_progress@8,0', 'project_progress@0,3', 'time_summary@4,3', 'budget_overview@8,3'].sort().join(' ');
  L.record({ id: 'TC-19', tester: 'Myoram', uc: 'UC-16', method: 'browser (Customize: Hide, Restore default)', input: 'Hide a widget, then Restore default', expected: 'Default layout back',
    actual: `After Hide, "${ud.title}" hidden: ${hidden}; after Restore default: ${after.filter((w) => !w.is_hidden).length} visible widgets, ${layout === expected ? 'exactly the default positions' : 'layout ' + layout}`, pass: hidden === true && layout === expected });

  // TC-20 (UC-16): remove "Time tracked", then add it back from "Add widget".
  await customize();
  const ts = await byType('time_summary');
  await p.click(`[aria-label="Remove ${ts.title}"]`); await p.waitForTimeout(800);
  const gone = !(await byType('time_summary'));
  await p.click('button:has-text("Add widget")'); await p.click(`button:has-text("${ts.title}")`); await p.waitForTimeout(1000);
  const back = await byType('time_summary');
  const onScreen = await p.locator(`[aria-label="${ts.title}"]`).count();
  L.record({ id: 'TC-20', tester: 'Myoram', uc: 'UC-16', method: 'browser (Customize: Remove, Add widget)', input: 'Remove a widget, then add it back', expected: 'Gone, then back on the dashboard',
    actual: `After Remove: ${gone ? 'gone' : 'still there'}; after Add widget: ${back && !back.is_hidden ? `back at (${back.grid_x},${back.grid_y})` : 'missing'}, on screen: ${onScreen > 0}`, pass: gone && !!back && !back.is_hidden && onScreen > 0 });

  L.done(); await b.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
