import { Router } from 'express'
import db from '../database/db.js'

const router = Router()

const MAX_NOTE_LENGTH = 20000

function getMediaId(req, res) {
  const sectionMediaId = Number(req.params.sectionMediaId)

  if (!Number.isInteger(sectionMediaId) || sectionMediaId <= 0) {
    res.status(400).json({
      success: false,
      message: 'Invalid media ID'
    })

    return null
  }

  return sectionMediaId
}

function findMedia(sectionMediaId) {
  return db.prepare(`
    SELECT id
    FROM section_media
    WHERE id = ?
  `).get(sectionMediaId)
}

// GET: Retrieve the note for one video or PDF.
router.get('/media/:sectionMediaId/notes', (req, res) => {
  try {
    const sectionMediaId = getMediaId(req, res)

    if (sectionMediaId === null) return

    if (!findMedia(sectionMediaId)) {
      return res.status(404).json({
        success: false,
        message: 'Media not found'
      })
    }

    const note = db.prepare(`
      SELECT content, updated_at
      FROM media_notes
      WHERE section_media_id = ?
    `).get(sectionMediaId)

    res.json({
      success: true,
      note: {
        content: note?.content ?? '',
        updatedAt: note?.updated_at ?? null
      }
    })
  } catch (error) {
    console.error('Get media note error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve notes'
    })
  }
})

// PUT: Create or update the note for one video or PDF.
router.put('/media/:sectionMediaId/notes', (req, res) => {
  try {
    const sectionMediaId = getMediaId(req, res)
    const { content } = req.body

    if (sectionMediaId === null) return

    if (typeof content !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Note content must be text'
      })
    }

    if (content.length > MAX_NOTE_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Notes cannot exceed ${MAX_NOTE_LENGTH} characters`
      })
    }

    if (!findMedia(sectionMediaId)) {
      return res.status(404).json({
        success: false,
        message: 'Media not found'
      })
    }

    const now = new Date().toISOString()

    db.prepare(`
      INSERT INTO media_notes (
        section_media_id,
        content,
        updated_at
      )
      VALUES (?, ?, ?)
      ON CONFLICT(section_media_id)
      DO UPDATE SET
        content = excluded.content,
        updated_at = excluded.updated_at
    `).run(sectionMediaId, content, now)

    res.json({
      success: true,
      message: 'Notes saved',
      note: {
        content,
        updatedAt: now
      }
    })
  } catch (error) {
    console.error('Save media note error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to save notes'
    })
  }
})

export default router
