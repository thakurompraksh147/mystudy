
import { Router } from 'express'
import db from '../database/db.js'

const router = Router()

// GET: Retrieve lessons inside a section
router.get('/sections/:sectionId/lessons', (req, res) => {
  try {
    const sectionId = Number(req.params.sectionId)

    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid section ID'
      })
    }

    const lessons = db.prepare(`
      SELECT *
      FROM lessons
      WHERE section_id = ?
      ORDER BY position ASC
    `).all(sectionId)

    res.json({
      success: true,
      count: lessons.length,
      lessons
    })
  } catch (error) {
    console.error('Error retrieving lessons:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve lessons'
    })
  }
})

// POST: Create a lesson inside a section
router.post('/sections/:sectionId/lessons', (req, res) => {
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
        message: 'Lesson title is required'
      })
    }

    const section = db.prepare(`
      SELECT id FROM sections WHERE id = ?
    `).get(sectionId)

    if (!section) {
      return res.status(404).json({
        success: false,
        message: 'Section not found'
      })
    }

    // Automatically assign the next lesson position
    const nextPosition = db.prepare(`
      SELECT COALESCE(MAX(position), 0) + 1 AS nextPosition
      FROM lessons
      WHERE section_id = ?
    `).get(sectionId).nextPosition

    const result = db.prepare(`
      INSERT INTO lessons (
        section_id,
        title,
        position
      )
      VALUES (?, ?, ?)
    `).run(sectionId, title.trim(), nextPosition)

    const lesson = db.prepare(`
      SELECT *
      FROM lessons
      WHERE id = ?
    `).get(result.lastInsertRowid)

    res.status(201).json({
      success: true,
      message: 'Lesson created successfully',
      lesson
    })
  } catch (error) {
    console.error('Error creating lesson:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to create lesson'
    })
  }
})

export default router
