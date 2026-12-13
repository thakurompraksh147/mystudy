import { Router } from 'express'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import db from '../database/db.js'

const router = Router()

const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.jsx', '.ts', '.tsx',
  '.json', '.md', '.txt', '.sql', '.py', '.java', '.c',
  '.cpp', '.php', '.xml', '.svg', '.yml', '.yaml', '.sh',
  '.env', '.gitignore', '.ini', '.cfg', '.log'
])

const IMAGE_EXTENSIONS = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon'
}

const MAX_PREVIEW_BYTES = 2 * 1024 * 1024

function isTextFile(fileName) {
  return TEXT_EXTENSIONS.has(path.extname(fileName).toLowerCase())
}

function getResource(req, res) {
  const resourceId = Number(req.params.resourceId)

  if (!Number.isInteger(resourceId) || resourceId <= 0) {
    res.status(400).json({
      success: false,
      message: 'Invalid resource ID'
    })
    return null
  }

  const resource = db.prepare(`
    SELECT
      r.*,
      s.id AS sectionId,
      s.title AS sectionTitle,
      c.id AS courseId,
      c.title AS courseTitle
    FROM section_resources r
    JOIN sections s ON s.id = r.section_id
    JOIN courses c ON c.id = s.course_id
    WHERE r.id = ?
  `).get(resourceId)

  if (!resource) {
    res.status(404).json({
      success: false,
      message: 'Resource not found'
    })
    return null
  }

  return resource
}

// GET: Download a resource file.
router.get('/:resourceId/download', async (req, res) => {
  try {
    const resource = getResource(req, res)

    if (!resource) return

    const fileStats = await stat(resource.original_path)

    if (!fileStats.isFile()) {
      return res.status(404).json({
        success: false,
        message: 'Resource file not found'
      })
    }

    res.download(resource.original_path, resource.display_name, err => {
      if (err && !res.headersSent) {
        res.status(500).json({
          success: false,
          message: 'Failed to download resource'
        })
      }
    })
  } catch (error) {
    console.error('Resource download error:', error)

    if (!res.headersSent) {
      res.status(404).json({
        success: false,
        message: 'Resource file not found'
      })
    }
  }
})

// GET: List files inside a ZIP resource.
router.get('/:resourceId/entries', async (req, res) => {
  try {
    const resource = getResource(req, res)

    if (!resource) return

    if (resource.resource_type !== 'zip') {
      return res.status(400).json({
        success: false,
        message: 'This resource is not a ZIP archive'
      })
    }

    await stat(resource.original_path)

    const zip = new AdmZip(resource.original_path)

    const entries = zip.getEntries()
      .filter(entry => !entry.isDirectory)
      .filter(entry =>
        !entry.entryName.startsWith('__MACOSX/') &&
        !entry.entryName.endsWith('.DS_Store')
      )
      .map(entry => ({
        name: entry.entryName,
        size: entry.header.size,
        isDirectory: entry.isDirectory
      }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: 'base'
        })
      )

    res.json({
      success: true,
      count: entries.length,
      entries
    })
  } catch (error) {
    console.error('ZIP listing error:', error)

    res.status(500).json({
      success: false,
      message: 'Could not read this ZIP archive'
    })
  }
})

// GET: Preview a resource (or one file inside a ZIP).
router.get('/:resourceId/view', async (req, res) => {
  try {
    const resource = getResource(req, res)

    if (!resource) return

    if (resource.resource_type === 'zip') {
      const entryName = req.query.path

      if (!entryName || typeof entryName !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'A path inside the ZIP archive is required'
        })
      }

      const zip = new AdmZip(resource.original_path)
      const entry = zip.getEntry(entryName)

      if (!entry || entry.isDirectory) {
        return res.status(404).json({
          success: false,
          message: 'File not found inside the ZIP archive'
        })
      }

      if (entry.header.size > MAX_PREVIEW_BYTES) {
        return res.status(413).json({
          success: false,
          message: 'This file is too large to preview. Download it instead.'
        })
      }

      const buffer = entry.getData()
      const extension = path.extname(entry.entryName).toLowerCase()

      if (isTextFile(entry.entryName)) {
        res.setHeader(
          'Content-Type',
          extension === '.html' || extension === '.htm'
            ? 'text/html; charset=utf-8'
            : 'text/plain; charset=utf-8'
        )
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Content-Security-Policy', "sandbox allow-scripts")
        return res.send(buffer.toString('utf8'))
      }

      if (IMAGE_EXTENSIONS[extension]) {
        res.setHeader('Content-Type', IMAGE_EXTENSIONS[extension])
        res.setHeader('X-Content-Type-Options', 'nosniff')
        return res.send(buffer)
      }

      return res.status(415).json({
        success: false,
        message: 'This file type cannot be previewed. Download it instead.'
      })
    }

    const extension = path.extname(resource.original_path).toLowerCase()
    const fileStats = await stat(resource.original_path)

    if (!fileStats.isFile()) {
      return res.status(404).json({
        success: false,
        message: 'Resource file not found'
      })
    }

    if (isTextFile(resource.original_path)) {
      if (fileStats.size > MAX_PREVIEW_BYTES) {
        return res.status(413).json({
          success: false,
          message: 'This file is too large to preview. Download it instead.'
        })
      }

      res.setHeader(
        'Content-Type',
        extension === '.html' || extension === '.htm'
          ? 'text/html; charset=utf-8'
          : 'text/plain; charset=utf-8'
      )
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "sandbox allow-scripts")

      return createReadStream(resource.original_path).pipe(res)
    }

    if (IMAGE_EXTENSIONS[extension]) {
      res.setHeader('Content-Type', IMAGE_EXTENSIONS[extension])
      res.setHeader('X-Content-Type-Options', 'nosniff')
      return createReadStream(resource.original_path).pipe(res)
    }

    res.status(415).json({
      success: false,
      message: 'This file type cannot be previewed. Download it instead.'
    })
  } catch (error) {
    console.error('Resource preview error:', error)

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: 'Could not open this resource'
      })
    }
  }
})

export default router
