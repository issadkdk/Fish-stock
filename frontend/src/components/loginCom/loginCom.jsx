import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import ThemeSwitch from '../themeSwitch/themeSwitch'
import LoginRing from '../loginRing/loginRing'
import LoginField from '../loginField/loginField'
import './loginCom.css'

function LoginCom() {
  const [step, setStep] = useState('username') // username, password, checking, done
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [company, setCompany] = useState('')
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')
  const usernameInput = useRef(null)
  const passwordInput = useRef(null)
  const navigate = useNavigate()

  // the company name comes from the database
  useEffect(() => {
    fetch('/api/get_company.php')
      .then((response) => response.json())
      .then((data) => setCompany(data.name))
      .catch(() => {}) // the page still works without the name
  }, [])

  const changeTheme = () => {
    localStorage.setItem('theme', dark ? 'light' : 'dark')
    setDark(!dark)
  }

  const goToPassword = () => {
    setStep('password')
    passwordInput.current.focus()
  }

  const goToUsername = () => {
    setError('')
    setPassword('')
    setStep('username')
    usernameInput.current.focus()
  }

  const handleLogin = async () => {
    setError('')
    setStep('checking')

    try {
      const response = await fetch('/api/login.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await response.json()

      if (data.ok) {
        setStep('done')
        setTimeout(() => navigate('/home'), 1000) // time to see the check mark
        return
      }
      setError(data.error)
      setPassword('')
    } catch {
      setError('No connection. Try again.')
    }

    setStep('password')
    passwordInput.current.focus()
  }

  // the round button and the Enter key both come here
  const handleSubmit = (e) => {
    e.preventDefault()
    if (step === 'username') goToPassword()
    if (step === 'password') handleLogin()
  }

  return (
    <main className={dark ? 'login dark' : 'login'}>
      <div className="login-box">
        <ThemeSwitch dark={dark} onChange={changeTheme} />

        <form className="login-card" onSubmit={handleSubmit}>
          <p className="login-name">{company}</p>

          <LoginRing step={step} />

          <div className="login-text" aria-live="polite">
            {step === 'username' && <><h1>Welcome back</h1><p>Sign in to your stock</p></>}
            {step === 'password' && (
              <>
                <h1>Welcome back</h1>
                <p>
                  <span className="login-user">{username}</span>
                  <button type="button" onClick={goToUsername}>Change</button>
                </p>
              </>
            )}
            {step === 'checking' && <><h1>One moment</h1><p>Checking your password</p></>}
            {step === 'done' && <><h1>You're in</h1><p>Opening your stock</p></>}
          </div>

          {/* both fields stay on the page, so the browser can fill saved passwords */}
          <div className={error ? 'login-fields login-shake' : 'login-fields'}>
            <LoginField
              ref={usernameInput}
              icon="user"
              label="Username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={setUsername}
              show={step === 'username'}
            />
            <LoginField
              ref={passwordInput}
              icon="lock"
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
              show={step !== 'username'}
              readOnly={step === 'checking' || step === 'done'}
            />
          </div>

          <p className="login-error" role="alert">{error}</p>

          <div className={'login-dots ' + step}>
            <span></span><span></span><span></span>
          </div>

          <button
            className="login-next"
            type="submit"
            aria-label={step === 'username' ? 'Next' : 'Sign in'}
            disabled={step === 'checking' || step === 'done'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12h16M13 5l7 7-7 7" />
            </svg>
          </button>
        </form>
      </div>
    </main>
  )
}

export default LoginCom
