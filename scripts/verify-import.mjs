
import db from '../apps/backend/src/database/db.js';

const courseId = 2;
const jobId = 2;

const course = db.prepare(`
  SELECT id, title
  FROM courses
  WHERE id = ?
`).get(courseId);

const sectionCount = db.prepare(`
  SELECT COUNT(*) AS total
  FROM sections
  WHERE course_id = ?
`).get(courseId);

const mediaCounts = db.prepare(`
  SELECT
    ma.media_type,
    COUNT(DISTINCT ma.id) AS total
  FROM sections s
  JOIN section_media sm ON sm.section_id = s.id
  JOIN media_assets ma ON ma.id = sm.media_id
  WHERE s.course_id = ?
  GROUP BY ma.media_type
`).all(courseId);

const resourceCounts = db.prepare(`
  SELECT
    sr.resource_type,
    COUNT(*) AS total
  FROM sections s
  JOIN section_resources sr ON sr.section_id = s.id
  WHERE s.course_id = ?
  GROUP BY sr.resource_type
`).all(courseId);

const resourceTotal = resourceCounts.reduce(
  (sum, item) => sum + item.total,
  0
);

const pending = db.prepare(`
  SELECT COUNT(*) AS total
  FROM import_candidates
  WHERE job_id = ?
    AND decision = 'pending'
`).get(jobId);

const duplicateMedia = db.prepare(`
  SELECT COUNT(*) AS total
  FROM (
    SELECT section_id, media_id
    FROM section_media
    GROUP BY section_id, media_id
    HAVING COUNT(*) > 1
  )
`).get();

const duplicateResources = db.prepare(`
  SELECT COUNT(*) AS total
  FROM (
    SELECT section_id, original_path
    FROM section_resources
    GROUP BY section_id, original_path
    HAVING COUNT(*) > 1
  )
`).get();

console.log('\nCOURSE');
console.log(course);

console.log('\nSECTION COUNT');
console.log(sectionCount.total);

console.log('\nVIDEO AND PDF COUNTS');
console.table(mediaCounts);

console.log('\nRESOURCE COUNTS');
console.table(resourceCounts);

console.log('\nTOTAL RESOURCES');
console.log(resourceTotal);

console.log('\nPENDING FILES');
console.log(pending.total);

console.log('\nDUPLICATE CHECK');
console.log({
  duplicateMediaAssociations: duplicateMedia.total,
  duplicateResources: duplicateResources.total
});

db.close();
