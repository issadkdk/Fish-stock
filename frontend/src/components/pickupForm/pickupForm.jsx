import { useState } from 'react'
import SectionPicker from '../sectionPicker/sectionPicker'
import '../roomForm/roomForm.css'
import './pickupForm.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time is UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// The customer collects cartons of one reserved line, all of them or a part.
// item = { id: 7, date: '2026-12-03', left: 600, rooms: [...], ... } from get_reserved.php
// onSaved = close the form. onRefused = the numbers changed, read them again
function PickupForm({ item, onSaved, onRefused, onClose }) {
  const [form, setForm] = useState(() => {
    const { rooms } = item
    const only = rooms.length === 1 && rooms[0].sections.length === 1 // all the cartons are in one section
    return {
      request_id: makeId(), item: item.id, date: today(), cartons: '',
      places: [{ room: only ? String(rooms[0].id) : '', section: only ? String(rooms[0].sections[0].id) : '', cartons: '' }],
    }
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { cartons, places } = form

  const change = (news) => {
    setForm({ ...form, ...news })
    setError('')
  }

  // One section only: all the cartons leave from it, so nobody writes the number twice
  const handleCartons = (value) =>
    change({ cartons: value, places: places.length === 1 ? [{ ...places[0], cartons: value }] : places })

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    const placed = places.reduce((sum, place) => sum + Number(place.cartons), 0)
    if (placed !== Number(cartons)) return setError(`The cartons from the sections must add up to ${cartons}.`)
    setSaving(true)

    try {
      const response = await fetch('/api/create_pickup.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await response.json()
      if (data.ok) return onSaved()
      setError(data.error)
      onRefused()
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="pickup-form" onSubmit={handleSubmit}>
      <div className="pickup-fields">
        <label className="field">
          Cartons taken
          <input type="number" min="1" max={item.left} step="1" inputMode="numeric" value={cartons} required autoFocus
            onChange={(event) => handleCartons(event.target.value)} />
        </label>
        <label className="field">
          Date
          <input type="date" value={form.date} min={item.date} max={today()} required
            onChange={(event) => change({ date: event.target.value })} />
        </label>
      </div>

      <SectionPicker places={places} total={cartons} from={item.rooms} onChange={(news) => change({ places: news })} />

      {error && <p className="message error" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save pickup'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default PickupForm
