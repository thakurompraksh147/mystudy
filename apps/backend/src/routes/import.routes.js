
import { Router } from 'express'
import fs from 'node:fs/promises'
import path from 'node:path'
import db from '../database/db.js'

const router = Router()

// Supported file extensions.
const extensions = {
  video: [
    '.mp4', '.mkv', '.mov', '.avi',
    '.webm', '.m4v', '.wmv'
  ],
  pdf: ['.pdf'],
  zip: ['.zip'],
  html: ['.html', '.htm'],
  code: [
    '.js', '.jsx', '.ts', '.tsx',
    '.py', '.java', '.cpp', '.c',
    '.css', '.json', '.sql',
    '.php', '.xml', '.md', '.txt'
  ]
}

// Detect file type.
function getFileType(fileName) {
  const ext = path.extname(fileName).toLowerCase()

  for (const [type, supportedExtensions] of Object.entries(extensions)) {
    if (supportedExtensions.includes(ext)) {
      return type
    }
  }

  return 'other'
}

// Organize files into four categories.
function getCategory(fileType) {
  switch (fileType) {
    case 'video':
      return 'videos'
    case 'pdf':
      return 'pdfs'
    case 'zip':
      return 'zipFiles'
    default:
      return 'otherResources'
  }
}

// Natural sorting: 2 comes before 10.
function naturalSort(a, b) {
  return a.localeCompare(b, undefined, {
    numeric: true,
    sensitivity: 'base'
  })
}

// Recursively scan a directory.
async function scanDirectory(rootPath) {
  const files = []

  const ignoredDirectories = new Set([
    'node_modules',
    '.git',
    '.venv',
    'venv',
    '__pycache__',
    'dist',
    'build'
  ])

  async function walk(currentPath, depth = 0) {
    if (depth > 15) {
      return
    }

    const entries = await fs.readdir(currentPath, {
      withFileTypes: true
    })

    entries.sort((a, b) => naturalSort(a.name, b.name))

    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue
      }

      const fullPath = path.join(currentPath, entry.name)

      // Do not follow symbolic links.
      if (entry.isSymbolicLink()) {
        continue
      }

      if (entry.isDirectory()) {
        if (ignoredDirectories.has(entry.name)) {
          continue
        }

        await walk(fullPath, depth + 1)
      } else if (entry.isFile()) {
        const stats = await fs.stat(fullPath)

        files.push({
          filePath: fullPath,
          fileName: entry.name,
          fileType: getFileType(entry.name),
          fileSize: stats.size,
          lastModified: stats.mtime.toISOString()
        })

        if (files.length > 5000) {
          throw new Error(
            'Folder contains more than 5000 files. Please choose a smaller folder.'
          )
        }
      }
    }
  }

  await walk(rootPath)

  return files
}

// Validate import job ID.
function getValidJobId(req, res) {
  const jobId = Number(req.params.jobId)

  if (!Number.isInteger(jobId) || jobId <= 0) {
    res.status(400).json({
      success: false,
      message: 'Invalid import job ID'
    })

    return null
  }

  return jobId
}

// GET: Recent import jobs.
router.get('/jobs', (req, res) => {
  try {
    const jobs = db.prepare(`
      SELECT
        j.*,
        COUNT(c.id) AS total_files,
        COALESCE(SUM(c.decision = 'accepted'), 0) AS accepted_files,
        COALESCE(SUM(c.decision = 'pending'), 0) AS pending_files,
        COALESCE(SUM(c.decision = 'ignored'), 0) AS ignored_files
      FROM import_jobs j
      LEFT JOIN import_candidates c ON c.job_id = j.id
      GROUP BY j.id
      ORDER BY j.created_at DESC, j.id DESC
      LIMIT 20
    `).all()

    res.json({
      success: true,
      count: jobs.length,
      jobs: jobs.map(job => ({
        ...job,
        courseName: path.basename(job.root_path)
      }))
    })
  } catch (error) {
    console.error('Import jobs list error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve import jobs'
    })
  }
})

