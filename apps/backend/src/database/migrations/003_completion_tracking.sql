-- ==================================================
-- MYSTUDY DATABASE
-- Migration 003: Completion Tracking
-- ==================================================

-- Extend media progress with completion state so
-- section and course progress can be derived.
ALTER TABLE section_media_progress
ADD COLUMN completed INTEGER NOT NULL DEFAULT 0
    CHECK (completed IN (0, 1));

ALTER TABLE section_media_progress
ADD COLUMN completed_at TEXT;

-- Speed up "continue learning" and progress queries.
CREATE INDEX IF NOT EXISTS idx_section_media_progress_accessed
ON section_media_progress(last_accessed);

CREATE INDEX IF NOT EXISTS idx_section_media_progress_completed
ON section_media_progress(completed);

-- ==================================================
-- END OF MIGRATION 003
-- ==================================================
