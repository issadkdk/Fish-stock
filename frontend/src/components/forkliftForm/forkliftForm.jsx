import { useState } from 'react'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../moveForm/moveForm.css'
import './forkliftForm.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

const fuels = ['diesel', 'gas']

// Add a forklift, or edit one
// forklift = the one we edit, from get_forklifts.php. For a new one it's only { fuel }: the open tab comes first
// onSaved = close the form and read the numbers again
function ForkliftForm({ forklift, onSaved, onClose }) {
  const isNew = !forklift.id
  const [requestId] = useState(makeId)
  const [fuel, setFuel] = useState(forklift.fuel)
  const [oilDays, setOilDays] = useState(forklift.oil_days ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    const fields = Object.fromEntries(new FormData(event.currentTarget)) // name, model, oil_days and oil_from
    const who = isNew ? { request_id: requestId } : { id: forklift.id, action: 'edit' }

    try {
      const response = await fetch(isNew ? '/api/create_forklift.php' : '/api/update_forklift.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, ...who, fuel }),
      })
      const data = await response.json()
      if (data.ok) return onSaved(fields.name.trim(), fuel)
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="section-form forklift-form" onSubmit={handleSubmit}>
      <h2>{isNew ? 'Add a forklift' : 'Edit ' + forklift.name}</h2>

      <div className="form-grid">
        <label className="field">
          Name
          <input name="name" defaultValue={forklift.name} maxLength="100" autoComplete="off" required />
        </label>
        <fieldset className="choice" disabled={forklift.has_fuel}
          style={{ '--count': fuels.length, '--chosen': fuels.indexOf(fuel) }}>
          <legend>Type</legend>
          {fuels.map((item) => (
            <label key={item}>
              <input type="radio" name="fuel" value={item} checked={fuel === item} onChange={() => setFuel(item)} />
              {item === 'gas' ? 'Gas' : 'Diesel'}
            </label>
          ))}
        </fieldset>
        <label className="field">
          Model
          <input name="model" defaultValue={forklift.model} maxLength="100" placeholder="If you want" autoComplete="off" />
        </label>
        {forklift.has_fuel && <p className="form-note">The type can't change, because fuel is already saved.</p>}
        <label className="field">
          Change the oil every ... days
          <input type="number" name="oil_days" min="1" max="1000" step="1" inputMode="numeric" placeholder="If you want"
            value={oilDays} onChange={(event) => setOilDays(event.target.value)} />
        </label>
        {/* only with the days: we count from here until the first oil change is written. Then the history knows the last one */}
        {oilDays !== '' && forklift.has_oil && (
          <>
            <input type="hidden" name="oil_from" value={forklift.oil_from ?? today()} />
            <p className="form-note">The days are counted from the last oil change in the history.</p>
          </>
        )}
        {oilDays !== '' && !forklift.has_oil && (
          <label className="field">
            Last oil change
            <input type="date" name="oil_from" defaultValue={forklift.oil_from ?? today()} min="2000-01-01" max={today()} required />
          </label>
        )}
      </div>

      {error && <p className="message error" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : isNew ? 'Add it' : 'Save changes'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default ForkliftForm
