import './themeSwitch.css'

function ThemeSwitch({ dark, onChange }) {
  return (
    <button
      type="button"
      className="theme-switch"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      onClick={onChange}
    >
      <span className="theme-knob">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {dark ? (
            <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />
          ) : (
            <path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
          )}
        </svg>
      </span>
    </button>
  )
}

export default ThemeSwitch
