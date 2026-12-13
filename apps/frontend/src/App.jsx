
import { useEffect, useRef, useState } from 'react'
import PdfReader from './components/PdfReader'
import ProgressBar from './components/ProgressBar'
import ResourceViewer from './components/ResourceViewer'
import ImportPanel from './components/ImportPanel'
import FocusMode from './components/FocusMode'
import VideoNotes from './components/VideoNotes'

function formatFileSize(bytes) {
  if (!bytes) return '0 Bytes'

  const units = ['Bytes', 'KB', 'MB', 'GB']
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  )

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const minutes = Math.floor(total / 60)
  const remaining = total % 60

  return `${minutes}:${String(remaining).padStart(2, '0')}`
}

const NOTES_PANEL_KEY = 'mystudy.notesPanelOpen'

function readNotesPanelOpen() {
  try {
    return localStorage.getItem(NOTES_PANEL_KEY) !== 'false'
  } catch {
    return true
  }
}

function App() {
  // Application data
  const [courses, setCourses] = useState([])
  const [overview, setOverview] = useState(null)
  const [sections, setSections] = useState([])
  const [sectionContents, setSectionContents] = useState({})

  // Navigation
  const [view, setView] = useState('courses')
  const [selectedCourse, setSelectedCourse] = useState(null)
  const [expandedSection, setExpandedSection] = useState(null)

  // Video player
  const [selectedVideo, setSelectedVideo] = useState(null)
  const [notesOpen, setNotesOpen] = useState(readNotesPanelOpen)
  const videoRef = useRef(null)
  const playerContainerRef = useRef(null)
  const lastSavedPosition = useRef(0)

  // PDF reader
  const [selectedPdf, setSelectedPdf] = useState(null)

  // Resource viewer
  const [viewingResource, setViewingResource] = useState(null)

  // Course editor
  const [editingCourse, setEditingCourse] = useState(null)

  // Form inputs
  const [courseTitle, setCourseTitle] = useState('')
  const [courseDescription, setCourseDescription] = useState('')
  const [courseCategory, setCourseCategory] = useState('')
  const [sectionTitle, setSectionTitle] = useState('')

  // UI states
  const [loadingCourses, setLoadingCourses] = useState(false)
  const [loadingSections, setLoadingSections] = useState(false)
  const [loadingSectionId, setLoadingSectionId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // Load all courses
  async function fetchCourses() {
    try {
      setLoadingCourses(true)
      setError('')

      const response = await fetch('/api/courses')
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load courses')
      }

      setCourses(data.courses)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingCourses(false)
    }
  }

  // Load dashboard progress
  async function fetchOverview() {
    try {
      const response = await fetch('/api/progress/overview')
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load progress')
      }

      setOverview(data)
    } catch (err) {
      console.error(err)
    }
  }

  async function refreshOverview() {
    try {
      const response = await fetch('/api/progress/overview')

      if (response.ok) {
        setOverview(await response.json())
      }
    } catch (err) {
      console.error(err)
    }
  }

  // Load data when the application starts
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchCourses()
    fetchOverview()
  }, [])

  function courseProgressFor(courseId) {
    return overview?.courses.find(course => course.id === courseId)?.progress
  }

  // Create a course
  async function handleCreateCourse(event) {
    event.preventDefault()

    try {
      setSaving(true)
      setError('')
      setMessage('')

      const response = await fetch('/api/courses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          title: courseTitle,
          description: courseDescription,
          category: courseCategory
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to create course')
      }

      setCourseTitle('')
      setCourseDescription('')
      setCourseCategory('')
      setMessage('Course created successfully!')

      await fetchCourses()
      await refreshOverview()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Open a course and load its sections
  async function openCourse(course) {
    try {
      setError('')
      setMessage('')
      setSelectedCourse(course)
      setSections([])
      setSectionContents({})
      setExpandedSection(null)
      setSelectedVideo(null)
      setSelectedPdf(null)
      setLoadingSections(true)

      const response = await fetch(
        `/api/courses/${course.id}/sections`
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load sections')
      }

      setSections(data.sections)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingSections(false)
    }
  }

  // Expand a section and load its videos, PDFs and resources
  async function toggleSection(section) {
    if (expandedSection === section.id) {
      setExpandedSection(null)
      return
    }

    setExpandedSection(section.id)

    // Avoid fetching the same section again
    if (sectionContents[section.id]) {
      return
    }

    try {
      setError('')
      setLoadingSectionId(section.id)

      const response = await fetch(
        `/api/sections/${section.id}/content`
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load section content')
      }

      setSectionContents(previous => ({
        ...previous,
        [section.id]: data
      }))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingSectionId(null)
    }
  }

  // Open a video and retrieve its saved playback position
  async function openVideo(video, section, sectionVideos) {
    try {
      setError('')
      setSelectedPdf(null)

      const response = await fetch(
        `/api/media/${video.sectionMediaId}/progress`
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load video progress')
      }

      const savedPosition = data.progress.videoPosition || 0

      lastSavedPosition.current = savedPosition

      setSelectedVideo({
        ...video,
        completed: data.progress.completed ?? video.completed,
        sectionId: section.id,
        sectionTitle: section.title,
        savedPosition,
        sectionVideos
      })
    } catch (err) {
      setError(err.message)
    }
  }

  // Open a PDF
  function openPdf(pdf, section) {
    setSelectedVideo(null)

    setSelectedPdf({
      ...pdf,
      sectionId: section.id,
      sectionTitle: section.title
    })
  }

  // Save playback position to the backend
  async function saveVideoProgress(position) {
    if (!selectedVideo || !Number.isFinite(position)) return

    try {
      const response = await fetch(
        `/api/media/${selectedVideo.sectionMediaId}/progress`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            videoPosition: position
          })
        }
      )

      if (!response.ok) {
        throw new Error('Failed to save playback progress')
      }

      lastSavedPosition.current = position
    } catch (err) {
      console.error(err)
    }
  }

  // Save progress periodically while watching
  function handleVideoTimeUpdate(event) {
    const currentTime = event.currentTarget.currentTime

    if (currentTime - lastSavedPosition.current >= 5) {
      saveVideoProgress(currentTime)
    }
  }

  // Resume from the saved position
  function handleVideoLoaded() {
    const video = videoRef.current

    if (!video || !selectedVideo) return

    const position = selectedVideo.savedPosition

    if (position > 0 && position < video.duration - 2) {
      video.currentTime = position
    }
  }

  // Persist completion for a video or PDF
  async function setMediaCompleted(sectionMediaId, completed, mediaType) {
    const response = await fetch(
      `/api/media/${sectionMediaId}/complete`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ completed })
      }
    )

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.message || 'Failed to update completion')
    }

    const key = mediaType === 'video' ? 'videos' : 'pdfs'

    setSectionContents(previous => {
      const next = { ...previous }

      for (const [sectionId, content] of Object.entries(next)) {
        if (!content[key]) continue

        if (content[key].some(item => item.sectionMediaId === sectionMediaId)) {
          next[sectionId] = {
            ...content,
            [key]: content[key].map(item =>
              item.sectionMediaId === sectionMediaId
                ? { ...item, completed }
                : item
            )
          }
        }
      }

      return next
    })

    setSelectedVideo(previous =>
      previous && previous.sectionMediaId === sectionMediaId && mediaType === 'video'
        ? { ...previous, completed }
        : previous
    )

    setSelectedPdf(previous =>
      previous && previous.sectionMediaId === sectionMediaId && mediaType === 'pdf'
        ? { ...previous, completed }
        : previous
    )

    await refreshOverview()
  }

  async function toggleMediaCompleted(media, mediaType) {
    try {
      setError('')
      await setMediaCompleted(media.sectionMediaId, !media.completed, mediaType)
    } catch (err) {
      setError(err.message)
    }
  }

  // Move to the previous or next video in the current section
  async function changeVideo(direction) {
    if (!selectedVideo) return

    const videos = selectedVideo.sectionVideos || []

    const currentIndex = videos.findIndex(
      video => video.sectionMediaId === selectedVideo.sectionMediaId
    )

    const nextIndex = currentIndex + direction

    if (nextIndex < 0 || nextIndex >= videos.length) {
      if (videoRef.current) {
        await saveVideoProgress(videoRef.current.currentTime)
      }
      return
    }

    if (videoRef.current) {
      await saveVideoProgress(videoRef.current.currentTime)
    }

    await openVideo(
      videos[nextIndex],
      {
        id: selectedVideo.sectionId,
        title: selectedVideo.sectionTitle
      },
      videos
    )
  }

  // Mark the video as complete when it ends
  async function handleVideoEnded() {
    if (!selectedVideo) return

    try {
      if (!selectedVideo.completed) {
        await setMediaCompleted(
          selectedVideo.sectionMediaId,
          true,
          'video'
        )
      }
    } catch (err) {
      setError(err.message)
    }

    await changeVideo(1)
  }

  // Scroll to the video player whenever another video is selected
  useEffect(() => {
    if (selectedVideo && playerContainerRef.current) {
      playerContainerRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      })
    }
  }, [selectedVideo])

  // Close the video player
  function closeVideo() {
    if (videoRef.current) {
      saveVideoProgress(videoRef.current.currentTime)
    }

    setSelectedVideo(null)
  }

  // Show or hide the notes panel. The choice is remembered.
  function toggleNotesPanel() {
    setNotesOpen(previous => {
      const next = !previous

      try {
        localStorage.setItem(NOTES_PANEL_KEY, String(next))
      } catch {
        // Ignore unavailable storage.
      }

      return next
    })
  }

  // Create a section
  async function handleCreateSection(event) {
    event.preventDefault()

    if (!selectedCourse) return

    try {
      setSaving(true)
      setError('')
      setMessage('')

      const response = await fetch(
        `/api/courses/${selectedCourse.id}/sections`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            title: sectionTitle
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to create section')
      }

      setSectionTitle('')
      setSections(previous => [...previous, data.section])
      setMessage('Section created successfully!')

      await refreshOverview()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Rename a section
  async function handleRenameSection(section) {
    const title = window.prompt('New section title', section.title)

    if (!title || !title.trim() || title.trim() === section.title) {
      return
    }

    try {
      setError('')
      setMessage('')

      const response = await fetch(`/api/sections/${section.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ title: title.trim() })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to rename section')
      }

      setSections(previous =>
        previous.map(item =>
          item.id === section.id ? data.section : item
        )
      )
      setMessage('Section renamed.')
    } catch (err) {
      setError(err.message)
    }
  }

  // Delete a section
  async function handleDeleteSection(section) {
    const confirmed = window.confirm(
      `Delete the section “${section.title}” and all of its content?\n\nFiles on disk are not deleted.`
    )

    if (!confirmed) return

    try {
      setError('')
      setMessage('')

      const response = await fetch(`/api/sections/${section.id}`, {
        method: 'DELETE'
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to delete section')
      }

      setSections(previous =>
        previous.filter(item => item.id !== section.id)
      )

      setSectionContents(previous => {
        const next = { ...previous }
        delete next[section.id]
        return next
      })

      if (expandedSection === section.id) {
        setExpandedSection(null)
      }

      setSelectedVideo(previous =>
        previous?.sectionId === section.id ? null : previous
      )
      setSelectedPdf(previous =>
        previous?.sectionId === section.id ? null : previous
      )

      setMessage('Section deleted.')
      await refreshOverview()
    } catch (err) {
      setError(err.message)
    }
  }

  // Move a section up or down
  async function handleMoveSection(section, direction) {
    try {
      setError('')
      setMessage('')

      const response = await fetch(
        `/api/sections/${section.id}/move`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ direction })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to move section')
      }

      if (data.moved) {
        const sectionsResponse = await fetch(
          `/api/courses/${selectedCourse.id}/sections`
        )
        const sectionsData = await sectionsResponse.json()

        if (sectionsResponse.ok) {
          setSections(sectionsData.sections)
        }
      }
    } catch (err) {
      setError(err.message)
    }
  }

  // Remove a video or PDF from a section
  async function handleRemoveMedia(sectionId, media) {
    const confirmed = window.confirm(
      `Remove “${media.title}” from this section?\n\nThe file on disk is not deleted.`
    )

    if (!confirmed) return

    try {
      setError('')
      setMessage('')

      const response = await fetch(
        `/api/sections/${sectionId}/media/${media.sectionMediaId}`,
        { method: 'DELETE' }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to remove media')
      }

      setSectionContents(previous => {
        const content = previous[sectionId]
        if (!content) return previous

        return {
          ...previous,
          [sectionId]: {
            ...content,
            videos: content.videos.filter(
              item => item.sectionMediaId !== media.sectionMediaId
            ),
            pdfs: content.pdfs.filter(
              item => item.sectionMediaId !== media.sectionMediaId
            )
          }
        }
      })

      if (selectedVideo?.sectionMediaId === media.sectionMediaId) {
        setSelectedVideo(null)
      }

      if (selectedPdf?.sectionMediaId === media.sectionMediaId) {
        setSelectedPdf(null)
      }

      setMessage('Media removed from section.')
      await refreshOverview()
    } catch (err) {
      setError(err.message)
    }
  }

  // Remove a resource from a section
  async function handleRemoveResource(sectionId, resource) {
    const confirmed = window.confirm(
      `Remove “${resource.display_name}” from this section?\n\nThe file on disk is not deleted.`
    )

    if (!confirmed) return

    try {
      setError('')
      setMessage('')

      const response = await fetch(
        `/api/sections/${sectionId}/resources/${resource.id}`,
        { method: 'DELETE' }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to remove resource')
      }

      setSectionContents(previous => {
        const content = previous[sectionId]
        if (!content) return previous

        return {
          ...previous,
          [sectionId]: {
            ...content,
            resources: content.resources.filter(
              item => item.id !== resource.id
            )
          }
        }
      })

      if (viewingResource?.id === resource.id) {
        setViewingResource(null)
      }

      setMessage('Resource removed from section.')
    } catch (err) {
      setError(err.message)
    }
  }

  // Open the course editor
  function openCourseEditor(course) {
    setEditingCourse({
      id: course.id,
      title: course.title,
      description: course.description || '',
      category: course.category || ''
    })
  }

  // Save course edits
  async function handleUpdateCourse(event) {
    event.preventDefault()

    if (!editingCourse) return

    try {
      setSaving(true)
      setError('')
      setMessage('')

      const response = await fetch(
        `/api/courses/${editingCourse.id}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            title: editingCourse.title,
            description: editingCourse.description,
            category: editingCourse.category
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to update course')
      }

      setCourses(previous =>
        previous.map(course =>
          course.id === data.course.id ? data.course : course
        )
      )

      if (selectedCourse?.id === data.course.id) {
        setSelectedCourse(previous => ({
          ...previous,
          ...data.course
        }))
      }

      setEditingCourse(null)
      setMessage('Course updated successfully!')
      await refreshOverview()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Delete a course
  async function handleDeleteCourse(course) {
    const confirmed = window.confirm(
      `Delete the course “${course.title}” and everything inside it?\n\nFiles on disk are not deleted.`
    )

    if (!confirmed) return

    try {
      setError('')
      setMessage('')

      const response = await fetch(`/api/courses/${course.id}`, {
        method: 'DELETE'
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to delete course')
      }

      if (selectedCourse?.id === course.id) {
        goBack()
      }

      await fetchCourses()
      await refreshOverview()
      setMessage('Course deleted.')
    } catch (err) {
      setError(err.message)
    }
  }

  // Jump straight back into the most recent unfinished lesson
  async function resumeLearning(item) {
    try {
      setError('')
      setMessage('')
      setLoadingSections(true)

      const course =
        overview?.courses.find(entry => entry.id === item.courseId) ||
        courses.find(entry => entry.id === item.courseId) ||
        {
          id: item.courseId,
          title: item.courseTitle,
          description: '',
          category: ''
        }

      setSelectedCourse(course)
      setSections([])
      setSectionContents({})
      setSelectedVideo(null)
      setSelectedPdf(null)
      setExpandedSection(item.sectionId)

      const sectionsResponse = await fetch(
        `/api/courses/${item.courseId}/sections`
      )
      const sectionsData = await sectionsResponse.json()

      if (!sectionsResponse.ok) {
        throw new Error(sectionsData.message || 'Failed to load sections')
      }

      setSections(sectionsData.sections)

      const contentResponse = await fetch(
        `/api/sections/${item.sectionId}/content`
      )
      const content = await contentResponse.json()

      if (!contentResponse.ok) {
        throw new Error(content.message || 'Failed to load section content')
      }

      setSectionContents({ [item.sectionId]: content })

      if (item.mediaType === 'video') {
        const video = content.videos.find(
          entry => entry.sectionMediaId === item.sectionMediaId
        )

        if (video) {
          await openVideo(video, content.section, content.videos)
        }
      } else {
        const pdf = content.pdfs.find(
          entry => entry.sectionMediaId === item.sectionMediaId
        )

        if (pdf) {
          openPdf(pdf, content.section)
        }
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingSections(false)
    }
  }

  // Return to course list
  function goBack() {
    if (videoRef.current) {
      saveVideoProgress(videoRef.current.currentTime)
    }

    setSelectedVideo(null)
    setSelectedPdf(null)
    setSelectedCourse(null)
    setExpandedSection(null)
    setSections([])
    setSectionContents({})
    setViewingResource(null)
    setError('')
    setMessage('')
    setView('courses')
  }

  // Close everything MyStudy is playing before focus mode takes over
  function handleStartFocus() {
    if (videoRef.current) {
      saveVideoProgress(videoRef.current.currentTime)
    }

    setSelectedVideo(null)
    setSelectedPdf(null)
    setViewingResource(null)
    setEditingCourse(null)
    setSelectedCourse(null)
    setExpandedSection(null)
    setSections([])
    setSectionContents({})
    setError('')
    setMessage('')
    setView('courses')
  }

  function sectionProgress(content) {
    const total = content.videos.length + content.pdfs.length
    const completed =
      content.videos.filter(item => item.completed).length +
      content.pdfs.filter(item => item.completed).length

    return {
      total,
      completed,
      percent: total > 0 ? Math.round((completed / total) * 100) : 0
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white p-6 md:p-10">
      <div className="max-w-6xl mx-auto">

        {/* Header */}
        <header className="flex flex-wrap justify-between items-center gap-4 mb-10">
          <div>
            <button
              type="button"
              onClick={goBack}
              title="Go to homepage"
              className="group text-left"
            >
              <h1 className="text-3xl font-bold text-blue-400 group-hover:text-blue-300 transition-colors">
                MyStudy
              </h1>
            </button>

            <p className="text-slate-400 mt-1">
              Your personal learning platform
            </p>
          </div>

          {selectedCourse ? (
            <button
              onClick={goBack}
              className="bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg"
            >
              ← All Courses
            </button>
          ) : (
            <nav className="flex gap-2">
              <button
                onClick={() => setView('courses')}
                className={`px-4 py-2 rounded-lg transition ${
                  view === 'courses'
                    ? 'bg-blue-600'
                    : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                My Courses
              </button>

              <button
                onClick={() => setView('import')}
                className={`px-4 py-2 rounded-lg transition ${
                  view === 'import'
                    ? 'bg-blue-600'
                    : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                Import
              </button>

              <button
                onClick={() => setView('focus')}
                className={`px-4 py-2 rounded-lg transition ${
                  view === 'focus'
                    ? 'bg-purple-600'
                    : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                Focus
              </button>
            </nav>
          )}
        </header>

        {/* Error and success messages */}
        {error && (
          <div className="bg-red-950 text-red-300 p-3 rounded-lg mb-5">
            {error}
          </div>
        )}

        {message && (
          <div className="bg-green-950 text-green-300 p-3 rounded-lg mb-5">
            {message}
          </div>
        )}

        {/* Import page */}
        {!selectedCourse && view === 'import' && (
          <ImportPanel
            onImported={async () => {
              await fetchCourses()
              await refreshOverview()
            }}
          />
        )}

        {/* COURSE LIST PAGE */}
        {!selectedCourse && view === 'courses' && (
          <>
            {/* Dashboard */}
            {overview && (
              <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-10">
                <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-6">
                  <p className="text-blue-400 text-sm">
                    OVERALL PROGRESS
                  </p>

                  <div className="flex items-end justify-between gap-4 mt-2 mb-4">
                    <h2 className="text-3xl font-bold">
                      {overview.totals.percent}% complete
                    </h2>

                    <span className="text-slate-400 text-sm pb-1">
                      {overview.totals.completedMedia} / {overview.totals.totalMedia} lessons
                    </span>
                  </div>

                  <ProgressBar percent={overview.totals.percent} className="h-3" />

                  <p className="text-slate-400 text-sm mt-4">
                    {overview.totals.completedSections} of {overview.totals.totalSections} sections
                    finished · {overview.totals.totalCourses} courses
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                  <p className="text-blue-400 text-sm">COMPLETED</p>

                  <p className="text-4xl font-bold mt-2">
                    {overview.totals.completedMedia}
                  </p>

                  <p className="text-slate-400 text-sm mt-1">
                    videos and PDFs read
                  </p>

                  <p className="text-slate-400 text-sm mt-4">
                    {overview.totals.totalMedia - overview.totals.completedMedia} remaining
                  </p>
                </div>
              </section>
            )}

            {/* Continue learning */}
            {overview?.continueLearning && (
              <button
                onClick={() => resumeLearning(overview.continueLearning)}
                className="w-full text-left bg-slate-900 border border-slate-800 hover:border-blue-500 rounded-xl p-6 mb-10 transition"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-blue-400 text-sm">
                      CONTINUE LEARNING · {overview.continueLearning.courseTitle}
                    </p>

                    <h3 className="text-xl font-semibold mt-1 truncate">
                      {overview.continueLearning.title}
                    </h3>

                    <p className="text-slate-400 text-sm mt-1 truncate">
                      {overview.continueLearning.sectionTitle}
                      {' · '}
                      {overview.continueLearning.mediaType === 'video'
                        ? `resume at ${formatTime(overview.continueLearning.videoPosition)}`
                        : `page ${overview.continueLearning.pdfPage}`}
                    </p>
                  </div>

                  <span className="bg-blue-600 px-5 py-3 rounded-lg shrink-0">
                    Resume →
                  </span>
                </div>
              </button>
            )}

            <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 mb-10">
              <h2 className="text-xl font-semibold mb-5">
                Create a Course
              </h2>

              <form
                onSubmit={handleCreateCourse}
                className="space-y-4"
              >
                <input
                  value={courseTitle}
                  onChange={e => setCourseTitle(e.target.value)}
                  placeholder="Course title"
                  required
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3"
                />

                <textarea
                  value={courseDescription}
                  onChange={e => setCourseDescription(e.target.value)}
                  placeholder="Course description"
                  rows="3"
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3"
                />

                <input
                  value={courseCategory}
                  onChange={e => setCourseCategory(e.target.value)}
                  placeholder="Category"
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3"
                />

                <button
                  disabled={saving}
                  className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-6 py-3 rounded-lg"
                >
                  {saving ? 'Creating...' : 'Create Course'}
                </button>
              </form>
            </section>

            <section>
              <h2 className="text-2xl font-semibold mb-5">
                My Courses
              </h2>

              {loadingCourses ? (
                <p className="text-slate-400">Loading courses...</p>
              ) : courses.length === 0 ? (
                <p className="text-slate-400">
                  No courses created yet. Use the Import tab to scan a folder.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {courses.map(course => {
                    const progress = courseProgressFor(course.id) || {
                      percent: 0,
                      completedMedia: 0,
                      totalMedia: 0,
                      completedSections: 0,
                      totalSections: 0
                    }

                    return (
                      <button
                        key={course.id}
                        onClick={() => openCourse(course)}
                        className="text-left bg-slate-900 border border-slate-800 hover:border-blue-500 rounded-xl p-6 transition"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-xl font-semibold">
                            {course.title}
                          </h3>

                          <span className="text-blue-400 text-sm shrink-0">
                            {progress.percent}%
                          </span>
                        </div>

                        <p className="text-slate-400 mt-2">
                          {course.description || 'No description'}
                        </p>

                        <ProgressBar percent={progress.percent} className="mt-4" />

                        <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm">
                          <span className="text-slate-400">
                            {progress.completedMedia} / {progress.totalMedia} lessons
                          </span>

                          <span className="text-slate-400">
                            {progress.completedSections} / {progress.totalSections} sections
                          </span>
                        </div>

                        <div className="mt-4 flex justify-between">
                          <span className="text-blue-400 text-sm">
                            {course.category || 'Uncategorized'}
                          </span>

                          <span className="text-blue-400 text-sm">
                            Open Course →
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* COURSE DETAIL PAGE */}
        {selectedCourse && (
          <section>
            <div className="mb-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-blue-400 text-sm mb-2">
                    COURSE CURRICULUM
                  </p>

                  <h2 className="text-3xl font-bold">
                    {selectedCourse.title}
                  </h2>

                  <p className="text-slate-400 mt-2">
                    {selectedCourse.description}
                  </p>

                  <p className="text-blue-400 text-sm mt-2">
                    {selectedCourse.category || 'Uncategorized'}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => openCourseEditor(selectedCourse)}
                    className="bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg text-sm"
                  >
                    Edit
                  </button>

                  <button
                    onClick={() => handleDeleteCourse(selectedCourse)}
                    className="bg-red-950 hover:bg-red-900 text-red-300 px-4 py-2 rounded-lg text-sm"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {courseProgressFor(selectedCourse.id) && (
                <div className="mt-5">
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-slate-400">
                      {courseProgressFor(selectedCourse.id).completedMedia} /{' '}
                      {courseProgressFor(selectedCourse.id).totalMedia} lessons completed
                    </span>

                    <span className="text-blue-400">
                      {courseProgressFor(selectedCourse.id).percent}%
                    </span>
                  </div>

                  <ProgressBar percent={courseProgressFor(selectedCourse.id).percent} />
                </div>
              )}
            </div>

            {/* Video Player */}
            {selectedVideo && (
              <div
                ref={playerContainerRef}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 mb-8 scroll-mt-6"
              >
                <div className="flex justify-between items-start gap-4 mb-4">
                  <div>
                    <p className="text-blue-400 text-sm">
                      NOW PLAYING · {selectedVideo.sectionTitle}
                    </p>

                    <h3 className="text-xl font-semibold mt-1">
                      {selectedVideo.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={toggleNotesPanel}
                      className={`px-4 py-2 rounded-lg text-sm ${
                        notesOpen
                          ? 'bg-emerald-950 text-emerald-300 hover:bg-emerald-900 border border-emerald-800'
                          : 'bg-slate-800 hover:bg-slate-700'
                      }`}
                    >
                      {notesOpen ? 'Hide notes' : 'Show notes'}
                    </button>

                    <button
                      onClick={closeVideo}
                      className="bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg"
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div className={`grid grid-cols-1 gap-5 ${
                  notesOpen ? 'lg:grid-cols-[minmax(0,1fr)_22rem]' : ''
                }`}>
                  <div className="min-w-0">
                    <video
                      key={selectedVideo.sectionMediaId}
                      ref={videoRef}
                      src={`/api/media/${selectedVideo.sectionMediaId}/stream`}
                      controls
                      autoPlay
                      preload="metadata"
                      onLoadedMetadata={handleVideoLoaded}
                      onTimeUpdate={handleVideoTimeUpdate}
                      onPause={event =>
                        saveVideoProgress(event.currentTarget.currentTime)
                      }
                      onEnded={handleVideoEnded}
                      className="w-full rounded-lg bg-black max-h-[600px]"
                    />

                    <div className="flex items-center justify-between mt-4 gap-3">
                      <button
                        onClick={() => changeVideo(-1)}
                        disabled={
                          selectedVideo.sectionVideos.findIndex(
                            video => video.sectionMediaId === selectedVideo.sectionMediaId
                          ) === 0
                        }
                        className="px-5 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        ⏮ Previous
                      </button>

                      <span className="text-slate-400 text-sm text-center">
                        Video {
                          selectedVideo.sectionVideos.findIndex(
                            video => video.sectionMediaId === selectedVideo.sectionMediaId
                          ) + 1
                        } of {selectedVideo.sectionVideos.length}
                      </span>

                      <button
                        onClick={() => changeVideo(1)}
                        disabled={
                          selectedVideo.sectionVideos.findIndex(
                            video => video.sectionMediaId === selectedVideo.sectionMediaId
                          ) === selectedVideo.sectionVideos.length - 1
                        }
                        className="px-5 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Next ⏭
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
                      <p className="text-slate-400 text-sm">
                        Your playback position is saved automatically.
                      </p>

                      <button
                        onClick={() =>
                          toggleMediaCompleted(selectedVideo, 'video')
                        }
                        className={`px-4 py-2 rounded-lg text-sm ${
                          selectedVideo.completed
                            ? 'bg-emerald-600 hover:bg-emerald-500'
                            : 'bg-slate-800 hover:bg-slate-700'
                        }`}
                      >
                        {selectedVideo.completed
                          ? '✓ Completed'
                          : 'Mark as complete'}
                      </button>
                    </div>
                  </div>

                  <div className={notesOpen ? 'h-full' : 'hidden'}>
                    <VideoNotes
                      key={selectedVideo.sectionMediaId}
                      sectionMediaId={selectedVideo.sectionMediaId}
                      videoTitle={selectedVideo.title}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* PDF reader */}
            {selectedPdf && (
              <PdfReader
                pdf={selectedPdf}
                completed={Boolean(selectedPdf.completed)}
                onToggleComplete={() =>
                  toggleMediaCompleted(selectedPdf, 'pdf')
                }
                onClose={() => setSelectedPdf(null)}
              />
            )}

            {/* Create section */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 mb-8">
              <h3 className="font-semibold text-lg mb-4">
                Add a Section
              </h3>

              <form
                onSubmit={handleCreateSection}
                className="flex flex-col sm:flex-row gap-3"
              >
                <input
                  value={sectionTitle}
                  onChange={e => setSectionTitle(e.target.value)}
                  placeholder="e.g. 03 - Understanding the Basics"
                  required
                  className="flex-1 bg-slate-800 border border-slate-700 rounded-lg p-3"
                />

                <button
                  disabled={saving}
                  className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-5 py-3 rounded-lg"
                >
                  Add Section
                </button>
              </form>
            </div>

            {/* Sections */}
            <h3 className="text-xl font-semibold mb-4">
              Course Sections
            </h3>

            {loadingSections ? (
              <p className="text-slate-400">Loading sections...</p>
            ) : sections.length === 0 ? (
              <p className="text-slate-400">
                No sections yet. Add your first section above.
              </p>
            ) : (
              <div className="space-y-4">
                {sections.map((section, index) => {
                  const content = sectionContents[section.id]
                  const progress = content ? sectionProgress(content) : null

                  return (
                    <div
                      key={section.id}
                      className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
                    >
                      {/* Section heading */}
                      <div className="flex items-center gap-2 p-2">
                        <button
                          onClick={() => toggleSection(section)}
                          className="flex-1 min-w-0 flex justify-between items-center p-3 text-left hover:bg-slate-800 rounded-lg"
                        >
                          <div className="min-w-0">
                            <h4 className="font-semibold truncate">
                              {section.title}
                            </h4>

                            <p className="text-slate-400 text-sm mt-1">
                              {content
                                ? `${content.counts.videos} videos · ${
                                    content.counts.pdfs
                                  } PDFs · ${
                                    content.counts.zipFiles
                                  } ZIP files${
                                    progress && progress.total > 0
                                      ? ` · ${progress.completed}/${progress.total} completed`
                                      : ''
                                  }`
                                : 'Click to view section content'}
                            </p>
                          </div>

                          <span className="text-blue-400 text-xl shrink-0 ml-3">
                            {expandedSection === section.id ? '−' : '+'}
                          </span>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleMoveSection(section, 'up')}
                            disabled={index === 0}
                            title="Move up"
                            className="px-2 py-2 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-sm"
                          >
                            ↑
                          </button>

                          <button
                            onClick={() => handleMoveSection(section, 'down')}
                            disabled={index === sections.length - 1}
                            title="Move down"
                            className="px-2 py-2 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-sm"
                          >
                            ↓
                          </button>

                          <button
                            onClick={() => handleRenameSection(section)}
                            title="Rename section"
                            className="px-2 py-2 rounded bg-slate-800 hover:bg-slate-700 text-xs"
                          >
                            Rename
                          </button>

                          <button
                            onClick={() => handleDeleteSection(section)}
                            title="Delete section"
                            className="px-2 py-2 rounded bg-red-950 hover:bg-red-900 text-red-300 text-xs"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {/* Expanded section */}
                      {expandedSection === section.id && (
                        <div className="border-t border-slate-800 p-5">
                          {!content ? (
                            <p className="text-slate-400">
                              {loadingSectionId === section.id
                                ? 'Loading section content...'
                                : 'Section content is unavailable.'}
                            </p>
                          ) : (
                            <>
                              {progress && progress.total > 0 && (
                                <div className="mb-6">
                                  <div className="flex justify-between text-xs text-slate-400 mb-2">
                                    <span>Section progress</span>
                                    <span>{progress.percent}%</span>
                                  </div>

                                  <ProgressBar percent={progress.percent} />
                                </div>
                              )}

                              {/* Videos */}
                              <div className="mb-8">
                                <h5 className="text-lg font-semibold mb-3 text-blue-400">
                                  Videos ({content.videos.length})
                                </h5>

                                {content.videos.length === 0 ? (
                                  <p className="text-slate-500 text-sm">
                                    No videos in this section.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {content.videos.map(video => (
                                      <div
                                        key={video.sectionMediaId}
                                        className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
                                      >
                                        <button
                                          onClick={() =>
                                            openVideo(
                                              video,
                                              section,
                                              content.videos
                                            )
                                          }
                                          className="flex-1 min-w-0 flex items-center justify-between gap-3 p-3 text-left"
                                        >
                                          <div className="flex items-center gap-3 min-w-0">
                                            <span className="text-blue-400">▶</span>

                                            <span className="text-slate-200 truncate">
                                              {video.title}
                                            </span>

                                            {video.completed && (
                                              <span className="text-emerald-400 text-xs shrink-0">
                                                ✓ Completed
                                              </span>
                                            )}
                                          </div>

                                          <span className="text-slate-500 text-xs shrink-0">
                                            {video.lastPosition > 0 &&
                                            !video.completed
                                              ? `Resume ${formatTime(video.lastPosition)} · `
                                              : ''}
                                            {formatFileSize(video.fileSize)}
                                          </span>
                                        </button>

                                        <button
                                          onClick={() =>
                                            toggleMediaCompleted(video, 'video')
                                          }
                                          title={
                                            video.completed
                                              ? 'Mark as not completed'
                                              : 'Mark as completed'
                                          }
                                          className="px-3 py-3 text-sm text-slate-300 hover:text-emerald-400 shrink-0"
                                        >
                                          {video.completed ? '↺' : '✓'}
                                        </button>

                                        <button
                                          onClick={() =>
                                            handleRemoveMedia(section.id, video)
                                          }
                                          title="Remove from section"
                                          className="px-3 py-3 text-sm text-slate-500 hover:text-red-400 shrink-0"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* PDFs */}
                              <div className="mb-8">
                                <h5 className="text-lg font-semibold mb-3 text-red-400">
                                  PDFs ({content.pdfs.length})
                                </h5>

                                {content.pdfs.length === 0 ? (
                                  <p className="text-slate-500 text-sm">
                                    No PDFs in this section.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {content.pdfs.map(pdf => (
                                      <div
                                        key={pdf.sectionMediaId}
                                        className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
                                      >
                                        <button
                                          onClick={() => openPdf(pdf, section)}
                                          className="flex-1 min-w-0 flex items-center justify-between gap-3 p-3 text-left"
                                        >
                                          <div className="flex items-center gap-3 min-w-0">
                                            <span className="text-red-400">PDF</span>

                                            <span className="text-slate-200 truncate">
                                              {pdf.title}
                                            </span>

                                            {pdf.completed && (
                                              <span className="text-emerald-400 text-xs shrink-0">
                                                ✓ Completed
                                              </span>
                                            )}
                                          </div>

                                          <span className="text-slate-500 text-xs shrink-0">
                                            {pdf.lastPage > 1 && !pdf.completed
                                              ? `Page ${pdf.lastPage} · `
                                              : ''}
                                            {formatFileSize(pdf.fileSize)}
                                          </span>
                                        </button>

                                        <button
                                          onClick={() =>
                                            toggleMediaCompleted(pdf, 'pdf')
                                          }
                                          title={
                                            pdf.completed
                                              ? 'Mark as not completed'
                                              : 'Mark as completed'
                                          }
                                          className="px-3 py-3 text-sm text-slate-300 hover:text-emerald-400 shrink-0"
                                        >
                                          {pdf.completed ? '↺' : '✓'}
                                        </button>

                                        <button
                                          onClick={() =>
                                            handleRemoveMedia(section.id, pdf)
                                          }
                                          title="Remove from section"
                                          className="px-3 py-3 text-sm text-slate-500 hover:text-red-400 shrink-0"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* ZIP files and other resources */}
                              <div>
                                <h5 className="text-lg font-semibold mb-3 text-emerald-400">
                                  ZIP Files and Other Resources (
                                  {content.resources.length})
                                </h5>

                                {content.resources.length === 0 ? (
                                  <p className="text-slate-500 text-sm">
                                    No additional resources in this section.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {content.resources.map(resource => (
                                      <div
                                        key={resource.id}
                                        className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 rounded-lg"
                                      >
                                        <button
                                          onClick={() =>
                                            setViewingResource({
                                              ...resource,
                                              sectionTitle: section.title
                                            })
                                          }
                                          className="flex-1 min-w-0 flex items-center justify-between gap-3 p-3 text-left"
                                        >
                                          <div className="flex items-center gap-3 min-w-0">
                                            <span className="text-emerald-400 uppercase text-xs">
                                              {resource.resource_type}
                                            </span>

                                            <span className="text-slate-200 truncate">
                                              {resource.display_name}
                                            </span>
                                          </div>

                                          <span className="text-slate-500 text-xs shrink-0">
                                            {formatFileSize(resource.file_size)}
                                          </span>
                                        </button>

                                        <a
                                          href={`/api/resources/${resource.id}/download`}
                                          title="Download"
                                          className="px-3 py-3 text-sm text-slate-400 hover:text-blue-400 shrink-0"
                                        >
                                          ↓
                                        </a>

                                        <button
                                          onClick={() =>
                                            handleRemoveResource(
                                              section.id,
                                              resource
                                            )
                                          }
                                          title="Remove from section"
                                          className="px-3 py-3 text-sm text-slate-500 hover:text-red-400 shrink-0"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {/* Course editor modal */}
        {editingCourse && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center p-4 overflow-y-auto">
            <form
              onSubmit={handleUpdateCourse}
              className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-xl p-6 mt-16"
            >
              <h2 className="text-xl font-semibold mb-5">
                Edit Course
              </h2>

              <div className="space-y-4">
                <input
                  value={editingCourse.title}
                  onChange={event =>
                    setEditingCourse(previous => ({
                      ...previous,
                      title: event.target.value
                    }))
                  }
                  placeholder="Course title"
                  required
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3"
                />

                <textarea
                  value={editingCourse.description}
                  onChange={event =>
                    setEditingCourse(previous => ({
                      ...previous,
                      description: event.target.value
                    }))
                  }
                  placeholder="Course description"
                  rows="3"
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3"
                />

                <input
                  value={editingCourse.category}
                  onChange={event =>
                    setEditingCourse(previous => ({
                      ...previous,
                      category: event.target.value
                    }))
                  }
                  placeholder="Category"
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3"
                />
              </div>

              <div className="flex justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setEditingCourse(null)}
                  className="bg-slate-800 hover:bg-slate-700 px-5 py-3 rounded-lg"
                >
                  Cancel
                </button>

                <button
                  disabled={saving}
                  className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-5 py-3 rounded-lg"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Resource viewer */}
        {viewingResource && (
          <ResourceViewer
            resource={viewingResource}
            onClose={() => setViewingResource(null)}
          />
        )}

        {/* Focus mode overlay / setup */}
        <FocusMode view={view} onStartFocus={handleStartFocus} />

      </div>
    </div>
  )
}

export default App
