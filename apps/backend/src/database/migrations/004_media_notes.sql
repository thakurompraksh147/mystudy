-- ==================================================
-- MYSTUDY DATABASE
-- Migration 004: Notes for watched media
-- ==================================================

-- One editable note per video/PDF. Notes are deleted
-- automatically when the section media is removed.
CREATE TABLE IF NOT EXISTS media_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    section_media_id INTEGER NOT NULL UNIQUE,

    content TEXT NOT NULL DEFAULT '',

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (section_media_id)
        REFERENCES section_media(id)
        ON DELETE CASCADE
);

-- Speed up lookups of recently edited notes.
CREATE INDEX IF NOT EXISTS idx_media_notes_updated
ON media_notes(updated_at);

-- ==================================================
-- END OF MIGRATION 004
-- ==================================================