// GET: Import job summary.
router.get('/jobs/:jobId', (req, res) => {
  try {
    const jobId = getValidJobId(req, res)

    if (jobId === null) return

    const job = db.prepare(`
      SELECT *
      FROM import_jobs
      WHERE id = ?
    `).get(jobId)

    if (!job) {
      return res.status(404).json({
        success: false,
        message: 'Import job not found'
      })
    }

    const fileCounts = db.prepare(`
      SELECT file_type, COUNT(*) AS count
      FROM import_candidates
      WHERE job_id = ?
      GROUP BY file_type
      ORDER BY file_type
    `).all(jobId)

    const pendingFiles = db.prepare(`
      SELECT COUNT(*) AS count
      FROM import_candidates
      WHERE job_id = ?
        AND decision = 'pending'
    `).get(jobId).count

    res.json({
      success: true,
      job,
      totalFiles: fileCounts.reduce(
        (total, item) => total + item.count,
        0
      ),
      pendingFiles,
      fileCounts
    })
  } catch (error) {
    console.error('Import job error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve import job'
    })
  }
})

// GET: Section-based import preview.
router.get('/jobs/:jobId/preview', (req, res) => {
  try {
    const jobId = getValidJobId(req, res)

    if (jobId === null) return

    const job = db.prepare(`
      SELECT *
      FROM import_jobs
      WHERE id = ?
    `).get(jobId)

    if (!job) {
      return res.status(404).json({
        success: false,
        message: 'Import job not found'
      })
    }

    const candidates = db.prepare(`
      SELECT
        id,
        file_path,
        file_name,
        file_type,
        file_size,
        last_modified,
        suggested_section,
        decision
      FROM import_candidates
      WHERE job_id = ?
      ORDER BY file_path COLLATE NOCASE ASC
    `).all(jobId)

    const sectionMap = new Map()

    for (const candidate of candidates) {
      const sectionName =
        candidate.suggested_section || 'Uncategorized Files'

      if (!sectionMap.has(sectionName)) {
        sectionMap.set(sectionName, {
          name: sectionName,
          isUncategorized: !candidate.suggested_section,
          files: {
            videos: [],
            pdfs: [],
            zipFiles: [],
            otherResources: []
          },
          counts: {
            videos: 0,
            pdfs: 0,
            zipFiles: 0,
            otherResources: 0,
            total: 0
          }
        })
      }

      const section = sectionMap.get(sectionName)
      const category = getCategory(candidate.file_type)

      const file = {
        id: candidate.id,
        fileName: candidate.file_name,
        filePath: candidate.file_path,
        fileType: candidate.file_type,
        fileSize: candidate.file_size,
        lastModified: candidate.last_modified,
        decision: candidate.decision
      }

      section.files[category].push(file)
      section.counts[category]++
      section.counts.total++
    }

    const sections = [...sectionMap.values()]

    // Sort sections naturally, keeping uncategorized files last.
    sections.sort((a, b) => {
      if (a.isUncategorized) return 1
      if (b.isUncategorized) return -1

      return naturalSort(a.name, b.name)
    })

    // Sort files naturally within every category.
    for (const section of sections) {
      for (const category of Object.keys(section.files)) {
        section.files[category].sort((a, b) =>
          naturalSort(a.fileName, b.fileName)
        )
      }
    }

    const summary = {
      totalFiles: candidates.length,
      totalSections: sections.filter(
        section => !section.isUncategorized
      ).length,
      totalVideos: 0,
      totalPDFs: 0,
      totalZIPFiles: 0,
      totalOtherResources: 0
    }

    for (const section of sections) {
      summary.totalVideos += section.counts.videos
      summary.totalPDFs += section.counts.pdfs
      summary.totalZIPFiles += section.counts.zipFiles
      summary.totalOtherResources += section.counts.otherResources
    }

    res.json({
      success: true,
      jobId,
      courseName: path.basename(job.root_path),
      summary,
      sections
    })
  } catch (error) {
    console.error('Section import preview error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to generate section import preview'
    })
  }
})

