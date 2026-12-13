# MyStudy — Progress Tracker

_Last updated: 2026-12-12_

## Done ✅

### Foundation
- [x] npm workspaces monorepo (`frontend`, `backend`, `desktop`)
- [x] Express 5 backend with JSON API and central error responses
- [x] SQLite database with WAL, foreign keys and automatic migrations
- [x] Migration 001 — full initial schema
- [x] Migration 002 — section-based media/resources with backfill
- [x] Migration 003 — completion tracking (`completed`, `completed_at`)
- [x] Frontend production build served by Express
- [x] 23-check API smoke test (`npm run test:api`)

### Courses & sections
- [x] List and create courses
- [x] Edit course title/description/category
- [x] Delete course (cascade + orphan media cleanup)
- [x] List and create sections
- [x] Rename section
- [x] Reorder sections up/down
- [x] Delete section (cascade + orphan media cleanup)
- [x] Per-course progress endpoint

### Import
- [x] Recursive folder scanner (extension detection, ignores build folders)
- [x] Natural sorting and 5000-file safety limit
- [x] Section-based preview (first folder = section)
- [x] Import selected sections into a new or existing course
- [x] Recent scans list
- [x] Import UI: path → scan → preview → select → import
- [x] Deduplication of media/resources on re-import

### Learning
- [x] Video streaming with HTTP range / seeking
- [x] Resume video position and auto-save every 5 seconds
- [x] Previous/next video navigation, auto-advance on end
- [x] PDF rendering, page navigation, jump-to-page, zoom
- [x] PDF page auto-save and resume
- [x] Resource viewer: HTML iframe, code/text preview, images
- [x] ZIP browser with entry filter and text preview
- [x] Resource download endpoint and UI
- [x] Manual completion toggle for videos and PDFs
- [x] Automatic video completion on end

### Progress
- [x] Section media completion stored in SQLite
- [x] Per-section progress bar
- [x] Per-course progress bars (media and section counts)
- [x] Overall dashboard (percent, lessons, sections, courses)
- [x] "Continue learning" card with resume

### Focus mode
- [x] Fullscreen focus timer with presets and custom duration
- [x] Optional focus goal shown in the floating timer panel
- [x] MyStudy content remains usable during focus
- [x] Desktop kiosk mode (fullscreen, always-on-top, taskbar hidden)
- [x] Focus-reclaim on blur/minimize with a 1-second safety poll
- [x] Windows shortcut guard: Alt+Tab, Win, Alt+F4, Alt+Esc, Ctrl+Esc, Ctrl+Shift+Esc
- [x] Dedicated in-app ChatGPT window that is allowed during focus
- [x] Session survives reload / relaunch (localStorage + absolute end time)
- [x] Automatic unlock when the timer ends or on renderer crash
- [x] Early-exit confirmation and completed-session card
- [x] Guard process auto-exits and releases the keyboard hook on app exit

### App shell / DX
- [x] Persistent header navigation (Courses / Import)
- [x] Course editor modal
- [x] Confirmation dialogs for destructive actions
- [x] Loading, error and success states
- [x] README + API reference
- [x] Electron shell that loads dev servers and supports packaged backend
- [x] Electron/electron-builder declared in `apps/desktop`

## Not built yet (next ideas) 💡

### High value
- [ ] **Notes** — the `notes` table exists but has no API or UI
- [ ] **Study time** — `study_sessions` table exists; no automatic timing yet
- [ ] **Search / filters** — search courses, sections and resources
- [ ] **Progress detail page** — per-section completion list across a course
- [ ] **Bulk actions in import preview** — ignore files, rename sections before import
- [ ] **Keyboard shortcuts** — space/arrow controls in the video player

### Polish
- [ ] Code-splitting for the frontend bundle (pdf.js makes it ~700 kB)
- [ ] Lazy-load `PdfReader` and `ResourceViewer`
- [ ] Virtualise the ZIP entry list for very large archives
- [ ] Rescan an existing import job to pick up new files
- [ ] Reorder videos/PDFs inside a section
- [ ] Resume video at last position indicator in the course list
- [ ] Light theme toggle
- [ ] Replace `window.prompt` section rename with an inline editor

### Technical
- [ ] Server-side pagination for large section content responses
- [ ] Central request-validation helper
- [ ] Automated frontend tests (Vitest + Testing Library)
- [ ] End-to-end tests (Playwright)
- [ ] Verify packaged Electron build with Electron-native `better-sqlite3`
- [ ] Bundle-size budgets and CI

## Known issues

- `apps/desktop` builds a working dev shell; a distributable installer still
  needs backend `node_modules` (native better-sqlite3) packaged for Electron.
- The legacy `lessons` table/routes remain for backward compatibility but the
  section-based model is what the UI uses.
- `better-sqlite3` install scripts may require `npm approve-scripts` on newer
  npm versions.
