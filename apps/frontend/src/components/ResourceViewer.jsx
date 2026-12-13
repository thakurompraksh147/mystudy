import { useEffect, useMemo, useState } from 'react'

const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.jsx', '.ts', '.tsx',
  '.json', '.md', '.txt', '.sql', '.py', '.java', '.c',
  '.cpp', '.php', '.xml', '.yml', '.yaml', '.sh', '.ini',
  '.cfg', '.log', '.env'
])

const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.svg'
])

function getExtension(fileName = '') {
  const index = fileName.lastIndexOf('.')
  return index >= 0 ? fileName.slice(index).toLowerCase() : ''
}

function formatFileSize(bytes) {
  if (!bytes) return '0 Bytes'

  const units = ['Bytes', 'KB', 'MB', 'GB']
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  )

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`
}

function ResourceViewer({ resource, onClose }) {
  const [entries, setEntries] = useState([])
  const [activeEntry, setActiveEntry] = useState('')
  const [filter, setFilter] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const isZip = resource.resource_type === 'zip'
  const activeName = isZip ? activeEntry : resource.display_name
  const extension = getExtension(activeName)

  const isHtml = extension === '.html' || extension === '.htm'
  const isImage = IMAGE_EXTENSIONS.has(extension)
  const isText = TEXT_EXTENSIONS.has(extension)

  const viewUrl = useMemo(() => {
    const base = `/api/resources/${resource.id}/view`

    if (isZip && activeEntry) {
      return `${base}?path=${encodeURIComponent(activeEntry)}`
    }

    return base
  }, [resource.id, isZip, activeEntry])

  // Load the ZIP file list.
  useEffect(() => {
    if (!isZip) return

    let cancelled = false

    async function loadEntries() {
      try {
        setLoading(true)
        setError('')

        const response = await fetch(`/api/resources/${resource.id}/entries`)
        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.message || 'Could not read ZIP archive')
        }

        if (!cancelled) {
          setEntries(data.entries)
          setActiveEntry(data.entries[0]?.name || '')
        }
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadEntries()

    return () => {
      cancelled = true
    }
  }, [isZip, resource.id])

  // Load text previews for code/text files.
  useEffect(() => {
    if ((isZip && !activeEntry) || isHtml || isImage || !isText) {
      return
    }

    let cancelled = false

    async function loadText() {
      try {
        setLoading(true)
        setError('')

        const response = await fetch(viewUrl)

        if (!response.ok) {
          const data = await response.json().catch(() => ({}))
          throw new Error(data.message || 'Could not preview this file')
        }

        const content = await response.text()

        if (!cancelled) setText(content)
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadText()

    return () => {
      cancelled = true
    }
  }, [viewUrl, isZip, activeEntry, isHtml, isImage, isText])

  const filteredEntries = useMemo(() => {
    const query = filter.trim().toLowerCase()

    if (!query) return entries

    return entries.filter(entry =>
      entry.name.toLowerCase().includes(query)
    )
  }, [entries, filter])

  function renderPreview() {
    if (error) {
      return <p className="text-red-400 py-10 text-center">{error}</p>
    }

    if (loading) {
      return <p className="text-slate-400 py-10 text-center">Loading preview...</p>
    }

    if (!activeName) {
      return <p className="text-slate-400 py-10 text-center">Select a file to preview.</p>
    }

    if (isHtml) {
      return (
        <iframe
          key={viewUrl}
          src={viewUrl}
          title={activeName}
          sandbox="allow-scripts"
          className="w-full h-[70vh] bg-white rounded-lg border border-slate-700"
        />
      )
    }

    if (isImage) {
      return (
        <div className="bg-slate-800 rounded-lg p-4 flex justify-center">
          <img
            src={viewUrl}
            alt={activeName}
            className="max-h-[70vh] max-w-full rounded"
          />
        </div>
      )
    }

    if (isText) {
      return (
        <pre className="bg-slate-950 border border-slate-800 rounded-lg p-4 overflow-auto max-h-[70vh] text-xs md:text-sm text-slate-200 whitespace-pre-wrap">
          {text || 'Empty file'}
        </pre>
      )
    }

    return (
      <div className="py-12 text-center">
        <p className="text-slate-400 mb-4">
          This file type cannot be previewed in the browser.
        </p>

        <a
          href={`/api/resources/${resource.id}/download`}
          className="inline-block bg-blue-600 hover:bg-blue-500 px-5 py-3 rounded-lg"
        >
          Download file
        </a>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center p-3 md:p-8 overflow-y-auto">
      <div className="w-full max-w-6xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl">
        <div className="flex items-start justify-between gap-4 p-5 border-b border-slate-800">
          <div className="min-w-0">
            <p className="text-blue-400 text-xs uppercase tracking-wide">
              {resource.resource_type} · {resource.sectionTitle}
            </p>

            <h2 className="text-lg md:text-xl font-semibold truncate mt-1">
              {activeName || resource.display_name}
            </h2>

            <p className="text-slate-400 text-sm mt-1">
              {formatFileSize(resource.file_size)}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`/api/resources/${resource.id}/download`}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm"
            >
              Download
            </a>

            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700"
            >
              Close
            </button>
          </div>
        </div>

        <div className="p-5">
          {isZip ? (
            <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-4">
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 max-h-[70vh] overflow-y-auto">
                <input
                  value={filter}
                  onChange={event => setFilter(event.target.value)}
                  placeholder="Filter files..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-sm mb-3"
                />

                {entries.length === 0 && !loading && (
                  <p className="text-slate-500 text-sm">
                    This ZIP archive is empty.
                  </p>
                )}

                <div className="space-y-1">
                  {filteredEntries.map(entry => (
                    <button
                      key={entry.name}
                      onClick={() => setActiveEntry(entry.name)}
                      className={`w-full text-left px-2 py-1.5 rounded text-sm truncate transition ${
                        activeEntry === entry.name
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                      title={entry.name}
                    >
                      {entry.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0">{renderPreview()}</div>
            </div>
          ) : (
            renderPreview()
          )}
        </div>
      </div>
    </div>
  )
}

export default ResourceViewer
