
-- ==================================================
-- MYSTUDY DATABASE
-- Initial Schema: Version 1
-- ==================================================

PRAGMA foreign_keys = ON;

-- ==================================================
-- A. LEARNING STRUCTURE
-- ==================================================

-- 1. COURSES
CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT DEFAULT '',
    cover_path TEXT,

    creation_source TEXT NOT NULL DEFAULT 'manual'
        CHECK (creation_source IN ('manual', 'import')),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. SECTIONS
CREATE TABLE IF NOT EXISTS sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (course_id)
        REFERENCES courses(id)
        ON DELETE CASCADE,

    UNIQUE(course_id, position)
);

-- 3. LESSONS
CREATE TABLE IF NOT EXISTS lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (section_id)
        REFERENCES sections(id)
        ON DELETE CASCADE,

    UNIQUE(section_id, position)
);


-- ==================================================
-- B. LEARNING MATERIALS
-- ==================================================

-- 4. MEDIA ASSETS
-- Stores references to video and PDF files.
-- Original files are never moved by MyStudy.

CREATE TABLE IF NOT EXISTS media_assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    file_path TEXT NOT NULL UNIQUE,

    media_type TEXT NOT NULL
        CHECK (media_type IN ('video', 'pdf')),

    file_size INTEGER,
    duration_seconds REAL,
    last_modified TEXT,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. LESSON MEDIA
-- Connects video/PDF assets to lessons.

CREATE TABLE IF NOT EXISTS lesson_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    lesson_id INTEGER NOT NULL,
    media_id INTEGER NOT NULL,

    role TEXT NOT NULL DEFAULT 'primary',
    position INTEGER NOT NULL DEFAULT 0,

    FOREIGN KEY (lesson_id)
        REFERENCES lessons(id)
        ON DELETE CASCADE,

    FOREIGN KEY (media_id)
        REFERENCES media_assets(id)
        ON DELETE CASCADE,

    UNIQUE(lesson_id, media_id),
    UNIQUE(lesson_id, position)
);

-- 6. LESSON RESOURCES
-- Stores ZIP, HTML, code and other supporting files.

CREATE TABLE IF NOT EXISTS lesson_resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    lesson_id INTEGER NOT NULL,

    resource_type TEXT NOT NULL
        CHECK (
            resource_type IN (
                'zip',
                'html',
                'code',
                'other'
            )
        ),

    original_path TEXT NOT NULL,
    display_name TEXT NOT NULL,
    file_size INTEGER,
    last_modified TEXT,

    -- Extraction information for ZIP archives.
    extracted_path TEXT,

    extraction_status TEXT NOT NULL DEFAULT 'not_extracted'
        CHECK (
            extraction_status IN (
                'not_extracted',
                'extracting',
                'ready',
                'failed'
            )
        ),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (lesson_id)
        REFERENCES lessons(id)
        ON DELETE CASCADE
);


-- ==================================================
-- C. LEARNING PROGRESS
-- ==================================================

-- 7. LESSON PROGRESS
-- Tracks whether a lesson has been completed.

CREATE TABLE IF NOT EXISTS lesson_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    lesson_id INTEGER NOT NULL UNIQUE,

    completed INTEGER NOT NULL DEFAULT 0
        CHECK (completed IN (0, 1)),

    completed_at TEXT,
    last_accessed TEXT,

    FOREIGN KEY (lesson_id)
        REFERENCES lessons(id)
        ON DELETE CASCADE
);

-- 8. MEDIA PROGRESS
-- Remembers individual video positions and PDF pages.

CREATE TABLE IF NOT EXISTS media_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    lesson_media_id INTEGER NOT NULL UNIQUE,

    video_position REAL NOT NULL DEFAULT 0,
    pdf_page INTEGER NOT NULL DEFAULT 1,

    last_accessed TEXT,

    FOREIGN KEY (lesson_media_id)
        REFERENCES lesson_media(id)
        ON DELETE CASCADE
);

-- 9. STUDY SESSIONS
-- Records automatic and manual study time.

CREATE TABLE IF NOT EXISTS study_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    lesson_id INTEGER,

    started_at TEXT NOT NULL,
    ended_at TEXT,

    duration_seconds INTEGER NOT NULL DEFAULT 0,

    source TEXT NOT NULL
        CHECK (source IN ('automatic', 'manual')),

    FOREIGN KEY (lesson_id)
        REFERENCES lessons(id)
        ON DELETE SET NULL
);

-- 10. NOTES
-- Stores personal notes for each lesson.

CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    lesson_id INTEGER NOT NULL,

    content TEXT NOT NULL DEFAULT '',

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (lesson_id)
        REFERENCES lessons(id)
        ON DELETE CASCADE
);


-- ==================================================
-- D. IMPORT MANAGEMENT
-- ==================================================

-- 11. IMPORT JOBS
-- Each folder scan creates an import job.

CREATE TABLE IF NOT EXISTS import_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    root_path TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'scanning'
        CHECK (
            status IN (
                'scanning',
                'review',
                'completed',
                'cancelled',
                'failed'
            )
        ),

    scanned_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 12. IMPORT CANDIDATES
-- Stores files discovered during scanning.
-- They are not imported until approved.

CREATE TABLE IF NOT EXISTS import_candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    job_id INTEGER NOT NULL,

    file_path TEXT NOT NULL,
    file_name TEXT NOT NULL,

    file_type TEXT NOT NULL
        CHECK (
            file_type IN (
                'video',
                'pdf',
                'zip',
                'html',
                'code',
                'other'
            )
        ),

    file_size INTEGER,
    last_modified TEXT,

    suggested_course TEXT,
    suggested_section TEXT,
    suggested_lesson TEXT,

    decision TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            decision IN (
                'pending',
                'accepted',
                'ignored'
            )
        ),

    media_asset_id INTEGER,
    lesson_resource_id INTEGER,

    FOREIGN KEY (job_id)
        REFERENCES import_jobs(id)
        ON DELETE CASCADE,

    FOREIGN KEY (media_asset_id)
        REFERENCES media_assets(id)
        ON DELETE SET NULL,

    FOREIGN KEY (lesson_resource_id)
        REFERENCES lesson_resources(id)
        ON DELETE SET NULL,

    UNIQUE(job_id, file_path)
);

-- 13. SETTINGS
-- Stores application preferences.

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);


-- ==================================================
-- E. PERFORMANCE INDEXES
-- ==================================================

CREATE INDEX IF NOT EXISTS idx_sections_course
ON sections(course_id);

CREATE INDEX IF NOT EXISTS idx_lessons_section
ON lessons(section_id);

CREATE INDEX IF NOT EXISTS idx_lesson_media_lesson
ON lesson_media(lesson_id);

CREATE INDEX IF NOT EXISTS idx_lesson_resources_lesson
ON lesson_resources(lesson_id);

CREATE INDEX IF NOT EXISTS idx_study_sessions_started
ON study_sessions(started_at);

CREATE INDEX IF NOT EXISTS idx_study_sessions_lesson
ON study_sessions(lesson_id);

CREATE INDEX IF NOT EXISTS idx_import_candidates_job
ON import_candidates(job_id);

CREATE INDEX IF NOT EXISTS idx_import_candidates_decision
ON import_candidates(decision);

-- ==================================================
-- END OF INITIAL SCHEMA
-- ==================================================
