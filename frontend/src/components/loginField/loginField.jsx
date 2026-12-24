import './loginField.css'

function LoginField({ ref, icon, label, name, type = 'text', autoComplete, value, onChange, show, readOnly }) {
  return (
    <label className={show ? 'login-field' : 'login-field hidden-field'} aria-hidden={!show}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {icon === 'user' && <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0" />}
        {icon === 'lock' && <path d="M8 10V7.5a4 4 0 0 1 8 0V10M7 10h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM12 14.5v2" />}
      </svg>
      <span>{label}</span>
      <input
        ref={ref}
        name={name}
        type={type}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck="false"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={show}
        readOnly={readOnly}
        tabIndex={show ? 0 : -1}
      />
    </label>
  )
}

export default LoginField
