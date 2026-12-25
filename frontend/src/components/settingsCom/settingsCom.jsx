import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router'
import LoadingCom from '../loadingCom/loadingCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import './settingsCom.css'

const show = (element) => element?.scrollIntoView({ block: 'center' }) // a message is never out of the screen

// One picture: the one in the database, or the new one that we chose and did not save yet
// name = its name in get_image.php, code = from get_home.php, null = no picture
function PictureField({ title, name, code, field = name }) {
  const [chosen, setChosen] = useState('') // the address of the new picture, only in this browser
  const [error, setError] = useState('')
  const picture = chosen || (code && `/api/get_image.php?name=${name}&v=${code}`)

  const handleChoose = (event) => {
    const file = event.target.files[0]
    const big = file?.size > 1000000
    if (big) event.target.value = ''
    setError(big ? 'This picture is too big. Choose one under 1 MB.' : '')
    setChosen(file && !big ? URL.createObjectURL(file) : '')
  }

  return (
    <label className={'field picture picture-' + name}>
      {title}
      {picture ? <img src={picture} alt="" /> : <span className="picture-empty">No picture yet</span>}
      <input type="file" name={field} accept="image/jpeg,image/png,image/webp" onChange={handleChoose} />
      {error ? <small className="message error" role="alert">{error}</small> : <small>JPG, PNG or WebP, under 1 MB.</small>}
    </label>
  )
}

// A box with its own Save button. PHP reads the fields by their names
function SettingsForm({ title, file, saved, onSaved, children }) {
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null) // { ok, text }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setMessage(null)

    try {
      const response = await fetch(`/api/${file}.php`, { method: 'POST', body: new FormData(event.currentTarget) })
      const data = await response.json()
      setMessage({ ok: data.ok, text: data.ok ? saved : data.error })
      if (data.ok) onSaved()
    } catch {
      setMessage({ ok: false, text: 'No connection. Try again.' })
    }
    setSaving(false)
  }

  return (
    <form className="box form-grid settings" onSubmit={handleSubmit} onChange={() => setMessage(null)}>
      <h2>{title}</h2>
      {children}
      {message && (
        <p className={message.ok ? 'message' : 'message error'} role={message.ok ? 'status' : 'alert'} ref={show}>{message.text}</p>
      )}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
      </div>
    </form>
  )
}

// The company and me
function SettingsCom() {
  const setHome = useOutletContext() // HomePage shows the new name and pictures right away
  const [data, setData] = useState(null) // { company, user }
  const [reads, setReads] = useState(0) // +1 after each save: read again
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_home.php')
      .then((response) => response.json())
      .then((result) => {
        if (!result.ok) return setError(result.error)
        setData(result)
        setHome(result)
      })
      .catch(() => setError('No connection. Try again.'))
  }, [reads, setHome])

  if (!data) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const { company, user } = data
  const handleSaved = () => setReads((reads) => reads + 1) // the 2 boxes can save at the same moment

  return (
    <div className="page">
      <header>
        <h1>Settings</h1>
      </header>

      <SettingsForm title="Company" file="update_company" saved="The company is saved." onSaved={handleSaved}>
        <label className="field">
          Name
          <input name="name" defaultValue={company.name} maxLength="100" required />
        </label>
        <label className="field">
          Email
          <input type="email" name="email" defaultValue={company.email ?? ''} maxLength="100" />
        </label>
        <label className="field">
          Phone
          <input type="tel" name="phone" defaultValue={company.phone ?? ''} maxLength="30" />
        </label>
        <label className="field">
          Address
          <input name="address" defaultValue={company.address ?? ''} maxLength="255" />
        </label>
        <PictureField key={'logo' + company.logo} title="Logo, for the PDFs" name="logo" code={company.logo} />
        <PictureField key={'back' + company.background} title="Background of the app" name="background" code={company.background} />
      </SettingsForm>

      <SettingsForm title="Me" file="update_profile" saved="Your profile is saved." onSaved={handleSaved}>
        <label className="field">
          Login name
          <input name="username" defaultValue={user.username} maxLength="50" autoComplete="username" required />
          <small>You write this name to log in. The password stays the same.</small>
        </label>
        <PictureField key={user.photo} title="My picture" name="profile" field="photo" code={user.photo} />
      </SettingsForm>
    </div>
  )
}

export default SettingsCom
