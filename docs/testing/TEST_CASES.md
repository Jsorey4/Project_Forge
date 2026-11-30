# ProjectForge test cases and results

This page lists **every test case and test script** in the project. Each functional test case has its input, expected result,
actual result and status (Pass/Fail), and every suite has the exact command to run it, so graders can check the results
themselves. The latest results were recorded on **2026-11-29** on Linux with Python 3.13.18, Node 22.23.4 and Chromium
(Playwright 1.63.0, Chrome 153).

## Summary

| Suite | What it checks | Command | Latest result |
| --- | --- | --- | --- |
| Functional test cases TC-01–TC-24 | One or more cases per use case, run in a real browser against the running app | `cd web && npm run e2e` | **24 / 24 Pass** |
| Backend API, security and database tests | Every requirement area through the API, security hardening, and the PostgreSQL Row Level Security policies | `cd backend && python -m pytest` | **42 passed** on SQLite (9 PostgreSQL-only tests skipped); **51 passed** on PostgreSQL 16 |
| Web unit tests | Pure rules in the web app (money math, widget overlap, validation, Markdown safety, retries) | `cd web && npm test` | **67 passed** |
| Non-functional measurements | Timings, overlap and layout checks for SE-NFR-03/04/07/08/10/12 | `cd web && npm run e2e:nfr` and `npm run e2e:nfr-ui` | See [Non-functional requirements](#non-functional-requirements) |
| Production build | TypeScript check and bundle | `cd web && npm run build` | Passes |

## How to run the tests

Set up the app first ([README, Setup](../../README.md#setup)): Python 3.13, Node.js 22, `pip install -r requirements.txt`
in `backend/`, and `npm install` in `web/`.

### Functional test cases (browser)

The cases sign in as the seeded demo accounts and change them on purpose (one account is locked and unlocked, one gets a new
password, one is removed from a project). **Start each run with a fresh demo database:**

1. Stop the backend and delete `backend/projectforge.db` (PowerShell: `Remove-Item backend\projectforge.db`). The backend
   recreates and reseeds it on the next start.
2. Terminal 1, the backend (demo mode is on by default outside production):
   ```bash
   cd backend && uvicorn app.main:app --port 8000
   ```
3. Terminal 2, the web app:
   ```bash
   cd web && npm run dev
   ```
4. Terminal 3, once per machine, the test browser:
   ```bash
   cd web && npx playwright install chromium
   ```
5. Terminal 3, the test cases:
   ```bash
   cd web && npm run e2e
   ```

A run takes about 5 minutes. The server allows 5 sign-ins per minute per address (UC-09), and the tests wait for it instead
of turning it off. Each case prints PASS or FAIL. The table is saved to `web/e2e/results/functional-results.md`, and the
command exits with code 1 if any case fails.

- To test the production build instead, run `npm run build` in `web/`, start only the backend, and set the address:
  `BASE=http://localhost:8000 npm run e2e` (PowerShell: `$env:BASE="http://localhost:8000"; npm run e2e`).
- TC-16 opens the exported workbook with the backend's Python (`backend/.venv`, which has `openpyxl`). If your virtual
  environment is somewhere else, set `PYTHON` to its Python.
- One area at a time: `node e2e/tc-09-12-accounts.cjs` (from `web/`, with the app running).

### Backend tests

```bash
cd backend && python -m pytest
```

To include the PostgreSQL-only tests (Row Level Security), point both variables at a PostgreSQL 16 server where a database
may be created:

```bash
TEST_DATABASE_URL=postgresql://user@host/db SUPABASE_TEST_DB_URL=postgresql://user@host/postgres python -m pytest
```

### Web unit tests

```bash
cd web && npm test
```

### Non-functional measurements

With the app running (any demo database):

```bash
cd web && npm run e2e:nfr
```

```bash
cd web && npm run e2e:nfr-ui
```

`npm run e2e:nfr` times each action 10 times and prints the median, maximum and minimum. `THROTTLE=1 npm run e2e:nfr` repeats
it on Chrome's simulated "Fast 3G" network. `PROFILE=fast3g-cold node e2e/nfr/dashboard-network.cjs` (or `fast3g-warm`,
`fast4g-cold`) times the dashboard on one network profile.

## Functional test cases (TC-01 to TC-24)

Each area owner has four cases. The six cases without a `*` are the samples on the presentation slide; the others were added
so that every use case has at least one case. "Checked by" says how the result was confirmed: in the browser, by the API
the page uses, or by sending the request straight to the server to prove the server refuses it on its own. The actual results
below are from the 2026-11-29 run of `npm run e2e`. The same 24 cases also passed on 2026-11-28, both on `main` and on `main`
with the open invitations/reminders and demo-inbox branches merged in.

| ID | Tester | Use case | Input | Expected result | Actual result | Status | Checked by | Script |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC-01 | Jon | UC-01 | Stage costs 0.10 + 0.20 | Total = $0.30 exactly | Page shows "Total $0.30"; server total 0.30 (Total) | Pass | browser (Cost page) + API check | [`tc-01-04-costs-hours.cjs`](../../web/e2e/tc-01-04-costs-hours.cjs) |
| TC-02* | Jon | UC-02 | Member opens Charts | Only their own hours shown | Report scope "self", 1 person row(s), 0 other people; page badge "Only your hours" shown | Pass | browser (Charts) + API check | [`tc-01-04-costs-hours.cjs`](../../web/e2e/tc-01-04-costs-hours.cjs) |
| TC-03* | Jon | UC-03 | Member sets estimated hours, then logs 1.5 actual hours | Estimate refused; 1.5 h logged | Estimate -> 403 "Only owners and managers can set estimated or assigned hours"; actual hours -> 200 | Pass | API (same calls as the Time page) | [`tc-01-04-costs-hours.cjs`](../../web/e2e/tc-01-04-costs-hours.cjs) |
| TC-04* | Jon | UC-04 | Timer: 3 s on, 3 s paused, 3 s on | ~6 s recorded, pause excluded | start 201, stop 200; 9 s wall clock, 3 s paused, 6 s recorded | Pass | API (same calls as the Time page timer) | [`tc-01-04-costs-hours.cjs`](../../web/e2e/tc-01-04-costs-hours.cjs) |
| TC-05 | Preethi | UC-05 | Soft deadline after due date | Error, nothing saved | Form: "Soft deadline must be earlier than the task's final due date."; server: 400 "Soft deadline must be earlier than the task's final due date."; saved 0 | Pass | browser (task page) + direct server request | [`tc-05-08-soft-deadlines.cjs`](../../web/e2e/tc-05-08-soft-deadlines.cjs) |
| TC-06* | Preethi | UC-06 | Edit soft deadline to after due date | Error, original date kept | Form: "Soft deadline must be earlier than the task's final due date."; server: 400 (returns the original); stored date unchanged: true | Pass | browser (edit row) + direct server request | [`tc-05-08-soft-deadlines.cjs`](../../web/e2e/tc-05-08-soft-deadlines.cjs) |
| TC-07* | Preethi | UC-05, UC-07 | Soft deadline 3 days before due, priority High | Saved and shown as High | Saved (priority high); row shows "Draft ready Dec 6, 12:00 PM High Upcoming" | Pass | browser (task page) + API check | [`tc-05-08-soft-deadlines.cjs`](../../web/e2e/tc-05-08-soft-deadlines.cjs) |
| TC-08* | Preethi | UC-07 | Mark soft deadline completed | Shown as completed, saved | Stored completed: true, state "completed"; title struck through | Pass | browser (task page) + API check | [`tc-05-08-soft-deadlines.cjs`](../../web/e2e/tc-05-08-soft-deadlines.cjs) |
| TC-09 | Tyler | UC-09 | 5 wrong passwords | Account locked | Wrong attempts answered 401, 401, 401, 401, 401; next sign-in with the right password -> 423 "Account locked" | Pass | browser (Log in page) | [`tc-09-12-accounts.cjs`](../../web/e2e/tc-09-12-accounts.cjs) |
| TC-10* | Tyler | UC-08 | Sign up with password "password" | Field error, no account created | Form stayed on Sign up with "Password needs: one uppercase letter, one number, one special character"; server: 422 (password); same username then registered fine (201), so none was created | Pass | browser (Sign up page) + direct server request | [`tc-09-12-accounts.cjs`](../../web/e2e/tc-09-12-accounts.cjs) |
| TC-11* | Tyler | UC-10 | Open unlock link from lockout email | Account unlocked, can sign in | Email received; page: "Your account is unlocked. You can sign in now."; sign-in afterwards succeeded | Pass | browser (unlock link from demo inbox, then Log in) | [`tc-09-12-accounts.cjs`](../../web/e2e/tc-09-12-accounts.cjs) |
| TC-12* | Tyler | UC-11 | Reset password for unknown, then known email | Same message for both; link resets once | Unknown: "If an account with that email exists, check your inbox for a"; known: identical message; new password works; reusing the link -> 400 | Pass | browser (Reset password page) + direct server request | [`tc-09-12-accounts.cjs`](../../web/e2e/tc-09-12-accounts.cjs) |
| TC-13 | Saaqib | UC-12 | Unknown project member | Member flagged | Dialog shows "Some usernames were not found" with "ghost_user_tc13" flagged (remove chip); project created: false | Pass | browser (New project dialog) + API check | [`tc-13-16-projects-exports.cjs`](../../web/e2e/tc-13-16-projects-exports.cjs) |
| TC-14* | Saaqib | UC-13 | Move a card earlier and change its color | Order and color kept next session | "CS 3354 Semester Deliverables" moved from position 2 to 1; color #0EA5E9 -> #6366F1 (picked #6366F1) in the new session | Pass | browser (Projects page), checked in a new session | [`tc-13-16-projects-exports.cjs`](../../web/e2e/tc-13-16-projects-exports.cjs) |
| TC-15* | Saaqib | UC-14 | Export project deadlines to iCal | .ics with one event per deadline | 200 text/calendar; 20 events for 20 deadlines (1 project + 13 task + 6 soft) | Pass | API (same call as the export dialog), as a member | [`tc-13-16-projects-exports.cjs`](../../web/e2e/tc-13-16-projects-exports.cjs) |
| TC-16* | Saaqib | UC-15 | Member exports project to Excel | .xlsx without financial sheets | 200; sheets: Tasks, Soft deadlines, Time entries; financial sheets: none; people in time entries: staff | Pass | API (same call as the export dialog), as a member; workbook opened | [`tc-13-16-projects-exports.cjs`](../../web/e2e/tc-13-16-projects-exports.cjs) |
| TC-17 | Myoram | UC-17 | Drop widget on another | Snaps back | "Task progress" dropped on "Projects": stored spot (8,0) -> (8,0); on screen moved back exactly; server answers an overlapping move with 409 | Pass | browser (mouse drag in Customize) + direct server request | [`tc-17-20-dashboard.cjs`](../../web/e2e/tc-17-20-dashboard.cjs) |
| TC-18* | Myoram | UC-17 | Drag widget to an empty spot | New position saved | "Task progress" (8,0) -> (8,6) after reload; free row was y=6 | Pass | browser (mouse drag in Customize), checked after reload | [`tc-17-20-dashboard.cjs`](../../web/e2e/tc-17-20-dashboard.cjs) |
| TC-19* | Myoram | UC-16 | Hide a widget, then Restore default | Default layout back | After Hide, "Upcoming deadlines" hidden: true; after Restore default: 5 visible widgets, exactly the default positions | Pass | browser (Customize: Hide, Restore default) | [`tc-17-20-dashboard.cjs`](../../web/e2e/tc-17-20-dashboard.cjs) |
| TC-20* | Myoram | UC-16 | Remove a widget, then add it back | Gone, then back on the dashboard | After Remove: gone; after Add widget: back at (4,3), on screen: true | Pass | browser (Customize: Remove, Add widget) | [`tc-17-20-dashboard.cjs`](../../web/e2e/tc-17-20-dashboard.cjs) |
| TC-21 | Aashwat | UC-21 | Comment with <script> | Script removed | Comment posted; bold text rendered; <script> on page: none; stored text: "**Looks good**  please check"; alert ran: false | Pass | browser (task page) + API check | [`tc-21-24-collaboration.cjs`](../../web/e2e/tc-21-24-collaboration.cjs) |
| TC-22* | Aashwat | UC-18 | Member then manager creates and assigns a task | Member denied; manager task appears at once | Member: no "New task" button (true), direct request 403 "Only owners and managers can create tasks"; manager: task created and assigned to staff, on the board after 236 ms | Pass | browser (Board as member and as manager) + direct server request | [`tc-21-24-collaboration.cjs`](../../web/e2e/tc-21-24-collaboration.cjs) |
| TC-23* | Aashwat | UC-20 | Demote the only owner | Blocked: project keeps an owner | UI: page says "Project must have at least one owner"; server: 400 "Project must have at least one owner"; Jon is still owner | Pass | browser (People page) + direct server request | [`tc-21-24-collaboration.cjs`](../../web/e2e/tc-21-24-collaboration.cjs) |
| TC-24* | Aashwat | UC-19 | Remove member who has an open task | Task reassigned; removed member loses access | Saaqib still a member: false; open task now assigned to staff; Saaqib opening the project -> 403 | Pass | browser (People: Remove with reassignment) + API checks | [`tc-21-24-collaboration.cjs`](../../web/e2e/tc-21-24-collaboration.cjs) |

## Non-functional requirements

Timings are the median of 10 runs on a local copy of the app (no internet round trip), so times on the deployed Pi will be a
little higher. "Fast 3G" and "Fast 4G" are Chrome's simulated slow networks (Fast 3G: 562.5 ms round trip, 1.44 Mbit/s).

| NFR | Requirement | Target | Measured | Status | How it was checked |
| --- | --- | --- | --- | --- | --- |
| SE-NFR-01 | Accurate money and percentages | Exact to the cent | 0.10 + 0.20 = 0.30 exactly | Pass | TC-01; [`test_se_nfr01_money_is_exact_decimal_with_half_up_rounding_uc01`](../../backend/tests/test_security_audit.py); [`costs/model.test.ts`](../../web/src/features/costs/model.test.ts) |
| SE-NFR-02 | Reports contain authorized data only | No restricted rows | Members get only their own hours (TC-02) and no financial sheets (TC-16); Cost answers 403 | Pass | TC-02, TC-16; `test_uc01_cost_access_and_subtotal_math_…`, `test_uc02_performance_report_role_scoping_…` |
| SE-NFR-03 | A simple interface for soft deadlines | Easy to use | One inline form on the task page: 4 fields (title, date, time, priority) and Add; mistakes are explained before saving | Pass (design check, not a user study) | `npm run e2e:nfr-ui`; TC-05, TC-06 |
| SE-NFR-04 | Save a deadline change | ≤ 5 s | 0.07 s (max 0.08 s); 0.82 s on Fast 3G | Pass | `npm run e2e:nfr` (2026-11-29; Fast 3G on 2026-11-28); `test_se_nfr04_retry_with_idempotency_key_never_duplicates` |
| SE-NFR-05 | Chrome, Edge, Firefox and Safari | All four | Chrome only | Partial | Only Chromium was available for automated runs; Edge, Firefox and Safari still need a manual pass |
| SE-NFR-06 | HTTPS for account and profile data | Encrypted | Plain HTTP is redirected to HTTPS (307), and responses carry HSTS (`max-age=63072000; includeSubDomains`) | Pass | Server started with `FORCE_HTTPS=true` as on the Pi (2026-11-28); `test_se_nfr06_https_transport_and_bearer_only_sessions_se_fr11` |
| SE-NFR-07 | Widgets never overlap | No overlap | 0 overlaps at 1440, 1024, 768 and 390 px wide; an overlapping move is refused (409) and snaps back | Pass | `npm run e2e:nfr-ui`; TC-17; `test_uc16_uc17_widget_aabb_collision_…` |
| SE-NFR-08 | Dashboard load | ≤ 3 s | 0.10 s with the production build (2026-11-28), 0.25 s with the dev server (2026-11-29); 1.1 s on Fast 4G (first visit); 1.3 s on Fast 3G (return visit); **5.0 s on Fast 3G first visit with an empty cache** | Pass, except a first visit on slow 3G | `npm run e2e:nfr`, `node e2e/nfr/dashboard-network.cjs` |
| SE-NFR-09 | 50+ members without slowdown | No slowdown | The number of database queries stays the same from 5 to 60 members; a 55-member project is created in one query | Pass | `test_se_nfr08_se_nfr09_query_count_is_constant_from_5_to_60_rows_…`, `test_uc12_uc14_uc15_project_and_exports_…` |
| SE-NFR-10 | Progress updates | ≤ 2 s | 0.02 s (max 0.03 s); 0.58 s on Fast 3G | Pass | `npm run e2e:nfr`; `test_se_nfr10_progress_broadcast_over_websocket_se_fr18` |
| SE-NFR-11 | Access checked on every request | All denied | Every refused request in TC-03, TC-22, TC-23 and TC-24 was refused by the server itself | Pass | TC-03, TC-22–TC-24; the `test_se_nfr11_…` tests |
| SE-NFR-12 | Notifications | ≤ 2 s | 0.05 s (max 0.07 s), from clicking Comment to the pop-up in the mentioned member's browser | Pass | `npm run e2e:nfr`; `test_uc18_uc20_uc21_tasks_last_owner_and_mentions_…`. Not measured on slow networks: Chrome's simulation does not slow the WebSocket that carries notifications |

## Test scripts

### Functional (browser), `web/e2e/`

| File | Contents |
| --- | --- |
| [`run-functional.cjs`](../../web/e2e/run-functional.cjs) | Runs all six files below in order and writes the results table (`npm run e2e`) |
| [`lib.cjs`](../../web/e2e/lib.cjs) | Signs in through the Log in page (including the 2FA step), calls the API as the web app does, records results |
| [`tc-01-04-costs-hours.cjs`](../../web/e2e/tc-01-04-costs-hours.cjs) | TC-01 to TC-04 (Jon) |
| [`tc-05-08-soft-deadlines.cjs`](../../web/e2e/tc-05-08-soft-deadlines.cjs) | TC-05 to TC-08 (Preethi) |
| [`tc-09-12-accounts.cjs`](../../web/e2e/tc-09-12-accounts.cjs) | TC-09 to TC-12 (Tyler) |
| [`tc-13-16-projects-exports.cjs`](../../web/e2e/tc-13-16-projects-exports.cjs) | TC-13 to TC-16 (Saaqib) |
| [`tc-17-20-dashboard.cjs`](../../web/e2e/tc-17-20-dashboard.cjs) | TC-17 to TC-20 (Myoram) |
| [`tc-21-24-collaboration.cjs`](../../web/e2e/tc-21-24-collaboration.cjs) | TC-21 to TC-24 (Aashwat) |
| [`nfr/timings.cjs`](../../web/e2e/nfr/timings.cjs) | SE-NFR-04, 08, 10, 12 timings (`npm run e2e:nfr`) |
| [`nfr/dashboard-network.cjs`](../../web/e2e/nfr/dashboard-network.cjs) | SE-NFR-08 on a named network profile |
| [`nfr/ui-checks.cjs`](../../web/e2e/nfr/ui-checks.cjs) | SE-NFR-07 overlap at four widths, SE-NFR-03 form check (`npm run e2e:nfr-ui`) |

### Backend, `backend/tests/` (pytest)

Every test name includes the requirement IDs it covers.

| File | Tests | Contents |
| --- | --- | --- |
| [`test_all_requirements.py`](../../backend/tests/test_all_requirements.py) | 19 | Each requirement area through the API: costs, reports, soft deadlines, accounts, projects, exports, dashboard, tasks, members, comments, notifications |
| [`test_security_audit.py`](../../backend/tests/test_security_audit.py) | 17 | Security hardening: tokens, lockout races, injection and formula-injection attempts, oversized bodies, cross-project ids, WebSocket sign-in |
| [`test_supabase_rls.py`](../../backend/tests/test_supabase_rls.py) | 9 | The database itself: Row Level Security and guard triggers, attacked directly as a client role (PostgreSQL only) |
| [`test_calendar_providers.py`](../../backend/tests/test_calendar_providers.py) | 5 | Google Calendar and Outlook export with simulated provider responses |

### Web unit tests, `web/src/` (Vitest)

[`components/selectModel.test.ts`](../../web/src/components/selectModel.test.ts),
[`features/auth/validation.test.ts`](../../web/src/features/auth/validation.test.ts),
[`features/calendar/model.test.ts`](../../web/src/features/calendar/model.test.ts),
[`features/collaboration/markdown.test.ts`](../../web/src/features/collaboration/markdown.test.ts),
[`features/costs/model.test.ts`](../../web/src/features/costs/model.test.ts),
[`features/dashboard/model.test.ts`](../../web/src/features/dashboard/model.test.ts),
[`features/export/exportController.test.ts`](../../web/src/features/export/exportController.test.ts),
[`features/members/model.test.ts`](../../web/src/features/members/model.test.ts),
[`features/soft-deadlines/validation.test.ts`](../../web/src/features/soft-deadlines/validation.test.ts),
[`features/tasks/model.test.ts`](../../web/src/features/tasks/model.test.ts),
[`features/tasks/validation.test.ts`](../../web/src/features/tasks/validation.test.ts),
[`services/apiClient.test.ts`](../../web/src/services/apiClient.test.ts),
[`services/realtimeClient.test.ts`](../../web/src/services/realtimeClient.test.ts).
