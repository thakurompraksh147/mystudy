
import { Router } from 'express'
import path from 'node:path'
import db from '../database/db.js'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

const router = Router()

// GET: Retrieve sections for a course
router.get('/courses/:courseId/sections', (req, res) => {
  try {
    const courseId = Number(req.params.courseId)

    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid course ID'
      })
    }

    const sections = db.prepare(`
      SELECT *
      FROM sections
      WHERE course_id = ?
      ORDER BY position ASC
    `).all(courseId)

    res.json({
      success: true,
      count: sections.length,
      sections
    })
  } catch (error) {
    console.error('Error retrieving sections:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve sections'
    })
  }
})


// GET: Retrieve videos, PDFs and other resources in a section.
router.get('/sections/:sectionId/content', (req, res) => {
  try {
    const sectionId = Number(req.params.sectionId)

    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid section ID'
      })
    }

    const section = db.prepare(`
      SELECT id, course_id, title, position
      FROM sections
      WHERE id = ?
    `).get(sectionId)

    if (!section) {
      return res.status(404).json({
        success: false,
        message: 'Section not found'
      })
    }

    // Retrieve videos and PDFs.
    const media = db.prepare(`
      SELECT
        sm.id AS sectionMediaId,
        ma.id AS mediaId,
        ma.file_path,
        ma.media_type,
        ma.file_size,
        sm.position,
        COALESCE(mp.video_position, 0) AS video_position,
        COALESCE(mp.pdf_page, 1) AS pdf_page,
        COALESCE(mp.completed, 0) AS completed
      FROM section_media sm
      JOIN media_assets ma ON ma.id = sm.media_id
      LEFT JOIN section_media_progress mp
        ON mp.section_media_id = sm.id
      WHERE sm.section_id = ?
      ORDER BY sm.position ASC
    `).all(sectionId)

    // Retrieve ZIP files and other resources.
    const resources = db.prepare(`
      SELECT
        id,
        resource_type,
        display_name,
        file_size,
        extraction_status,
        position
      FROM section_resources
      WHERE section_id = ?
      ORDER BY position ASC
    `).all(sectionId)

    const videos = media
      .filter(item => item.media_type === 'video')
      .map(item => ({
        id: item.mediaId,
        sectionMediaId: item.sectionMediaId,
        title: path.basename(item.file_path),
        fileSize: item.file_size,
        position: item.position,
        lastPosition: item.video_position,
        completed: Boolean(item.completed)
      }))

    const pdfs = media
      .filter(item => item.media_type === 'pdf')
      .map(item => ({
        id: item.mediaId,
        sectionMediaId: item.sectionMediaId,
        title: path.basename(item.file_path),
        fileSize: item.file_size,
        position: item.position,
        lastPage: item.pdf_page,
        completed: Boolean(item.completed)
      }))

    res.json({
      success: true,
      section,
      counts: {
        videos: videos.length,
        pdfs: pdfs.length,
        zipFiles: resources.filter(
          item => item.resource_type === 'zip'
        ).length,
        otherResources: resources.filter(
          item => item.resource_type !== 'zip'
        ).length
      },
      videos,
      pdfs,
      resources
    })
  } catch (error) {
    console.error('Section content error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve section content'
    })
  }
})


// POST: Create a section inside a course
router.post('/courses/:courseId/sections', (req, res) => {
  try {
    const courseId = Number(req.params.courseId)
    const { title } = req.body

    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid course ID'
      })
    }

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Section title is required'
      })
    }

    const course = db.prepare(`
      SELECT id FROM courses WHERE id = ?
    `).get(courseId)

    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      })
    }

    // Automatically assign the next position
    const nextPosition = db.prepare(`
      SELECT COALESCE(MAX(position), 0) + 1 AS nextPosition
      FROM sections
      WHERE course_id = ?
    `).get(courseId).nextPosition

    const result = db.prepare(`
      INSERT INTO sections (
        course_id,
        title,
        position
      )
      VALUES (?, ?, ?)
    `).run(courseId, title.trim(), nextPosition)

    const section = db.prepare(`
      SELECT *
      FROM sections
      WHERE id = ?
    `).get(result.lastInsertRowid)

    res.status(201).json({
      success: true,
      message: 'Section created successfully',
      section
    })
  } catch (error) {
    console.error('Error creating section:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to create section'
    })
  }
})