// GET: Retrieve candidates with pagination.
router.get('/jobs/:jobId/candidates', (req, res) => {
  try {
    const jobId = getValidJobId(req, res)

    if (jobId === null) return

    const job = db.prepare(`
      SELECT id
      FROM import_jobs
      WHERE id = ?
    `).get(jobId)

    if (!job) {
      return res.status(404).json({
        success: false,
        message: 'Import job not found'
      })
    }

    const requestedLimit = Number(req.query.limit ?? 100)
    const requestedOffset = Number(req.query.offset ?? 0)

    if (
      !Number.isInteger(requestedLimit) ||
      requestedLimit < 1 ||
      !Number.isInteger(requestedOffset) ||
      requestedOffset < 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid pagination values'
      })
    }

    const limit = Math.min(requestedLimit, 200)
    const offset = requestedOffset

    const total = db.prepare(`
      SELECT COUNT(*) AS count
      FROM import_candidates
      WHERE job_id = ?
    `).get(jobId).count

    const candidates = db.prepare(`
      SELECT *
      FROM import_candidates
      WHERE job_id = ?
      ORDER BY file_path COLLATE NOCASE ASC
      LIMIT ? OFFSET ?
    `).all(jobId, limit, offset)

    res.json({
      success: true,
      total,
      limit,
      offset,
      hasMore: offset + candidates.length < total,
      candidates
    })
  } catch (error) {
    console.error('Import candidates error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve import candidates'
    })
  }
})

// POST: Scan a course folder.
router.post('/scan', async (req, res) => {
  try {
    const { rootPath } = req.body

    if (!rootPath || typeof rootPath !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Folder path is required'
      })
    }

    const absolutePath = path.resolve(rootPath)

    const folderStats = await fs.stat(absolutePath)

    if (!folderStats.isDirectory()) {
      return res.status(400).json({
        success: false,
        message: 'The selected path is not a folder'
      })
    }

    const files = await scanDirectory(absolutePath)

    const courseName = path.basename(absolutePath)

    const createImport = db.transaction(() => {
      const jobResult = db.prepare(`
        INSERT INTO import_jobs (
          root_path,
          status,
          scanned_at
        )
        VALUES (?, 'review', ?)
      `).run(
        absolutePath,
        new Date().toISOString()
      )

      const jobId = jobResult.lastInsertRowid

      const insertCandidate = db.prepare(`
        INSERT INTO import_candidates (
          job_id,
          file_path,
          file_name,
          file_type,
          file_size,
          last_modified,
          suggested_course,
          suggested_section,
          suggested_lesson,
          decision
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `)

      for (const file of files) {
        const relativePath = path.relative(
          absolutePath,
          file.filePath
        )

        const pathParts = relativePath.split(path.sep)

        // The first directory inside the course is the section.
        // Nested directories remain part of that same section.
        const sectionName =
          pathParts.length > 1 ? pathParts[0] : null

        insertCandidate.run(
          jobId,
          file.filePath,
          file.fileName,
          file.fileType,
          file.fileSize,
          file.lastModified,
          courseName,
          sectionName,
          path.parse(file.fileName).name
        )
      }

      return jobId
    })

    const jobId = createImport()

    const fileCounts = {
      videos: files.filter(f => f.fileType === 'video').length,
      pdfs: files.filter(f => f.fileType === 'pdf').length,
      zipFiles: files.filter(f => f.fileType === 'zip').length,
      otherResources: files.filter(
        f => !['video', 'pdf', 'zip'].includes(f.fileType)
      ).length
    }

    res.status(201).json({
      success: true,
      message: 'Course folder scanned successfully',
      jobId,
      courseName,
      totalFiles: files.length,
      fileCounts
    })
  } catch (error) {
    console.error('Import scan error:', error)

    res.status(500).json({
      success: false,
      message: error.message || 'Failed to scan folder'
    })
  }
})


