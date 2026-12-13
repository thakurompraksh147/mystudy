/* Non-destructive API smoke test for the MyStudy backend. */

const BASE = 'http://localhost:3001'

const results = []

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail })

  if (!condition) {
    throw new Error(`FAILED: ${name}${detail ? ` — ${detail}` : ''}`)
  }

  console.log(`ok - ${name}`)
}

async function json(path, options) {
  const response = await fetch(`${BASE}${path}`, options)
  const data = await response.json()

  return { response, data }
}

function postJson(path, body, method = 'POST') {
  return json(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
}

// 1. Health
{
  const { response, data } = await json('/api/health')
  check('health endpoint', response.ok && data.database === 'Connected')
}

// 2. Courses + progress
const courses = (await json('/api/courses')).data.courses
check('course list', Array.isArray(courses) && courses.length > 0)

const overview = (await json('/api/progress/overview')).data
check('progress overview', overview.success && overview.totals.totalMedia > 0)
check(
  'overview course progress shape',
  overview.courses.every(course =>
    typeof course.progress.percent === 'number'
  )
)

const target = overview.continueLearning
check('continue-learning item', Boolean(target), 'no unfinished media found')

// 3. Completion toggle (reverted afterwards)
{
  const before = await json(`/api/media/${target.sectionMediaId}/progress`)
  check('media progress get', before.response.ok)

  await postJson(`/api/media/${target.sectionMediaId}/complete`, { completed: true }, 'PUT')
  const marked = await json(`/api/media/${target.sectionMediaId}/progress`)
  check('mark complete', marked.data.progress.completed === true)

  const sectionContent = (await json(`/api/sections/${target.sectionId}/content`)).data
  const media = [...sectionContent.videos, ...sectionContent.pdfs].find(
    item => item.sectionMediaId === target.sectionMediaId
  )
  check('section content completed flag', media?.completed === true)

  await postJson(`/api/media/${target.sectionMediaId}/complete`, { completed: false }, 'PUT')
  const unmarked = await json(`/api/media/${target.sectionMediaId}/progress`)
  check('mark not complete', unmarked.data.progress.completed === false)
}

// 4. Resources (zip listing + preview + download headers)
{
  let resource = null
  const sections = (await json(`/api/courses/${target.courseId}/sections`)).data.sections

  for (const section of sections) {
    const content = (await json(`/api/sections/${section.id}/content`)).data

    if (content.resources.length > 0) {
      resource = content.resources[0]
      break
    }
  }

  check('resource found', Boolean(resource))

  if (resource) {
    const download = await fetch(`${BASE}/api/resources/${resource.id}/download`, {
      redirect: 'manual'
    })
    check('resource download responds', download.status === 200)

    if (resource.resource_type === 'zip') {
      const entries = await json(`/api/resources/${resource.id}/entries`)
      check('zip entries list', entries.response.ok && Array.isArray(entries.data.entries))

      const textEntry = entries.data.entries.find(entry =>
        /\.(js|json|md|txt|css|html|py|sql|xml)$/i.test(entry.name)
      )

      if (textEntry) {
        const view = await fetch(
          `${BASE}/api/resources/${resource.id}/view?path=${encodeURIComponent(textEntry.name)}`
        )
        check('zip entry preview', view.ok, `status ${view.status}`)
      }
    } else {
      const view = await fetch(`${BASE}/api/resources/${resource.id}/view`)
      check('resource preview', view.ok || view.status === 415, `status ${view.status}`)
    }
  }
}

// 5. Import jobs list
{
  const { response, data } = await json('/api/import/jobs')
  check('import jobs list', response.ok && Array.isArray(data.jobs))
}

// 6. Course + section management (temporary data)
{
  const created = await postJson('/api/courses', {
    title: `__smoke_test_${Date.now()}`,
    description: 'temporary',
    category: 'test'
  })
  check('course create', created.response.status === 201)

  const courseId = created.data.course.id

  const updated = await postJson(
    `/api/courses/${courseId}`,
    { title: '__smoke_test_renamed', category: 'test' },
    'PUT'
  )
  check('course update', updated.response.ok && updated.data.course.title === '__smoke_test_renamed')

  const sectionCreated = await postJson(`/api/courses/${courseId}/sections`, {
    title: '__section_one'
  })
  check('section create', sectionCreated.response.status === 201)

  const sectionId = sectionCreated.data.section.id

  const renamed = await postJson(
    `/api/sections/${sectionId}`,
    { title: '__section_renamed' },
    'PUT'
  )
  check('section rename', renamed.response.ok && renamed.data.section.title === '__section_renamed')

  const second = await postJson(`/api/courses/${courseId}/sections`, {
    title: '__section_two'
  })
  check('second section create', second.response.status === 201)

  const move = await postJson(
    `/api/sections/${second.data.section.id}/move`,
    { direction: 'up' }
  )
  check('section move', move.response.ok && move.data.moved === true)

  const progress = await json(`/api/courses/${courseId}/progress`)
  check('course progress endpoint', progress.response.ok && progress.data.progress.totalSections === 2)

  const deletedSection = await json(`/api/sections/${sectionId}`, { method: 'DELETE' })
  check('section delete', deletedSection.response.ok)

  const deletedCourse = await json(`/api/courses/${courseId}`, { method: 'DELETE' })
  check('course delete', deletedCourse.response.ok)

  const missing = await json(`/api/courses/${courseId}/progress`)
  check('deleted course is gone', missing.response.status === 404)
}

console.log(`\n${results.length} checks passed.`)
