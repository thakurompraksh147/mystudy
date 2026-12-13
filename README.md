# MyStudy

A personal, Udemy-style learning platform that runs locally. Point it at a
folder of course files, preview how they will be organised, import them, and
study videos, PDFs and supporting resources with automatic progress tracking.

Your files are **never moved or modified** — MyStudy only stores their paths
and your progress in SQLite.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19 + Vite 8 + Tailwind CSS 4 |
| Backend | Node.js + Express 5 |
| Database | SQLite (better-sqlite3, WAL mode) |
| PDF viewer | pdf.js |
| Desktop shell | Electron (optional) |

## Project layout

```
mystudy/
├── apps/
│   ├── backend/
│   │   ├── data/mystudy.db          # SQLite database
│   │   └── src/
│   │       ├── database/            # connection + SQL migrations
│   │       ├── routes/              # REST API
│   │       ├── services/            # progress calculations
│   │       └── server.js
│   ├── frontend/
│   │   └── src/
│   │       ├── components/          # PdfReader, ResourceViewer, ImportPanel…
│   │       └── App.jsx
│   └── desktop/                     # Electron shell
├── scripts/                         # DB + API smoke-test helpers
└── docs/PROGRESS.md                 # feature checklist and roadmap
```

## Getting started

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

- Frontend: http://localhost:5173
- Backend: http://localhost:3001/api/health

The Vite dev server proxies `/api` to the backend, so no CORS setup is needed.

The backend binds to `127.0.0.1` by default, so the API is only reachable from
this machine. The API has no authentication, so LAN exposure is opt-in: set
`MYSTUDY_HOST=0.0.0.0` (see `.env.example`) only when you deliberately want
other devices on your network to reach it.

### Other commands

```bash
npm run build        # production build of the frontend
npm run test:api     # 23-check API smoke test (backend must be running)
npm run desktop      # Electron app; starts backend + frontend automatically
npm run dev:desktop  # dev servers in a terminal + Electron shell
```

In production (`npm run build` + backend), Express serves
`apps/frontend/dist` on port 3001, so the whole app runs from a single URL.

## Features

### Courses and sections
- Create, rename, edit and delete courses
- Create, rename, reorder and delete sections
- Dark, Udemy-inspired interface

### Import
- Scan any folder on disk (non-destructive)
- Section-based preview: first subfolder = section, files grouped by type
- Choose which sections to import into a new or existing course
- Re-open recent scans from the Import tab

### Learning
- Stream videos with HTTP range requests, resume playback and auto-save
- Read PDFs with pdf.js, jump-to-page, zoom and auto-save page
- Open HTML, code and text resources, browse and preview ZIP contents
- Download any resource
- Mark videos/PDFs complete manually; videos complete automatically when they end

### Progress
- Dashboard with overall percentage, completed lessons and sections
- Per-course and per-section progress bars
- "Continue learning" card resuming the most recent unfinished lesson

### Focus mode
- Fullscreen focus timer with 15/25/45/60-minute presets or custom 1–180 minutes
- Optional session goal displayed in the floating timer panel
- **MyStudy content stays fully usable** while focus mode is active
- In the desktop app, the window enters kiosk mode and blocks app switching:
  Alt+Tab, Win key, Alt+F4, Alt+Esc, Ctrl+Esc and Ctrl+Shift+Esc are intercepted,
  the window stays always-on-top, and focus is reclaimed if anything slips through
- **ChatGPT** opens in a dedicated in-app window that is allowed during focus
- Session survives reloads/relaunches; the timer uses an absolute end time
- **End focus early** inside MyStudy unlocks the window at any time
- Browser mode still runs the timer but cannot block other applications

Limitations: Ctrl+Alt+Del is reserved by Windows and cannot be blocked, and a
second monitor is not covered by the kiosk window.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Backend + database health |
| GET/POST | `/api/courses` | List / create courses |
| PUT/DELETE | `/api/courses/:id` | Update / delete course |
| GET | `/api/courses/:id/progress` | Course progress |
| GET/POST | `/api/courses/:id/sections` | List / create sections |
| PUT/DELETE | `/api/sections/:id` | Rename / delete section |
| POST | `/api/sections/:id/move` | Reorder section (`up`/`down`) |
| GET | `/api/sections/:id/content` | Videos, PDFs, resources, completion |
| PUT | `/api/media/:id/complete` | Toggle completion |
| DELETE | `/api/sections/:id/media/:mediaId` | Remove media from section |
| DELETE | `/api/sections/:id/resources/:resourceId` | Remove resource |
| GET | `/api/media/:id/stream` | Video stream (range support) |
| GET | `/api/media/:id/pdf` | PDF stream |
| GET/PUT | `/api/media/:id/progress` | Video position |
| GET/PUT | `/api/media/:id/pdf-progress` | PDF page |
| GET | `/api/resources/:id/download` | Download resource |
| GET | `/api/resources/:id/view` | Preview text/HTML/image (ZIP: `?path=`) |
| GET | `/api/resources/:id/entries` | List ZIP contents |
| POST | `/api/import/scan` | Scan a folder |
| GET | `/api/import/jobs` | Recent scans |
| GET | `/api/import/jobs/:id/preview` | Section-based preview |
| POST | `/api/import/jobs/:id/import` | Import selected sections |
| GET | `/api/progress/overview` | Dashboard totals + continue learning |

## Database

Migrations run automatically on backend start and are tracked with
`PRAGMA user_version`. See `apps/backend/src/database/migrations/`.

1. `001_initial_schema.sql` — courses, sections, lessons, media, resources,
   progress, notes, study sessions, import jobs, settings
2. `002_section_based_resources.sql` — section-level media/resources and
   progress, with backfill from the lesson-based model
3. `003_completion_tracking.sql` — completion flags for section media

## Desktop

`apps/desktop` is an Electron shell. Launching it automatically:

1. Checks whether the backend (`:3001`) and Vite (`:5173`) are already running.
2. Starts whichever is missing, using the project's installed Node.js.
3. Shows a splash screen until both respond, then loads the app.
4. Stops any servers it started when the window closes.

A **MyStudy** shortcut on the Desktop launches the app; right-click it and
choose **Pin to taskbar** for one-click access. Running `npm run desktop`
does the same thing.

If servers are already running in a terminal, the app reuses them and leaves
them running when it closes.

Packaging note: a production installer must bundle the backend's
`node_modules` (including the native `better-sqlite3` binary built for
Electron). Use `electron-builder` after building the frontend, and verify the
native module loads under the packaged Electron runtime.

## Notes

- Data lives in `apps/backend/data/mystudy.db`. Back it up before experiments;
  the `backups/` folder contains older snapshots.
- If you run the backend from Windows while browsing from WSL, use Windows
  `curl`/browser or run the backend inside WSL so `localhost` is shared.
- `docs/PROGRESS.md` tracks what is done and what could come next.
