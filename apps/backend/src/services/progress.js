import path from 'node:path'
import db from '../database/db.js'

// Calculate progress for a single course.
export function getCourseProgress(courseId) {
  const totals = db.prepare(`
    SELECT
      (
        SELECT COUNT(*)
        FROM sections
        WHERE course_id = ?
      ) AS totalSections,
      (
        SELECT COUNT(*)
        FROM section_media sm
        JOIN sections s ON s.id = sm.section_id
        WHERE s.course_id = ?
      ) AS totalMedia,
      (
        SELECT COUNT(*)
        FROM section_media sm
        JOIN sections s ON s.id = sm.section_id
        JOIN section_media_progress mp
          ON mp.section_media_id = sm.id
        WHERE s.course_id = ?
          AND mp.completed = 1
      ) AS completedMedia
  `).get(courseId, courseId, courseId)

  const completedSections = db.prepare(`
    SELECT COUNT(*) AS count
    FROM (
      SELECT sm.section_id
      FROM section_media sm
      JOIN sections s ON s.id = sm.section_id
      LEFT JOIN section_media_progress mp
        ON mp.section_media_id = sm.id
        AND mp.completed = 1
      WHERE s.course_id = ?
      GROUP BY sm.section_id
      HAVING COUNT(*) > 0
        AND COUNT(mp.id) = COUNT(*)
    )
  `).get(courseId).count

  const percent = totals.totalMedia > 0
    ? Math.round((totals.completedMedia / totals.totalMedia) * 100)
    : 0

  return {
    totalSections: totals.totalSections,
    completedSections,
    totalMedia: totals.totalMedia,
    completedMedia: totals.completedMedia,
    percent
  }
}

// Most recent unfinished media across all courses.
export function getContinueLearning() {
  const row = db.prepare(`
    SELECT
      mp.last_accessed,
      mp.video_position,
      mp.pdf_page,
      mp.completed,
      sm.id AS sectionMediaId,
      ma.media_type,
      ma.file_path,
      s.id AS sectionId,
      s.title AS sectionTitle,
      c.id AS courseId,
      c.title AS courseTitle
    FROM section_media_progress mp
    JOIN section_media sm ON sm.id = mp.section_media_id
    JOIN media_assets ma ON ma.id = sm.media_id
    JOIN sections s ON s.id = sm.section_id
    JOIN courses c ON c.id = s.course_id
    WHERE mp.last_accessed IS NOT NULL
      AND mp.completed = 0
    ORDER BY mp.last_accessed DESC
    LIMIT 1
  `).get()

  if (!row) return null

  return {
    sectionMediaId: row.sectionMediaId,
    mediaType: row.media_type,
    title: path.basename(row.file_path),
    courseId: row.courseId,
    courseTitle: row.courseTitle,
    sectionId: row.sectionId,
    sectionTitle: row.sectionTitle,
    videoPosition: row.video_position,
    pdfPage: row.pdf_page,
    lastAccessed: row.last_accessed
  }
}
