
import express from 'express'
import dotenv from 'dotenv'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import db from './database/db.js'
import healthRoutes from './routes/health.routes.js'
import courseRoutes from './routes/course.routes.js'
import sectionRoutes from './routes/section.routes.js'
import lessonRoutes from './routes/lesson.routes.js'
import importRoutes from './routes/import.routes.js'
import progressRoutes from './routes/progress.routes.js'
import resourceRoutes from './routes/resource.routes.js'
import notesRoutes from './routes/notes.routes.js'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3001

const currentDirectory = path.dirname(fileURLToPath(import.meta.url))
const frontendDist = path.resolve(
  currentDirectory,
  '../../frontend/dist'
)

app.use(express.json())

app.use('/api/health', healthRoutes)
app.use('/api/courses', courseRoutes)
app.use('/api', sectionRoutes)
app.use('/api', lessonRoutes)
app.use('/api/import', importRoutes)
app.use('/api/progress', progressRoutes)
app.use('/api/resources', resourceRoutes)
app.use('/api', notesRoutes)

// Serve the built frontend when it exists (production / desktop).
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist))

  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      return next()
    }

    res.sendFile(path.join(frontendDist, 'index.html'))
  })
}

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  })
})

app.listen(PORT, () => {
  console.log(`MyStudy backend running on http://localhost:${PORT}`)
})

process.on('SIGINT', () => {
  db.close()
  process.exit(0)
})
