import { useEffect, useState } from 'react'

const STORAGE_KEY = 'mystudy.focusSession'
const PRESETS = [15, 25, 45, 60]

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)

    if (!raw) return null

    const session = JSON.parse(raw)

    if (!session || typeof session.endsAt !== 'number') {
      return null
    }

    // A session that finished while the app was closed is not resumed.
    if (session.endsAt <= Date.now()) {
      localStorage.removeItem(STORAGE_KEY)
      return null
    }

    return session
  } catch {
    return null
  }
}

function formatRemaining(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function FocusMode({ view, onStartFocus }) {
  const [session, setSession] = useState(loadSession)
  const [now, setNow] = useState(() => Date.now())
  const [minutesInput, setMinutesInput] = useState('25')
  const [goal, setGoal] = useState('')
  const [error, setError] = useState('')
  const [confirmEnd, setConfirmEnd] = useState(false)

  const desktop = typeof window !== 'undefined'
    ? window.mystudyDesktop
    : null

  const remainingMs = session
    ? Math.max(0, session.endsAt - now)
    : 0

  const active = Boolean(session) && remainingMs > 0
  const finished = Boolean(session) && remainingMs <= 0

  // Tick while a session is running.
  useEffect(() => {
    if (!session) return

    const timer = setInterval(() => setNow(Date.now()), 500)

    return () => clearInterval(timer)
  }, [session])

  // Lock the desktop window for as long as the session is active.
  useEffect(() => {
    if (!desktop) return

    desktop.setFocusMode(active).catch(() => {})
  }, [active, desktop])

  // Warn before closing or reloading in a normal browser.
  useEffect(() => {
    if (!active || desktop) return

    const handler = event => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handler)

    return () => window.removeEventListener('beforeunload', handler)
  }, [active, desktop])

  // Show the countdown in the window/tab title.
  useEffect(() => {
    if (!active) return

    const original = document.title
    document.title = `${formatRemaining(remainingMs)} · Focus · MyStudy`

    return () => {
      document.title = original
    }
  }, [active, remainingMs])

  function startSession() {
    const minutes = Number(minutesInput)

    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
      setError('Choose a duration between 1 and 180 minutes.')
      return
    }

    const nextSession = {
      startedAt: Date.now(),
      endsAt: Date.now() + minutes * 60 * 1000,
      minutes,
      goal: goal.trim()
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession))

    setError('')
    setConfirmEnd(false)
    setNow(Date.now())
    setSession(nextSession)

    if (onStartFocus) {
      onStartFocus()
    }
  }

  function clearSession() {
    localStorage.removeItem(STORAGE_KEY)
    setSession(null)
    setConfirmEnd(false)
    setGoal('')

    if (desktop) {
      desktop.setFocusMode(false).catch(() => {})
    }
  }

  async function openChatGpt() {
    if (desktop?.openChatGpt) {
      await desktop.openChatGpt()
      return
    }

    window.open('https://chatgpt.com/', '_blank', 'noopener,noreferrer')
  }

  if (!session) {
    if (view !== 'focus') return null

    return (
      <section className="max-w-3xl mx-auto">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 md:p-8">
          <p className="text-purple-400 text-sm tracking-wide">
            FOCUS MODE
          </p>

          <h2 className="text-2xl md:text-3xl font-bold mt-2">
            Study freely. Switch apps never.
          </h2>

          <p className="text-slate-400 mt-3">
            Focus mode keeps MyStudy fully usable — videos, PDFs, resources
            and ChatGPT — but locks the desktop app so you cannot switch to
            other programs until the timer ends.
          </p>

          <div className="mt-7">
            <label className="text-sm text-slate-300">
              How long do you want to focus?
            </label>

            <div className="flex flex-wrap gap-2 mt-3">
              {PRESETS.map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setMinutesInput(String(preset))
                    setError('')
                  }}
                  className={`px-4 py-2 rounded-lg text-sm transition ${
                    Number(minutesInput) === preset
                      ? 'bg-purple-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {preset} min
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 mt-4">
              <input
                type="number"
                min="1"
                max="180"
                value={minutesInput}
                onChange={event => {
                  setMinutesInput(event.target.value)
                  setError('')
                }}
                className="w-28 bg-slate-800 border border-slate-700 rounded-lg p-3 text-center"
              />

              <span className="text-slate-400 text-sm">
                custom minutes (1–180)
              </span>
            </div>
          </div>

          <div className="mt-6">
            <label className="text-sm text-slate-300">
              What will you work on? (optional)
            </label>

            <input
              value={goal}
              onChange={event => setGoal(event.target.value)}
              maxLength={120}
              placeholder="e.g. Watch section 04 and finish its exercises"
              className="w-full mt-2 bg-slate-800 border border-slate-700 rounded-lg p-3"
            />
          </div>

          {error && (
            <p className="mt-4 bg-red-950 text-red-300 p-3 rounded-lg text-sm">
              {error}
            </p>
          )}

          <button
            onClick={startSession}
            className="mt-7 w-full bg-purple-600 hover:bg-purple-500 px-6 py-4 rounded-xl font-semibold text-lg"
          >
            Start Focus Session →
          </button>

          <div className="mt-6 border-t border-slate-800 pt-5 text-sm text-slate-400 space-y-2">
            <p>
              • In the desktop app: fullscreen kiosk, Alt+Tab / Windows key /
              Alt+F4 blocked, and the window reclaims focus.
            </p>
            <p>
              • In a normal browser: the timer still runs, but switching apps
              cannot be blocked.
            </p>
            <p>
              • Use <strong>End focus early</strong> inside MyStudy to unlock
              the window at any time.
            </p>
          </div>
        </div>
      </section>
    )
  }

  const totalMs = session.minutes * 60 * 1000
  const elapsedMs = Math.max(0, totalMs - remainingMs)
  const percent = totalMs > 0
    ? Math.min(100, Math.round((elapsedMs / totalMs) * 100))
    : 100

  return (
    <>
      {finished ? (
        <div className="fixed bottom-4 right-4 z-[90] w-[min(22rem,calc(100vw-2rem))] bg-slate-900 border border-emerald-700 rounded-2xl shadow-2xl p-5">
          <p className="text-emerald-400 text-xs tracking-[0.25em]">
            FOCUS COMPLETE
          </p>

          <p className="text-2xl font-bold mt-2">
            🎉 Well done
          </p>

          <p className="text-slate-400 text-sm mt-1">
            You focused for {session.minutes} minute
            {session.minutes === 1 ? '' : 's'}.
          </p>

          {session.goal && (
            <p className="text-slate-300 text-sm mt-2">
              “{session.goal}”
            </p>
          )}

          <button
            onClick={clearSession}
            className="mt-4 w-full bg-emerald-600 hover:bg-emerald-500 px-4 py-3 rounded-lg font-semibold"
          >
            Back to MyStudy
          </button>
        </div>
      ) : (
        <div className="fixed bottom-4 right-4 z-[90] w-[min(22rem,calc(100vw-2rem))] bg-slate-900/95 backdrop-blur border border-purple-800 rounded-2xl shadow-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-purple-400 text-[11px] tracking-[0.25em]">
              FOCUS MODE
            </p>

            <span className="text-slate-400 text-xs">
              {percent}%
            </span>
          </div>

          <p className="font-mono text-4xl font-bold tabular-nums mt-1">
            {formatRemaining(remainingMs)}
          </p>

          {session.goal && (
            <p
              className="text-slate-300 text-sm mt-1 truncate"
              title={session.goal}
            >
              {session.goal}
            </p>
          )}

          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mt-3">
            <div
              className="h-full bg-purple-500 transition-all duration-500"
              style={{ width: `${percent}%` }}
            />
          </div>

          <div className="flex gap-2 mt-4">
            <button
              onClick={openChatGpt}
              className="flex-1 bg-white text-slate-900 hover:bg-slate-200 px-3 py-2 rounded-lg text-sm font-semibold"
            >
              ChatGPT ↗
            </button>

            <button
              onClick={() => setConfirmEnd(true)}
              className="bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg text-sm text-slate-300"
            >
              End
            </button>
          </div>

          <p className="text-[11px] text-slate-500 mt-3 leading-snug">
            {desktop
              ? 'Window locked until the timer ends. MyStudy content stays usable.'
              : 'Browser mode — app switching can only be blocked in the desktop app.'}
          </p>
        </div>
      )}

      {confirmEnd && (
        <div className="fixed inset-0 z-[110] bg-black/70 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl p-6 text-center">
            <h3 className="text-xl font-semibold">
              End this focus session?
            </h3>

            <p className="text-slate-400 text-sm mt-2">
              {formatRemaining(remainingMs)} remaining. Ending early unlocks
              the window and will not count as a completed session.
            </p>

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setConfirmEnd(false)}
                className="flex-1 bg-slate-800 hover:bg-slate-700 px-4 py-3 rounded-lg"
              >
                Keep focusing
              </button>

              <button
                onClick={clearSession}
                className="flex-1 bg-red-600 hover:bg-red-500 px-4 py-3 rounded-lg"
              >
                End session
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default FocusMode
