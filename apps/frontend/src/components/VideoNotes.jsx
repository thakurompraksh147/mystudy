import { useEffect, useRef, useState } from 'react'

const MAX_NOTE_LENGTH = 20000
const SAVE_DELAY = 800

function formatSavedTime(value) {
  if (!value) return ''

  const normalized = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value)
    ? value
    : `${value.replace(' ', 'T')}Z`

  const date = new Date(normalized)

  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  })
}

function VideoNotes({ sectionMediaId, videoTitle }) {
  const [content, setContent] = useState('')
  const [status, setStatus] = useState('loading')
  const [dirty, setDirty] = useState(false)
  const [savedAt, setSavedAt] = useState(null)
  const [error, setError] = useState('')

  const latest = useRef({ content: '', dirty: false })
  const timerRef = useRef(null)
  const saveVersion = useRef(0)
  const mounted = useRef(true)

  // Load the note for this video and flush unsaved text on unmount.
  useEffect(() => {
    let cancelled = false
    mounted.current = true

    async function loadNote() {
      try {
        const response = await fetch(
          `/api/media/${sectionMediaId}/notes`
        )

        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.message || 'Failed to load notes')
        }

        if (cancelled) return

        const note = data.note || { content: '', updatedAt: null }

        setContent(note.content)
        setSavedAt(note.updatedAt)
        setStatus('idle')
        latest.current = { content: note.content, dirty: false }
      } catch (err) {
        if (cancelled) return

        setError(err.message)
        setStatus('error')
      }
    }

    loadNote()

    return () => {
      cancelled = true
      mounted.current = false
      clearTimeout(timerRef.current)

      if (latest.current.dirty) {
        fetch(`/api/media/${sectionMediaId}/notes`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            content: latest.current.content
          }),
          keepalive: true
        }).catch(() => {})
      }
    }
  }, [sectionMediaId])

  async function saveNote(value) {
    const version = ++saveVersion.current

    setStatus('saving')
    setError('')

    try {
      const response = await fetch(
        `/api/media/${sectionMediaId}/notes`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ content: value })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to save notes')
      }

      if (!mounted.current) return
      if (version !== saveVersion.current) return

      const stillDirty = latest.current.content !== value

      latest.current.dirty = stillDirty
      setDirty(stillDirty)
      setSavedAt(data.note?.updatedAt ?? new Date().toISOString())
      setStatus(stillDirty ? 'typing' : 'saved')
    } catch (err) {
      if (!mounted.current) return
      if (version !== saveVersion.current) return

      setError(err.message)
      setStatus('error')
    }
  }

  function flush() {
    clearTimeout(timerRef.current)

    if (!latest.current.dirty) return

    saveNote(latest.current.content)
  }

  function handleChange(event) {
    const value = event.target.value

    setContent(value)
    setDirty(true)
    setStatus('typing')
    setError('')
    latest.current = { content: value, dirty: true }

    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => saveNote(value), SAVE_DELAY)
  }

  function handleKeyDown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      flush()
    }
  }

  const savedTime = formatSavedTime(savedAt)

  const statusText = {
    loading: 'Loading…',
    idle: savedAt ? 'Saved' : 'No notes yet',
    typing: 'Unsaved changes',
    saving: 'Saving…',
    saved: savedTime ? `Saved ${savedTime}` : 'Saved',
    error: 'Save failed'
  }[status]

  const statusClass = {
    loading: 'text-slate-500',
    idle: 'text-slate-500',
    typing: 'text-amber-400',
    saving: 'text-blue-400',
    saved: 'text-emerald-400',
    error: 'text-red-400'
  }[status]

  return (
    <aside className="flex flex-col h-full min-h-[18rem] bg-slate-950/40 border border-slate-800 rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-emerald-400 font-semibold text-sm">
            Notes
          </p>

          <p
            className="text-slate-500 text-xs mt-1 truncate"
            title={videoTitle}
          >
            For this video
          </p>
        </div>

        <span className={`text-[11px] shrink-0 ${statusClass}`}>
          {statusText}
        </span>
      </div>

      <textarea
        value={content}
        onChange={handleChange}
        onBlur={flush}
        onKeyDown={handleKeyDown}
        disabled={status === 'loading'}
        maxLength={MAX_NOTE_LENGTH}
        placeholder="Write what you want to remember from this video…"
        aria-label="Video notes"
        className="mt-3 flex-1 min-h-[12rem] w-full resize-none bg-slate-900 border border-slate-700 focus:border-emerald-500 focus:outline-none rounded-lg p-3 text-sm leading-6 text-slate-100 placeholder:text-slate-600 disabled:opacity-60"
      />

      {error && (
        <p className="text-red-400 text-xs mt-2">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-3 mt-3">
        <span className="text-[11px] text-slate-500">
          {content.length.toLocaleString()} /{' '}
          {MAX_NOTE_LENGTH.toLocaleString()}
        </span>

        <button
          type="button"
          onClick={flush}
          disabled={!dirty || status === 'saving' || status === 'loading'}
          className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1.5 rounded-lg text-xs font-semibold"
        >
          {status === 'saving' ? 'Saving…' : 'Save'}
        </button>
      </div>

      <p className="text-[10px] text-slate-600 mt-2">
        Saved automatically · Ctrl/Cmd + S to save now
      </p>
    </aside>
  )
}

export default VideoNotes
