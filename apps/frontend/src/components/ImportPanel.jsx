import { useEffect, useState } from 'react'

function formatCount(count, label) {
  return `${count} ${label}${count === 1 ? '' : 's'}`
}

function ImportPanel({ onImported }) {
  const [folderPath, setFolderPath] = useState('')
  const [job, setJob] = useState(null)
  const [preview, setPreview] = useState(null)
  const [selectedSections, setSelectedSections] = useState([])
  const [recentJobs, setRecentJobs] = useState([])
  const [scanning, setScanning] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  async function loadRecentJobs() {
    try {
      const response = await fetch('/api/import/jobs')
      const data = await response.json()

      if (response.ok) {
        setRecentJobs(data.jobs)
      }
    } catch {
      // Recent jobs are optional; ignore failures.
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadRecentJobs()
  }, [])

  async function loadPreview(jobId) {
    setError('')
    setResult(null)

    const response = await fetch(`/api/import/jobs/${jobId}/preview`)
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.message || 'Failed to load import preview')
    }

    setJob({
      id: jobId,
      courseName: data.courseName,
      rootPath: null
    })
    setPreview(data)
    setSelectedSections(
      data.sections
        .filter(section => !section.isUncategorized)
        .map(section => section.name)
    )
  }

  async function handleScan(event) {
    event.preventDefault()

    try {
      setScanning(true)
      setError('')
      setResult(null)
      setPreview(null)
      setJob(null)

      const response = await fetch('/api/import/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ rootPath: folderPath })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to scan folder')
      }

      await loadPreview(data.jobId)
      await loadRecentJobs()
    } catch (err) {
      setError(err.message)
    } finally {
      setScanning(false)
    }
  }

  async function handleImport() {
    if (!job || selectedSections.length === 0) return

    try {
      setImporting(true)
      setError('')
      setResult(null)

      const response = await fetch(
        `/api/import/jobs/${job.id}/import`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            sectionNames: selectedSections
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to import sections')
      }

      setResult(data)
      await loadRecentJobs()

      if (onImported) {
        await onImported()
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setImporting(false)
    }
  }

  function toggleSection(name) {
    setSelectedSections(previous =>
      previous.includes(name)
        ? previous.filter(item => item !== name)
        : [...previous, name]
    )
  }

  const importableSections = preview
    ? preview.sections.filter(section => !section.isUncategorized)
    : []

  const allSelected =
    importableSections.length > 0 &&
    selectedSections.length === importableSections.length

  return (
    <div className="space-y-8">
      {/* Scan a folder */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h2 className="text-xl font-semibold mb-2">
          Import a Course Folder
        </h2>

        <p className="text-slate-400 text-sm mb-5">
          MyStudy scans the folder without moving any files. The first
          subfolder inside it becomes a section, and videos, PDFs and
          resources are grouped automatically.
        </p>

        <form onSubmit={handleScan} className="flex flex-col md:flex-row gap-3">
          <input
            value={folderPath}
            onChange={event => setFolderPath(event.target.value)}
            placeholder="e.g. C:\Users\you\Downloads\nodejs-the-complete-guide"
            required
            className="flex-1 bg-slate-800 border border-slate-700 rounded-lg p-3"
          />

          <button
            disabled={scanning}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-6 py-3 rounded-lg"
          >
            {scanning ? 'Scanning...' : 'Scan Folder'}
          </button>
        </form>

        {error && (
          <p className="mt-4 bg-red-950 text-red-300 p-3 rounded-lg text-sm">
            {error}
          </p>
        )}
      </section>

      {/* Preview */}
      {preview && (
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <div className="flex flex-wrap justify-between items-start gap-4 mb-5">
            <div>
              <p className="text-blue-400 text-sm">IMPORT PREVIEW</p>

              <h3 className="text-2xl font-semibold mt-1">
                {preview.courseName}
              </h3>

              <p className="text-slate-400 text-sm mt-2">
                {formatCount(preview.summary.totalSections, 'section')} ·{' '}
                {formatCount(preview.summary.totalVideos, 'video')} ·{' '}
                {formatCount(preview.summary.totalPDFs, 'PDF')} ·{' '}
                {formatCount(preview.summary.totalZIPFiles, 'ZIP file')} ·{' '}
                {formatCount(preview.summary.totalOtherResources, 'other resource')}
              </p>
            </div>

            <button
              onClick={() =>
                setSelectedSections(
                  allSelected ? [] : importableSections.map(item => item.name)
                )
              }
              className="bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg text-sm"
            >
              {allSelected ? 'Clear Selection' : 'Select All'}
            </button>
          </div>

          <div className="space-y-3">
            {preview.sections.map(section => {
              const selected = selectedSections.includes(section.name)

              return (
                <label
                  key={section.name}
                  className={`flex items-start gap-4 p-4 rounded-lg border transition ${
                    section.isUncategorized
                      ? 'border-amber-900 bg-amber-950/30 cursor-not-allowed'
                      : selected
                        ? 'border-blue-500 bg-slate-800 cursor-pointer'
                        : 'border-slate-700 bg-slate-950 cursor-pointer hover:border-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={section.isUncategorized}
                    onChange={() => toggleSection(section.name)}
                    className="mt-1 accent-blue-500"
                  />

                  <div className="flex-1 min-w-0">
                    <p className="font-medium">
                      {section.name}
                      {section.isUncategorized && (
                        <span className="ml-2 text-amber-400 text-xs">
                          (files in the course root can&apos;t be imported)
                        </span>
                      )}
                    </p>

                    <p className="text-slate-400 text-sm mt-1">
                      {formatCount(section.counts.videos, 'video')} ·{' '}
                      {formatCount(section.counts.pdfs, 'PDF')} ·{' '}
                      {formatCount(section.counts.zipFiles, 'ZIP file')} ·{' '}
                      {formatCount(section.counts.otherResources, 'other resource')}
                    </p>
                  </div>
                </label>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 mt-6 pt-5 border-t border-slate-800">
            <p className="text-slate-400 text-sm">
              {selectedSections.length} of {importableSections.length} sections selected
            </p>

            <button
              onClick={handleImport}
              disabled={importing || selectedSections.length === 0}
              className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-6 py-3 rounded-lg"
            >
              {importing
                ? 'Importing...'
                : `Import ${selectedSections.length} Section${selectedSections.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </section>
      )}

      {/* Import result */}
      {result && (
        <section className="bg-emerald-950/40 border border-emerald-800 rounded-xl p-6">
          <h3 className="text-lg font-semibold text-emerald-300 mb-2">
            Import completed
          </h3>

          <p className="text-slate-300 text-sm">
            Course “{result.course.title}” {result.course.created ? 'created' : 'reused'} ·{' '}
            {result.addedSections} sections added · {result.reusedSections} reused ·{' '}
            {result.importedVideos} videos · {result.importedPDFs} PDFs ·{' '}
            {result.importedResources} resources · {result.skippedFiles} skipped
          </p>

          {result.pendingFiles > 0 && (
            <p className="text-amber-300 text-sm mt-2">
              {result.pendingFiles} files were not imported.
            </p>
          )}
        </section>
      )}

      {/* Recent jobs */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-lg font-semibold mb-4">Recent Scans</h3>

        {recentJobs.length === 0 ? (
          <p className="text-slate-400 text-sm">
            No folders have been scanned yet.
          </p>
        ) : (
          <div className="space-y-2">
            {recentJobs.map(recentJob => (
              <button
                key={recentJob.id}
                onClick={() =>
                  loadPreview(recentJob.id).catch(err => setError(err.message))
                }
                className="w-full flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 hover:border-blue-500 rounded-lg p-4 text-left"
              >
                <div className="min-w-0">
                  <p className="font-medium truncate">
                    {recentJob.courseName}
                  </p>
                  <p className="text-slate-500 text-xs truncate mt-1">
                    {recentJob.root_path}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-400 shrink-0">
                  <span>{recentJob.total_files} files</span>
                  <span>{recentJob.pending_files} pending</span>
                  <span className="uppercase text-blue-400">
                    {recentJob.status}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

export default ImportPanel
