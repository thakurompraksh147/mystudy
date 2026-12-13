
-- ==================================================
-- MYSTUDY DATABASE
-- Migration 002: Section-Based Learning Materials
-- ==================================================

-- 1. Connect videos and PDFs directly to sections.
CREATE TABLE IF NOT EXISTS section_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    section_id INTEGER NOT NULL,
    media_id INTEGER NOT NULL,

    position INTEGER NOT NULL DEFAULT 0,

    FOREIGN KEY (section_id)
        REFERENCES sections(id)
        ON DELETE CASCADE,

    FOREIGN KEY (media_id)
        REFERENCES media_assets(id)
        ON DELETE CASCADE,

    UNIQUE(section_id, media_id),
    UNIQUE(section_id, position)
);

-- 2. Track video playback and PDF reading progress.
CREATE TABLE IF NOT EXISTS section_media_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    section_media_id INTEGER NOT NULL UNIQUE,

    video_position REAL NOT NULL DEFAULT 0,
    pdf_page INTEGER NOT NULL DEFAULT 1,

    last_accessed TEXT,

    FOREIGN KEY (section_media_id)
        REFERENCES section_media(id)
        ON DELETE CASCADE
);

-- 3. Store supporting resources directly under sections.
CREATE TABLE IF NOT EXISTS section_resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    section_id INTEGER NOT NULL,

    resource_type TEXT NOT NULL
        CHECK (
            resource_type IN (
                'zip',
                'html',
                'code',
                'other',
                'link'
            )
        ),

    original_path TEXT NOT NULL,
    display_name TEXT NOT NULL,

    file_size INTEGER,
    last_modified TEXT,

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

    position INTEGER NOT NULL DEFAULT 0,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (section_id)
        REFERENCES sections(id)
        ON DELETE CASCADE,

    UNIQUE(section_id, original_path)
);

-- 4. Preserve existing video/PDF associations.
INSERT OR IGNORE INTO section_media (
    section_id,
    media_id,
    position
)
SELECT
    l.section_id,
    lm.media_id,
    ROW_NUMBER() OVER (
        PARTITION BY l.section_id
        ORDER BY l.position, lm.position, lm.id
    ) - 1
FROM lesson_media lm
JOIN lessons l ON l.id = lm.lesson_id;

-- 5. Preserve existing reading/playback progress.
INSERT OR IGNORE INTO section_media_progress (
    section_media_id,
    video_position,
    pdf_page,
    last_accessed
)
SELECT
    sm.id,
    mp.video_position,
    mp.pdf_page,
    mp.last_accessed
FROM lesson_media lm
JOIN lessons l ON l.id = lm.lesson_id
JOIN section_media sm
    ON sm.section_id = l.section_id
    AND sm.media_id = lm.media_id
JOIN media_progress mp
    ON mp.lesson_media_id = lm.id;

-- 6. Preserve existing lesson resources at section level.
INSERT OR IGNORE INTO section_resources (
    section_id,
    resource_type,
    original_path,
    display_name,
    file_size,
    last_modified,
    extracted_path,
    extraction_status,
    position
)
SELECT
    l.section_id,
    lr.resource_type,
    lr.original_path,
    lr.display_name,
    lr.file_size,
    lr.last_modified,
    lr.extracted_path,
    lr.extraction_status,
    ROW_NUMBER() OVER (
        PARTITION BY l.section_id
        ORDER BY lr.id
    ) - 1
FROM lesson_resources lr
JOIN lessons l ON l.id = lr.lesson_id;

-- 7. Performance indexes.
CREATE INDEX IF NOT EXISTS idx_section_media_section
ON section_media(section_id);

CREATE INDEX IF NOT EXISTS idx_section_resources_section
ON section_resources(section_id);

-- ==================================================
-- END OF MIGRATION 002
-- ==================================================
