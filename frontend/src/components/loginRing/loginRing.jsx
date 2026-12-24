import './loginRing.css'

// the blue line: waits, turns while checking, closes when done
function LoginRing({ step }) {
  return (
    <div className={'login-ring ' + step} aria-hidden="true">
      <svg className="login-ring-line" viewBox="0 0 152 152">
        <circle cx="76" cy="76" r="66" pathLength="100" />
      </svg>

      <div className="login-ring-center">
        {step === 'done' ? (
          <svg className="login-ring-check" viewBox="0 0 48 48">
            <path d="M10 26l9 9 20-22" pathLength="100" />
          </svg>
        ) : (
          <svg viewBox="0 0 48 48">
            <path d="M14 9.5a17 17 0 0 1 20 0M38 14a17 17 0 0 1 3 9.5v3a17 17 0 0 1-2 8M35 39.5a17 17 0 0 1-15 3.5M15.5 41A17 17 0 0 1 7 26.5v-3a17 17 0 0 1 3-9.5" />
            <path d="M14 29v-6a10 10 0 0 1 15.5-8.3M33.5 20a10 10 0 0 1 .5 3v4a10 10 0 0 1-16.5 7.5" />
            <path d="M24 20.5a3.5 3.5 0 0 1 3.5 3.5v2.5a3.5 3.5 0 0 1-7 0V24" />
          </svg>
        )}
      </div>
    </div>
  )
}

export default LoginRing