// Stream a video file with support for seeking.
router.get('/media/:sectionMediaId/stream', async (req, res) => {
  try {
    const sectionMediaId = Number(req.params.sectionMediaId)

    if (!Number.isInteger(sectionMediaId) || sectionMediaId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid media ID'
      })
    }

    // Only stream videos registered in MyStudy.
    const media = db.prepare(`
      SELECT ma.file_path, ma.file_size, ma.media_type
      FROM section_media sm
      JOIN media_assets ma ON ma.id = sm.media_id
      WHERE sm.id = ?
        AND ma.media_type = 'video'
    `).get(sectionMediaId)

    if (!media) {
      return res.status(404).json({
        success: false,
        message: 'Video not found'
      })
    }

    const filePath = media.file_path
    const fileStats = await stat(filePath)

    if (!fileStats.isFile()) {
      return res.status(404).json({
        success: false,
        message: 'Video file not found'
      })
    }

    const fileSize = fileStats.size
    const range = req.headers.range

    const extension = path.extname(filePath).toLowerCase()

    const contentTypes = {
      '.mp4': 'video/mp4',
      '.m4v': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.mkv': 'video/x-matroska',
      '.avi': 'video/x-msvideo',
      '.wmv': 'video/x-ms-wmv'
    }

    const contentType =
      contentTypes[extension] || 'application/octet-stream'

    res.setHeader('Content-Type', contentType)
    res.setHeader('Accept-Ranges', 'bytes')

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range)

      if (!match || (!match[1] && !match[2])) {
        res.setHeader('Content-Range', `bytes */${fileSize}`)
        return res.status(416).end()
      }

      let start
      let end

      if (!match[1]) {
        const suffixLength = Number(match[2])

        if (suffixLength <= 0) {
          res.setHeader('Content-Range', `bytes */${fileSize}`)
          return res.status(416).end()
        }

        start = Math.max(fileSize - suffixLength, 0)
        end = fileSize - 1
      } else {
        start = Number(match[1])
        end = match[2] ? Number(match[2]) : fileSize - 1
      }

      if (
        start >= fileSize ||
        end < start ||
        start < 0
      ) {
        res.setHeader('Content-Range', `bytes */${fileSize}`)
        return res.status(416).end()
      }

      end = Math.min(end, fileSize - 1)

      res.status(206)
      res.setHeader(
        'Content-Range',
        `bytes ${start}-${end}/${fileSize}`
      )
      res.setHeader('Content-Length', end - start + 1)

      createReadStream(filePath, { start, end }).pipe(res)
    } else {
      res.setHeader('Content-Length', fileSize)
      createReadStream(filePath).pipe(res)
    }
  } catch (error) {
    console.error('Video streaming error:', error)

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: 'Failed to stream video'
      })
    } else {
      res.destroy(error)
    }
  }
})


// Stream a registered PDF file
router.get('/media/:sectionMediaId/pdf', async (req, res) => {
  try {
    const { sectionMediaId } = req.params

    const media = db.prepare(`
      SELECT
        sm.id,
        sm.media_id,
        ma.file_path,
        ma.media_type
      FROM section_media sm
      JOIN media_assets ma ON ma.id = sm.media_id
      WHERE sm.id = ?
    `).get(sectionMediaId)

    if (!media || media.media_type !== 'pdf') {
      return res.status(404).json({
        error: 'PDF not found'
      })
    }

    const fileStats = await stat(media.file_path)

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Length', fileStats.size)
    res.setHeader('Content-Disposition', 'inline')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    createReadStream(media.file_path).pipe(res)
  } catch (error) {
    console.error('PDF streaming error:', error)

    if (!res.headersSent) {
      res.status(500).json({
        error: 'Unable to open PDF'
      })
    }
  }
})


// Get saved video playback progress.
router.get('/media/:sectionMediaId/progress', (req, res) => {
  try {
    const sectionMediaId = Number(req.params.sectionMediaId)

    if (!Number.isInteger(sectionMediaId) || sectionMediaId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid media ID'
      })
    }

    const media = db.prepare(`
      SELECT id
      FROM section_media
      WHERE id = ?
    `).get(sectionMediaId)

    if (!media) {
      return res.status(404).json({
        success: false,
        message: 'Media not found'
      })
    }

    const progress = db.prepare(`
      SELECT video_position, completed, last_accessed
      FROM section_media_progress
      WHERE section_media_id = ?
    `).get(sectionMediaId)

    res.json({
      success: true,
      progress: {
        videoPosition: progress?.video_position ?? 0,
        completed: Boolean(progress?.completed),
        lastAccessed: progress?.last_accessed ?? null
      }
    })
  } catch (error) {
    console.error('Get playback progress error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve playback progress'
    })
  }
})

