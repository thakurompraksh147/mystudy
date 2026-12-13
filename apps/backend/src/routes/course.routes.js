import { Router } from 'express'
import db from '../database/db.js'
import { getCourseProgress } from '../services/progress.js'

const router = Router()

// Remove media assets that are no longer used anywhere.
function deleteOrphanedMedia() {
  db.prepare(`
    DELETE FROM media_assets
    WHERE id NOT IN (SELECT media_id FROM section_media)
      AND id NOT IN (SELECT media_id FROM lesson_media)
  `).run()
}

// GET /api/courses
// Retrieve all courses
router.get('/', (req, res) => {
  try {
    const courses = db.prepare(`
      SELECT *
      FROM courses
      ORDER BY created_at DESC
    `).all()

    res.json({
      success: true,
      count: courses.length,
      courses
    })
  } catch (error) {
    console.error('Error fetching courses:', error)

    res.status(500).json({
      success: false,
      message: 'Could not retrieve courses.'
    })
  }
})

// POST /api/courses
// Create a new course
router.post('/', (req, res) => {
  try {
    const { title, description = '', category = '' } = req.body

    // Validate the course title
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Course title is required.'
      })
    }

    const result = db.prepare(`
      INSERT INTO courses (
        title,
        description,
        category,
        creation_source
      )
      VALUES (?, ?, ?, 'manual')
      RETURNING *
    `).get(
      title.trim(),
      typeof description === 'string' ? description.trim() : '',
      typeof category === 'string' ? category.trim() : ''
    )

    res.status(201).json({
      success: true,
      message: 'Course created successfully!',
      course: result
    })
  } catch (error) {
    console.error('Error creating course:', error)

    res.status(500).json({
      success: false,
      message: 'Could not create the course.'
    })
  }
})

// GET /api/courses/:courseId/progress
// Progress summary for one course
router.get('/:courseId/progress', (req, res) => {
  try {
    const courseId = Number(req.params.courseId)

    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid course ID'
      })
    }

    const course = db.prepare(`
      SELECT id, title
      FROM courses
      WHERE id = ?
    `).get(courseId)

    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      })
    }

    const progress = getCourseProgress(courseId)

    res.json({
      success: true,
      course,
      progress
    })
  } catch (error) {
    console.error('Error fetching course progress:', error)

    res.status(500).json({
      success: false,
      message: 'Could not retrieve course progress.'
    })
  }
})

// PUT /api/courses/:courseId
// Update a course
router.put('/:courseId', (req, res) => {
  try {
    const courseId = Number(req.params.courseId)

    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid course ID'
      })
    }

    const course = db.prepare(`
      SELECT *
      FROM courses
      WHERE id = ?
    `).get(courseId)

    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      })
    }

    const {
      title = course.title,
      description = course.description,
      category = course.category
    } = req.body

    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Course title is required.'
      })
    }

    const updated = db.prepare(`
      UPDATE courses
      SET title = ?,
          description = ?,
          category = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
      RETURNING *
    `).get(
      title.trim(),
      typeof description === 'string' ? description.trim() : '',
      typeof category === 'string' ? category.trim() : '',
      courseId
    )

    res.json({
      success: true,
      message: 'Course updated successfully!',
      course: updated
    })
  } catch (error) {
    console.error('Error updating course:', error)

    res.status(500).json({
      success: false,
      message: 'Could not update the course.'
    })
  }
})

// DELETE /api/courses/:courseId
// Delete a course and everything inside it
router.delete('/:courseId', (req, res) => {
  try {
    const courseId = Number(req.params.courseId)

    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid course ID'
      })
    }

    const remove = db.transaction(() => {
      const result = db.prepare(`
        DELETE FROM courses
        WHERE id = ?
      `).run(courseId)

      if (result.changes > 0) {
        deleteOrphanedMedia()
      }

      return result.changes
    })

    const changes = remove()

    if (changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      })
    }

    res.json({
      success: true,
      message: 'Course deleted successfully!'
    })
  } catch (error) {
    console.error('Error deleting course:', error)

    res.status(500).json({
      success: false,
      message: 'Could not delete the course.'
    })
  }
})

export default router