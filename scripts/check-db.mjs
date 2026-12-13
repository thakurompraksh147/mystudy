
import Database from 'better-sqlite3'

const db = new Database('./apps/backend/data/mystudy.db')

const tables = db.prepare(`
  SELECT name
  FROM sqlite_master
  WHERE type = 'table'
    AND name NOT LIKE 'sqlite_%'
  ORDER BY name
`).all()

console.log('\nMyStudy Database Tables:\n')
console.table(tables)

console.log(`Total tables: ${tables.length}`)

db.close()