// Save video playback progress.
router.put('/media/:sectionMediaId/progress', (req, res) => {
  try {
    const sectionMediaId = Number(req.params.sectionMediaId)
    const { videoPosition } = req.body

    if (!Number.isInteger(sectionMediaId) || sectionMediaId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid media ID'
      })
    }

    if (
      typeof videoPosition !== 'number' ||
      !Number.isFinite(videoPosition) ||
      videoPosition < 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid video position'
      })
    }

    const media = db.prepare(`
      SELECT id
      FROM section_media
      WHERE id = ?
    `).get(sectionMediaId)

    if (!media) {
      return res.status(404).json({
        success: false,
        message: 'Media not found'
      })
    }

    const now = new Date().toISOString()

    db.prepare(`
      INSERT INTO section_media_progress (
        section_media_id,
        video_position,
        last_accessed
      )
      VALUES (?, ?, ?)
      ON CONFLICT(section_media_id)
      DO UPDATE SET
        video_position = excluded.video_position,
        last_accessed = excluded.last_accessed
    `).run(sectionMediaId, videoPosition, now)

    res.json({
      success: true,
      message: 'Playback progress saved',
      videoPosition
    })
  } catch (error) {
    console.error('Save playback progress error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to save playback progress'
    })
  }
})


/* Get saved PDF reading progress */
router.get('/media/:sectionMediaId/pdf-progress', (req, res) => {
  try {
    const { sectionMediaId } = req.params

    const media = db.prepare(`
      SELECT sm.id
      FROM section_media sm
      JOIN media_assets ma ON ma.id = sm.media_id
      WHERE sm.id = ? AND ma.media_type = 'pdf'
    `).get(sectionMediaId)

    if (!media) {
      return res.status(404).json({ error: 'PDF not found' })
    }

    const progress = db.prepare(`
      SELECT pdf_page, completed, last_accessed
      FROM section_media_progress
      WHERE section_media_id = ?
    `).get(sectionMediaId)

    res.json({
      pdfPage: progress?.pdf_page ?? 1,
      completed: Boolean(progress?.completed),
      lastAccessed: progress?.last_accessed ?? null
    })
  } catch (error) {
    console.error('PDF progress error:', error)
    res.status(500).json({ error: 'Unable to retrieve PDF progress' })
  }
})

/* Save PDF reading progress */
router.put('/media/:sectionMediaId/pdf-progress', (req, res) => {
  try {
    const { sectionMediaId } = req.params
    const { pdfPage } = req.body

    if (!Number.isInteger(pdfPage) || pdfPage < 1) {
      return res.status(400).json({
        error: 'PDF page must be a positive integer'
      })
    }

    const media = db.prepare(`
      SELECT sm.id
      FROM section_media sm
      JOIN media_assets ma ON ma.id = sm.media_id
      WHERE sm.id = ? AND ma.media_type = 'pdf'
    `).get(sectionMediaId)

    if (!media) {
      return res.status(404).json({ error: 'PDF not found' })
    }

    db.prepare(`
      INSERT INTO section_media_progress (
        section_media_id,
        pdf_page,
        last_accessed
      )
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(section_media_id) DO UPDATE SET
        pdf_page = excluded.pdf_page,
        last_accessed = CURRENT_TIMESTAMP
    `).run(sectionMediaId, pdfPage)

    res.json({
      success: true,
      pdfPage
    })
  } catch (error) {
    console.error('PDF progress save error:', error)
    res.status(500).json({ error: 'Unable to save PDF progress' })
  }
})


// PUT: Rename a section
router.put('/sections/:sectionId', (req, res) => {
  try {
    const sectionId = Number(req.params.sectionId)
    const { title } = req.body

    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid section ID'
      })
    }

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Section title is required'
      })
    }

    const updated = db.prepare(`
      UPDATE sections
      SET title = ?
      WHERE id = ?
      RETURNING *
    `).get(title.trim(), sectionId)

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: 'Section not found'
      })
    }

    res.json({
      success: true,
      message: 'Section renamed successfully',
      section: updated
    })
  } catch (error) {
    console.error('Error renaming section:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to rename section'
    })
  }
})

// DELETE: Remove a section and its content
router.delete('/sections/:sectionId', (req, res) => {
  try {
    const sectionId = Number(req.params.sectionId)

    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid section ID'
      })
    }

    const remove = db.transaction(() => {
      const result = db.prepare(`
        DELETE FROM sections
        WHERE id = ?
      `).run(sectionId)

      if (result.changes > 0) {
        db.prepare(`
          DELETE FROM media_assets
          WHERE id NOT IN (SELECT media_id FROM section_media)
            AND id NOT IN (SELECT media_id FROM lesson_media)
        `).run()
      }

      return result.changes
    })

    const changes = remove()

    if (changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'Section not found'
      })
    }

    res.json({
      success: true,
      message: 'Section deleted successfully'
    })
  } catch (error) {
    console.error('Error deleting section:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to delete section'
    })
  }
})

