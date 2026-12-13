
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
import {
  resolveBindHost,
  formatBindUrl,
  isWildcardHost
} from './config/bind-host.js'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3001
// Loopback by default; setting MYSTUDY_HOST is the explicit LAN opt-in.
const HOST = resolveBindHost(process.env)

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

const server = app.listen(PORT, HOST, () => {
  // Log what the socket actually bound to, never the requested host, so the
  // message can't claim "localhost" while listening on every interface.
  const address = server.address()
  const boundHost =
    address && typeof address === 'object' ? address.address : HOST
  const boundPort =
    address && typeof address === 'object' ? address.port : PORT

  console.log(`MyStudy backend running on ${formatBindUrl(boundHost, boundPort)}`)

  if (isWildcardHost(boundHost)) {
    console.warn(
      'WARNING: MyStudy is listening on all network interfaces. The API has ' +
        'no authentication, so anyone who can reach this port can scan paths ' +
        'and download files from this machine.'
    )
  }
})

process.on('SIGINT', () => {
  db.close()
  process.exit(0)
})
