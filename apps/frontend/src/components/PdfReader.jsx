
import { useCallback, useEffect, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker

function PdfReader({ pdf, onClose, completed = false, onToggleComplete }) {
  const canvasRef = useRef(null)
  const pdfDocumentRef = useRef(null)
  const renderTaskRef = useRef(null)
  const saveTimerRef = useRef(null)

  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [zoom, setZoom] = useState(1.4)
  const [pageInput, setPageInput] = useState('1')
  const [progressInitialized, setProgressInitialized] = useState(false)

  // Save the current page to the backend
  const saveProgress = useCallback(async page => {
    try {
      setSaving(true)

      await fetch(`/api/media/${pdf.sectionMediaId}/pdf-progress`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          pdfPage: page
        })
      })
    } catch (error) {
      console.error('Unable to save PDF progress:', error)
    } finally {
      setSaving(false)
    }
  }, [pdf.sectionMediaId])

  // Load PDF and retrieve saved page
  useEffect(() => {
    let cancelled = false

    async function loadPdf() {
      try {
        setLoading(true)
        setError('')

        const progressResponse = await fetch(
          `/api/media/${pdf.sectionMediaId}/pdf-progress`
        )

        if (!progressResponse.ok) {
          throw new Error('Unable to retrieve PDF progress')
        }

        const progress = await progressResponse.json()

        console.log('PDF saved progress:', progress)

        const loadingTask = pdfjsLib.getDocument({
            url: `/api/media/${pdf.sectionMediaId}/pdf`
        })

        const document = await loadingTask.promise

        if (cancelled) {
          return
        }

        pdfDocumentRef.current = document
        setTotalPages(document.numPages)

        const savedPage = Math.min(
          Math.max(progress.pdfPage || 1, 1),
          document.numPages
        )

        console.log('PDF page to restore:', savedPage)

        setCurrentPage(savedPage)
        setProgressInitialized(true)
      } catch (error) {
        console.error(error)
        if (!cancelled) {
          setError('Unable to load this PDF. Please try again.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadPdf()

    return () => {
        cancelled = true
        renderTaskRef.current?.cancel()
        pdfDocumentRef.current = null
    }
  }, [pdf.sectionMediaId])

  // Render the current PDF page
  useEffect(() => {
    let cancelled = false

    async function renderPage() {
      if (!pdfDocumentRef.current || !canvasRef.current) return

      try {
        renderTaskRef.current?.cancel()

        const page = await pdfDocumentRef.current.getPage(currentPage)

        if (cancelled) return

        const viewport = page.getViewport({ scale: zoom })
        const canvas = canvasRef.current
        const context = canvas.getContext('2d')

        canvas.width = viewport.width
        canvas.height = viewport.height

        const renderTask = page.render({
          canvasContext: context,
          viewport
        })

        renderTaskRef.current = renderTask
        await renderTask.promise
      } catch (error) {
        if (error.name !== 'RenderingCancelledException') {
          console.error('PDF rendering error:', error)
          setError('Unable to display this PDF page.')
        }
      }
    }

    renderPage()

    return () => {
      cancelled = true
    }
  }, [currentPage, totalPages, zoom])

  // Automatically save progress after page changes
  useEffect(() => {
    if (
        !progressInitialized ||
        !pdfDocumentRef.current ||
        loading
    ) return

    clearTimeout(saveTimerRef.current)

    saveTimerRef.current = setTimeout(() => {
      saveProgress(currentPage)
    }, 700)

    return () => clearTimeout(saveTimerRef.current)
  }, [currentPage, loading, progressInitialized, saveProgress])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPageInput(String(currentPage))
  }, [currentPage])

  function goToPreviousPage() {
    setCurrentPage(page => Math.max(1, page - 1))
  }

  function goToNextPage() {
    setCurrentPage(page => Math.min(totalPages, page + 1))
  }

  function zoomIn() {
    setZoom(current => Math.min(3, current + 0.2))
  }

  function zoomOut() {
    setZoom(current => Math.max(0.6, current - 0.2))
  }

  function resetZoom() {
    setZoom(1.4)
  }

  function jumpToPage() {
    const page = Number(pageInput)

    if (
      Number.isInteger(page) &&
      page >= 1 &&
      page <= totalPages
    ) {
      setCurrentPage(page)
    } else {
      setPageInput(String(currentPage))
    }
  }

  async function handleClose() {
    clearTimeout(saveTimerRef.current)
    await saveProgress(currentPage)
    onClose()
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 mb-8">
      <div className="flex items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-xl font-semibold text-white">
            {pdf.title}
          </h2>

          <p className="text-sm text-slate-400 mt-1">
            {totalPages > 0
              ? `Page ${currentPage} of ${totalPages}`
              : 'Loading PDF...'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onToggleComplete}
            className={`px-4 py-2 rounded-lg text-sm ${
              completed
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-slate-700 hover:bg-slate-600 text-white'
            }`}
          >
            {completed ? '✓ Completed' : 'Mark as complete'}
          </button>

          <button
            onClick={handleClose}
            className="px-4 py-2 rounded-lg bg-slate-700 text-white hover:bg-slate-600"
          >
            Close
          </button>
        </div>
      </div>

      {loading && (
        <p className="text-slate-300 text-center py-10">
          Loading PDF...
        </p>
      )}

      {error && (
        <p className="text-red-400 text-center py-10">
          {error}
        </p>
      )}

      {!loading && !error && (
        <>
          <div className="bg-slate-700 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 mb-4">
            <button
              onClick={goToPreviousPage}
              disabled={currentPage <= 1}
              className="px-4 py-2 rounded-lg bg-slate-600 text-white disabled:opacity-40"
            >
              Previous
            </button>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                max={totalPages}
                value={pageInput}
                onChange={event => setPageInput(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') jumpToPage()
                }}
                className="w-16 px-2 py-2 rounded bg-slate-800 text-white text-center"
              />

              <span className="text-white text-sm">
                / {totalPages}
              </span>

              <button
                onClick={jumpToPage}
                className="px-3 py-2 rounded-lg bg-blue-600 text-white"
              >
                Go
              </button>
            </div>

            <button
              onClick={goToNextPage}
              disabled={currentPage >= totalPages}
              className="px-4 py-2 rounded-lg bg-slate-600 text-white disabled:opacity-40"
            >
              Next
            </button>

            <div className="flex items-center gap-2">
              <button
                onClick={zoomOut}
                disabled={zoom <= 0.6}
                className="px-3 py-2 rounded-lg bg-slate-600 text-white disabled:opacity-40"
              >
                −
              </button>

              <button
                onClick={resetZoom}
                className="px-3 py-2 rounded-lg bg-slate-600 text-white"
              >
                {Math.round((zoom / 1.4) * 100)}%
              </button>

              <button
                onClick={zoomIn}
                disabled={zoom >= 3}
                className="px-3 py-2 rounded-lg bg-slate-600 text-white disabled:opacity-40"
              >
                +
              </button>
            </div>
          </div>

          <div className="bg-slate-800 rounded-lg p-3 overflow-auto flex justify-center">
            <canvas
              ref={canvasRef}
              className="max-w-full h-auto bg-white shadow-lg"
            />
          </div>

          <p className="text-xs text-slate-400 mt-3 text-right">
            {saving ? 'Saving progress...' : 'Progress saved automatically'}
          </p>
        </>
      )}
    </div>
  )
}

export default PdfReader
