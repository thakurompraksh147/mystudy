
import { Router } from 'express'
import db from '../database/db.js'

const router = Router()

router.get('/', (req, res) => {
  try {
    // Test whether SQLite can execute a query
    db.prepare('SELECT 1').get()

    res.json({
      success: true,
      backend: 'Connected',
      database: 'Connected',
      message: 'MyStudy is running successfully!',
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      backend: 'Connected',
      database: 'Disconnected',
      message: error.message
    })
  }
})

export default router