// POST: Move a section up or down inside its course
router.post('/sections/:sectionId/move', (req, res) => {
  try {
    const sectionId = Number(req.params.sectionId)
    const { direction } = req.body

    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid section ID'
      })
    }

    if (direction !== 'up' && direction !== 'down') {
      return res.status(400).json({
        success: false,
        message: 'Direction must be "up" or "down"'
      })
    }

    const section = db.prepare(`
      SELECT id, course_id, position
      FROM sections
      WHERE id = ?
    `).get(sectionId)

    if (!section) {
      return res.status(404).json({
        success: false,
        message: 'Section not found'
      })
    }

    const ordering = db.prepare(`
      SELECT id, position
      FROM sections
      WHERE course_id = ?
      ORDER BY position ASC, id ASC
    `).all(section.course_id)

    const index = ordering.findIndex(item => item.id === sectionId)
    const targetIndex = direction === 'up' ? index - 1 : index + 1

    if (targetIndex < 0 || targetIndex >= ordering.length) {
      return res.json({
        success: true,
        message: 'Section is already at the edge',
        moved: false
      })
    }

    const neighbour = ordering[targetIndex]

    const tempPosition = ordering.reduce(
      (max, item) => Math.max(max, item.position),
      0
    ) + 1000000

    db.transaction(() => {
      db.prepare(`
        UPDATE sections SET position = ? WHERE id = ?
      `).run(tempPosition, neighbour.id)

      db.prepare(`
        UPDATE sections SET position = ? WHERE id = ?
      `).run(neighbour.position, section.id)

      db.prepare(`
        UPDATE sections SET position = ? WHERE id = ?
      `).run(section.position, neighbour.id)
    })()

    res.json({
      success: true,
      message: 'Section moved successfully',
      moved: true
    })
  } catch (error) {
    console.error('Error moving section:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to move section'
    })
  }
})

// PUT: Mark a video or PDF as completed / not completed
router.put('/media/:sectionMediaId/complete', (req, res) => {
  try {
    const sectionMediaId = Number(req.params.sectionMediaId)
    const { completed } = req.body

    if (!Number.isInteger(sectionMediaId) || sectionMediaId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid media ID'
      })
    }

    if (typeof completed !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'Completed must be true or false'
      })
    }

    const media = db.prepare(`
      SELECT id
      FROM section_media
      WHERE id = ?
    `).get(sectionMediaId)

    if (!media) {
      return res.status(404).json({
        success: false,
        message: 'Media not found'
      })
    }

    const now = new Date().toISOString()

    db.prepare(`
      INSERT INTO section_media_progress (
        section_media_id,
        completed,
        completed_at,
        last_accessed
      )
      VALUES (?, ?, ?, ?)
      ON CONFLICT(section_media_id)
      DO UPDATE SET
        completed = excluded.completed,
        completed_at = excluded.completed_at,
        last_accessed = excluded.last_accessed
    `).run(
      sectionMediaId,
      completed ? 1 : 0,
      completed ? now : null,
      now
    )

    res.json({
      success: true,
      message: completed
        ? 'Marked as completed'
        : 'Marked as not completed',
      completed
    })
  } catch (error) {
    console.error('Error updating completion:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to update completion'
    })
  }
})

// DELETE: Remove a video or PDF from a section
router.delete('/sections/:sectionId/media/:sectionMediaId', (req, res) => {
  try {
    const sectionId = Number(req.params.sectionId)
    const sectionMediaId = Number(req.params.sectionMediaId)

    if (
      !Number.isInteger(sectionId) || sectionId <= 0 ||
      !Number.isInteger(sectionMediaId) || sectionMediaId <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid section or media ID'
      })
    }

    const remove = db.transaction(() => {
      const result = db.prepare(`
        DELETE FROM section_media
        WHERE id = ?
          AND section_id = ?
      `).run(sectionMediaId, sectionId)

      if (result.changes > 0) {
        db.prepare(`
          DELETE FROM media_assets
          WHERE id NOT IN (SELECT media_id FROM section_media)
            AND id NOT IN (SELECT media_id FROM lesson_media)
        `).run()
      }

      return result.changes
    })

    if (remove() === 0) {
      return res.status(404).json({
        success: false,
        message: 'Media not found in this section'
      })
    }

    res.json({
      success: true,
      message: 'Media removed from section'
    })
  } catch (error) {
    console.error('Error deleting section media:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to remove media'
    })
  }
})

// DELETE: Remove a resource from a section
router.delete('/sections/:sectionId/resources/:resourceId', (req, res) => {
  try {
    const sectionId = Number(req.params.sectionId)
    const resourceId = Number(req.params.resourceId)

    if (
      !Number.isInteger(sectionId) || sectionId <= 0 ||
      !Number.isInteger(resourceId) || resourceId <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid section or resource ID'
      })
    }

    const result = db.prepare(`
      DELETE FROM section_resources
      WHERE id = ?
        AND section_id = ?
    `).run(resourceId, sectionId)

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'Resource not found in this section'
      })
    }

    res.json({
      success: true,
      message: 'Resource removed from section'
    })
  } catch (error) {
    console.error('Error deleting section resource:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to remove resource'
    })
  }
})


export default router
