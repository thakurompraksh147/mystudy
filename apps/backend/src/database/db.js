
import Database from 'better-sqlite3'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const currentFile = fileURLToPath(import.meta.url)
const currentDirectory = path.dirname(currentFile)

// Database storage directory
const dataDirectory = path.resolve(
  currentDirectory,
  '../../data'
)

fs.mkdirSync(dataDirectory, { recursive: true })

// Database file
const databasePath = path.join(
  dataDirectory,
  'mystudy.db'
)

const db = new Database(databasePath)

// SQLite configuration
db.pragma('foreign_keys = ON')
db.pragma('journal_mode = WAL')

// Available migrations, in order.
const migrations = [
  {
    version: 1,
    file: '001_initial_schema.sql'
  },
  {
    version: 2,
    file: '002_section_based_resources.sql'
  },
  {
    version: 3,
    file: '003_completion_tracking.sql'
  },
  {
    version: 4,
    file: '004_media_notes.sql'
  }
]

// Read current migration version.
const currentVersion = db.pragma(
  'user_version',
  { simple: true }
)

// Run pending migrations.
for (const migration of migrations) {
  const databaseVersion = db.pragma(
    'user_version',
    { simple: true }
  )

  if (databaseVersion >= migration.version) {
    continue
  }

  const migrationPath = path.join(
    currentDirectory,
    'migrations',
    migration.file
  )

  const migrationSQL = fs.readFileSync(
    migrationPath,
    'utf8'
  )

  const migrate = db.transaction(() => {
    db.exec(migrationSQL)

    db.pragma(
      `user_version = ${migration.version}`
    )
  })

  migrate()

  console.log(
    `MyStudy database migration ${migration.version} completed!`
  )
}

console.log('SQLite database connected!')

export default db
