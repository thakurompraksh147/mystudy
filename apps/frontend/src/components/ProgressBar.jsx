function ProgressBar({ percent = 0, className = '' }) {
  const value = Math.min(100, Math.max(0, Math.round(percent)))

  return (
    <div
      className={`w-full h-2 rounded-full bg-slate-800 overflow-hidden ${className}`}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-blue-500 transition-all duration-300"
        style={{ width: `${value}%` }}
      />
    </div>
  )
}

export default ProgressBar