// POST: Import selected sections into an existing or new course.
router.post('/jobs/:jobId/import', (req, res) => {
  try {
    const jobId = getValidJobId(req, res)

    if (jobId === null) return

    const { sectionNames } = req.body

    if (
      !Array.isArray(sectionNames) ||
      sectionNames.length === 0 ||
      sectionNames.some(name =>
        typeof name !== 'string' || !name.trim()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one valid section'
      })
    }

    const job = db.prepare(`
      SELECT *
      FROM import_jobs
      WHERE id = ?
    `).get(jobId)

    if (!job) {
      return res.status(404).json({
        success: false,
        message: 'Import job not found'
      })
    }

    const courseName = path.basename(job.root_path)

    // Remove duplicate section names from the request.
    const selectedNames = [
      ...new Map(
        sectionNames.map(name => [
          name.trim().toLowerCase(),
          name.trim()
        ])
      ).values()
    ]

    // Confirm that every selected section belongs to this import job.
    const availableSections = db.prepare(`
      SELECT DISTINCT suggested_section
      FROM import_candidates
      WHERE job_id = ?
        AND suggested_section IS NOT NULL
    `).all(jobId).map(row => row.suggested_section)

    const availableMap = new Map(
      availableSections.map(name => [
        name.toLowerCase(),
        name
      ])
    )

    const invalidSections = selectedNames.filter(
      name => !availableMap.has(name.toLowerCase())
    )

    if (invalidSections.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'One or more selected sections were not found',
        invalidSections
      })
    }

    const result = db.transaction(() => {
      const now = new Date().toISOString()

      // Reuse an existing course with the same title.
      let course = db.prepare(`
        SELECT id, title
        FROM courses
        WHERE title = ? COLLATE NOCASE
        LIMIT 1
      `).get(courseName)

      let courseCreated = false

      if (!course) {
        const created = db.prepare(`
          INSERT INTO courses (
            title,
            creation_source,
            created_at,
            updated_at
          )
          VALUES (?, 'import', ?, ?)
        `).run(courseName, now, now)

        course = {
          id: Number(created.lastInsertRowid),
          title: courseName
        }

        courseCreated = true
      }

      const findSection = db.prepare(`
        SELECT id, title
        FROM sections
        WHERE course_id = ?
          AND title = ? COLLATE NOCASE
        LIMIT 1
      `)

      const createSection = db.prepare(`
        INSERT INTO sections (
          course_id,
          title,
          position,
          created_at
        )
        VALUES (
          ?,
          ?,
          (
            SELECT COALESCE(MAX(position), -1) + 1
            FROM sections
            WHERE course_id = ?
          ),
          ?
        )
      `)

      const insertMedia = db.prepare(`
        INSERT OR IGNORE INTO media_assets (
          file_path,
          media_type,
          file_size,
          last_modified,
          created_at
        )
        VALUES (?, ?, ?, ?, ?)
      `)

      const findMedia = db.prepare(`
        SELECT id
        FROM media_assets
        WHERE file_path = ?
      `)

      const findSectionMedia = db.prepare(`
        SELECT id
        FROM section_media
        WHERE section_id = ?
          AND media_id = ?
      `)

      const insertSectionMedia = db.prepare(`
        INSERT OR IGNORE INTO section_media (
          section_id,
          media_id,
          position
        )
        VALUES (
          ?,
          ?,
          (
            SELECT COALESCE(MAX(position), -1) + 1
            FROM section_media
            WHERE section_id = ?
          )
        )
      `)

      const findResource = db.prepare(`
        SELECT id
        FROM section_resources
        WHERE section_id = ?
          AND original_path = ?
      `)

      const insertResource = db.prepare(`
        INSERT OR IGNORE INTO section_resources (
          section_id,
          resource_type,
          original_path,
          display_name,
          file_size,
          last_modified,
          extraction_status,
          position
        )
        VALUES (
          ?, ?, ?, ?, ?, ?, 'not_extracted',
          (
            SELECT COALESCE(MAX(position), -1) + 1
            FROM section_resources
            WHERE section_id = ?
          )
        )
      `)

      const markAccepted = db.prepare(`
        UPDATE import_candidates
        SET decision = 'accepted',
            media_asset_id = ?
        WHERE id = ?
      `)

      const importedSections = []
      let addedSections = 0
      let reusedSections = 0
      let importedVideos = 0
      let importedPDFs = 0
      let importedResources = 0
      let skippedFiles = 0

      for (const requestedName of selectedNames) {
        const sectionName = availableMap.get(
          requestedName.toLowerCase()
        )

        let section = findSection.get(
          course.id,
          sectionName
        )

        if (section) {
          reusedSections++
        } else {
          const created = createSection.run(
            course.id,
            sectionName,
            course.id,
            now
          )

          section = {
            id: Number(created.lastInsertRowid),
            title: sectionName
          }

          addedSections++
        }

        const candidates = db.prepare(`
          SELECT *
          FROM import_candidates
          WHERE job_id = ?
            AND suggested_section = ?
            AND decision = 'pending'
          ORDER BY file_path COLLATE NOCASE ASC
        `).all(jobId, sectionName)

        for (const candidate of candidates) {
          if (
            candidate.file_type === 'video' ||
            candidate.file_type === 'pdf'
          ) {
            insertMedia.run(
              candidate.file_path,
              candidate.file_type,
              candidate.file_size,
              candidate.last_modified,
              now
            )

            const media = findMedia.get(candidate.file_path)

            const existingAssociation = findSectionMedia.get(
              section.id,
              media.id
            )

            if (existingAssociation) {
              skippedFiles++
            } else {
              insertSectionMedia.run(
                section.id,
                media.id,
                section.id
              )

              if (candidate.file_type === 'video') {
                importedVideos++
              } else {
                importedPDFs++
              }
            }

            markAccepted.run(media.id, candidate.id)
          } else {
            const resourceType = [
              'zip',
              'html',
              'code'
            ].includes(candidate.file_type)
              ? candidate.file_type
              : 'other'

            const existingResource = findResource.get(
              section.id,
              candidate.file_path
            )

            if (existingResource) {
              skippedFiles++
            } else {
              insertResource.run(
                section.id,
                resourceType,
                candidate.file_path,
                candidate.file_name,
                candidate.file_size,
                candidate.last_modified,
                section.id
              )

              importedResources++
            }

            markAccepted.run(null, candidate.id)
          }
        }

        importedSections.push({
          id: section.id,
          name: section.title
        })
      }

      const pendingCount = db.prepare(`
        SELECT COUNT(*) AS count
        FROM import_candidates
        WHERE job_id = ?
          AND decision = 'pending'
      `).get(jobId).count

      db.prepare(`
        UPDATE import_jobs
        SET status = ?
        WHERE id = ?
      `).run(
        pendingCount === 0 ? 'completed' : 'review',
        jobId
      )

      return {
        course: {
          id: course.id,
          title: course.title,
          created: courseCreated
        },
        sections: importedSections,
        addedSections,
        reusedSections,
        importedVideos,
        importedPDFs,
        importedResources,
        skippedFiles,
        pendingFiles: pendingCount
      }
    })()

    res.json({
      success: true,
      message: 'Selected sections imported successfully',
      ...result
    })
  } catch (error) {
    console.error('Section import error:', error)

    res.status(500).json({
      success: false,
      message: 'Failed to import selected sections'
    })
  }
})


export default router
