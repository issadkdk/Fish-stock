import { useState } from 'react'
import '../roomForm/roomForm.css'
import '../moveForm/moveForm.css'
import './palletForm.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// The words of each form. saved = our sentence after the save
const kinds = {
  in: { title: 'Pallets that came in', button: 'Add them', saved: (pallets) => `Saved. ${pallets} came in.` },
  out: { title: 'Pallets that went out', button: 'Take them out', saved: (pallets) => `Saved. ${pallets} went out.` },
  count: { title: 'How many are really there', button: 'Save the count', saved: (pallets) => `Saved. You have ${pallets} now.` },
}

// 3 big choices, each one with how many we have. The form for a broken pallet uses them too
export function PalletTypes({ types, type, onChoose }) {
  return (
    <fieldset className="pallet-types">
      <legend>Type</legend>
      {types.map((item) => (
        <label key={item.id}>
          <input type="radio" name="type" value={item.id} checked={type === item.id} required
            onChange={() => onChoose(item.id)} />
          {item.name}
          <b>{item.have.toLocaleString('en')}</b>
        </label>
      ))}
    </fieldset>
  )
}

// One form for 3 things: kind = in, out or count. A count is always today
// types = [{ id: 'vessel', name: 'Vessel pallets', have: 60 }, ...] from get_pallets.php. chosen = the type of the page
// onSaved = close the form and show our message. onRefused = the numbers changed, read them again
function PalletForm({ kind, types, chosen, onSaved, onRefused, onClose }) {
  const [requestId] = useState(makeId)
  const [type, setType] = useState(chosen)
  const [pallets, setPallets] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { title, button, saved } = kinds[kind]
  const have = types.find((item) => item.id === type)?.have
  const change = Number(pallets) - have // for a count

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)

    try {
      const response = await fetch('/api/create_pallet_movement.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_id: requestId, type, kind, pallets, date, note }),
      })
      const data = await response.json()
      if (data.ok) return onSaved(saved(`${Number(pallets).toLocaleString('en')} ${type} ${Number(pallets) === 1 ? 'pallet' : 'pallets'}`))
      setError(data.error)
      onRefused()
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="section-form pallet-form" onSubmit={handleSubmit}>
      <h2>{title}</h2>

      <PalletTypes types={types} type={type} onChoose={setType} />

      <div className="pallet-fields">
        <label className="field">
          Pallets
          <input type="number" min={kind === 'count' ? 0 : 1} max={kind === 'out' ? have : 1000000} step="1" inputMode="numeric"
            value={pallets} required onChange={(event) => setPallets(event.target.value)} />
          {kind === 'count' && type && pallets !== '' && (
            <small>{change === 0 ? 'The same as here.' : `Here it was ${have.toLocaleString('en')}, so ${change > 0 ? '+' : ''}${change.toLocaleString('en')}.`}</small>
          )}
        </label>
        {kind !== 'count' && (
          <label className="field">
            Date
            <input type="date" value={date} min="2000-01-01" max={today()} required onChange={(event) => setDate(event.target.value)} />
          </label>
        )}
        <label className="field">
          Note
          <input value={note} maxLength="1000" placeholder="If you want" autoComplete="off"
            onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>

      {error && <p className="message error" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : button}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default PalletForm
