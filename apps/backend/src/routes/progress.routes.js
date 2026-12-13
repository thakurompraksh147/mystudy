import { Router } from 'express'
import db from '../database/db.js'
import {
  getCourseProgress,
  getContinueLearning
} from '../services/progress.js'

const router = Router()

// GET: Dashboard summary across every course.
router.get('/overview', (req, res) => {
  try {
    const courses = db.prepare(`
      SELECT id, title, description, category, creation_source
      FROM courses
      ORDER BY created_at DESC
    `).all()

    const coursesWithProgress = courses.map(course => ({
      ...course,
      progress: getCourseProgress(course.id)
    }))

    const totals = coursesWithProgress.reduce(
      (summary, course) => {
        summary.totalSections += course.progress.totalSections
        summary.completedSections += course.progress.completedSections
        summary.totalMedia += course.progress.totalMedia
        summary.completedMedia += course.progress.completedMedia
        return summary
      },
      {
        totalCourses: courses.length,
        totalSections: 0,
        completedSections: 0,
        totalMedia: 0,
        completedMedia: 0
      }
    )

    totals.percent = totals.totalMedia > 0
      ? Math.round((totals.completedMedia / totals.totalMedia) * 100)
      : 0

    res.json({
      success: true,
      totals,
      continueLearning: getContinueLearning(),
      courses: coursesWithProgress
    })
  } catch (error) {
    console.error('Progress overview error:', error)

    res.status(500).json({
      success: false,
      message: 'Could not load progress overview'
    })
  }
})

export default router
