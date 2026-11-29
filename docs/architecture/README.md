# Architecture: Physical View (updated November 2026)

![ProjectForge Physical View, updated](physical-view-2026-11.png)

| File | Use it for |
| --- | --- |
| [`physical-view-2026-11.png`](physical-view-2026-11.png) | Slides (3840 × 2160, 16:9) |
| [`physical-view-2026-11.svg`](physical-view-2026-11.svg) | Sharp at any size (documents, zoom) |
| [`physical-view-2026-11.drawio`](physical-view-2026-11.drawio) | Editing: open in [diagrams.net](https://app.diagrams.net) (File → Open from → Device), then export a new PNG |

This view replaces the **Physical View** in `docs/ProjectForge System Architecture.pdf` (Phase 3). It was checked against
`Dockerfile`, `docker-compose.yml`, `deploy/pi/update.sh`, `backend/app/main.py`, `backend/app/core/calendar_providers.py`,
[ADR 001](../decisions/001-hybrid-fastapi-supabase-architecture.md) and [ADR 006](../decisions/006-hosting-pi-cloudflare-tunnel.md).
The Logical View (class diagram) still describes the domain. The Development View still shows `supabase/functions/` and a
Supabase client in `web/src/services/`; read it with the changes below in mind.

## What changed since Phase 3, and why

| Phase 3 design | What runs now | Why |
| --- | --- | --- |
| Supabase services: Kong gateway, Auth (GoTrue), PostgREST, Realtime, Storage, Edge Functions | One **FastAPI** application server (`backend/`) does sign-in, permissions, REST, the `/ws` live updates and exports | The full-stack MVP was built on FastAPI; the team kept it on 2026-11-24 ([ADR 001](../decisions/001-hybrid-fastapi-supabase-architecture.md)) |
| PostgreSQL with Row Level Security | **Kept.** `supabase/migrations/` is still the schema; RLS and guard triggers are a second lock. FastAPI checks every request with `require_project_role()` | One database design, two independent checks |
| Web build hosted on **Vercel** | **Raspberry Pi 5** runs one Docker container that serves the API, `/ws` and the built web app from one origin | No cold starts during the graded demo (free hosts sleep); one URL, no cross-origin setup ([ADR 006](../decisions/006-hosting-pi-cloudflare-tunnel.md)) |
| Public traffic straight to cloud services | **Cloudflare** terminates TLS; a **Cloudflare Tunnel** (outbound from the Pi) carries it to `127.0.0.1:8000` | No router port opened, home IP never published, HTTPS everywhere (SE-NFR-06) |
| Exported `.xlsx` files in Storage behind signed links | FastAPI builds `.ics` and `.xlsx` files and returns them as **direct downloads** | Nothing is stored, so there is nothing to expire or leak |
| Database always hosted PostgreSQL | **SQLite** file on a Docker volume by default; Supabase PostgreSQL when `DATABASE_URL` is set | Zero-setup demos and tests; SQLite has no RLS, so real data belongs in PostgreSQL |
| GitHub Actions CI on every pull request | **Not set up yet**; tests are run by hand (see the README's Setup section) | Planned |
| SMTP email; Google Sheets via the Sheets API | **Not built yet.** An in-app development outbox stands in for email; Sheets has no API connection | Known gaps (README) |

## Components and where they run

| Component | Runtime environment | Code |
| --- | --- | --- |
| Web app (React 18, TypeScript, Tailwind) | The user's browser. Built by Vite into static files, which FastAPI serves | `web/` |
| API server (FastAPI on Uvicorn, Python 3.13) | Docker container `projectforge` (`python:3.13-slim`) on the Pi (Debian 12, arm64), published on `127.0.0.1:8000` | `backend/app/` |
| Live updates (one WebSocket at `/ws`) | Same process as the API | `backend/app/core/realtime.py`, `web/src/services/realtimeClient.ts` |
| Database (default) | SQLite file `/data/projectforge.db` on the `projectforge-data` Docker volume | `backend/app/core/database.py` |
| Database (optional) | PostgreSQL 16 on Supabase, reached with `DATABASE_URL` | `supabase/migrations/` |
| Public entrance | Cloudflare edge (TLS) plus Cloudflare Tunnel; `cloudflared` runs on the Pi as a systemd service | ADR 006 |
| Calendar export (UC-14) | Google OAuth 2.0 + Calendar API; Microsoft identity platform + Graph | `backend/app/core/calendar_providers.py` |
| Build | Docker multi-stage: Node 22 builds `web/dist`, Python 3.13 runs the API | `Dockerfile` |
| Deploy | `deploy/pi/update.sh` on the Pi | `deploy/pi/` |
| Admin access | Tailscale SSH only | ADR 006 |

Local development runs the same code without Docker: Uvicorn on port 8000, Vite on port 5173 (it forwards `/api` and `/ws`),
and a local SQLite file (README, Setup).

## How the frontend, backend and database work together: one request, end to end

UC-21, posting a comment that mentions `@staff`:

1. **Browser:** `CommentThread.tsx` calls `commentController.create()`, which uses `services/apiClient.ts` to send
   `POST /api/tasks/{id}/comments` with the `Authorization: Bearer` token, a 5-second timeout and an `Idempotency-Key`,
   so a retried save is never stored twice.
2. **Network:** Cloudflare (HTTPS) → Tunnel → `cloudflared` → `127.0.0.1:8000`.
3. **FastAPI:** the security middleware runs first (HTTPS, size limit, safe retries). Then `routers/collaboration.py`
   `create_comment()` runs `require_task_access()` (current membership and role, SE-NFR-11) and `sanitize_markdown()`
   (scripts and raw HTML removed), and keeps only mentions of project members.
4. **Database:** SQLAlchemy saves the comment and the notifications in one transaction (SQLite or PostgreSQL).
5. **Back to the browsers:** the author gets the saved comment in the HTTP response. `hub.publish()` pushes the
   notification over `/ws` to the mentioned member, whose `AppShell.tsx` shows a pop-up. That took about 0.05 s in local
   tests; the target is 2 s (SE-NFR-12).

## Deployment strategy

Updates use a **recreate** rollout (also called in-place or all-at-once). `deploy/pi/update.sh` fast-forwards to
`origin/main`, and `docker compose up -d --build` builds the new image and then replaces the single running container. The
site is briefly unavailable while the new container starts. Rollback means reverting the change on `main` and running the
script again.

Recreate fits one small host with one database file. **Blue/green** (start the new container beside the old one, then switch
the tunnel route) or **rolling/canary** (send part of the traffic to the new version first) would avoid the gap. They need a
second running copy, and SQLite cannot be shared safely between two copies, so they would first require PostgreSQL. When a
change raises `SQLITE_SCHEMA_VERSION`, the Pi rebuilds the demo database on start and keeps the old file as
`projectforge.db.bak-v<old version>`.
