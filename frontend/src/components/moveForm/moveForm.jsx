import { useState } from 'react'
import SectionPicker from '../sectionPicker/sectionPicker'
import '../roomForm/roomForm.css'
import './moveForm.css'

const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// Cartons go from this section to other ones, in the same room or in other rooms. The rest stays here
// section = { id: 4, code: 'A', lots: [{ id: 1, product, vessel, kg, cartons, production_date, expiry_date }, ...] }
//           from get_rooms.php
// onSaved = close the form and show our message. onRefused = the numbers changed, read them again
function MoveForm({ section, onSaved, onRefused, onClose }) {
  const { lots } = section
  const [requestId] = useState(makeId)
  const [lotId, setLotId] = useState(lots.length === 1 ? String(lots[0].id) : '')
  const [cartons, setCartons] = useState('')
  const [places, setPlaces] = useState([{ room: '', section: '', cartons: '' }]) // where they go
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const lot = lots.find((item) => String(item.id) === lotId)

  // One section only: all the cartons go there, so nobody writes the number twice
  const handleCartons = (value) => {
    setCartons(value)
    if (places.length === 1) setPlaces([{ ...places[0], cartons: value }])
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    const placed = places.reduce((sum, place) => sum + Number(place.cartons), 0)
    const moved = Number(cartons).toLocaleString('en')
    if (placed !== Number(cartons)) return setError(`The cartons in the new sections must add up to ${moved}.`)
    setSaving(true)

    try {
      const response = await fetch('/api/create_move.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_id: requestId, lot: lotId, from: section.id, places }),
      })
      const data = await response.json()
      if (data.ok) return onSaved(`Saved. ${lot.product}: ${moved} cartons moved to ${places.length} ${places.length === 1 ? 'section' : 'sections'}.`)
      setError(data.error)
      onRefused()
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="section-form" onSubmit={handleSubmit}>
      <h3>Move or split cartons</h3>
      <div className="section-fields move-fields">
        <label className="field">
          Product
          <select value={lotId} onChange={(event) => setLotId(event.target.value)} required>
            <option value="">Choose</option>
            {lots.map((item) => <option key={item.id} value={item.id}>{item.product}, {item.vessel}, {item.kg} kg</option>)}
          </select>
        </label>
        <label className="field">
          Cartons to move
          <input type="number" min="1" max={lot?.cartons} step="1" inputMode="numeric" value={cartons} required
            onChange={(event) => handleCartons(event.target.value)} />
          {lot && <small>{lot.cartons.toLocaleString('en')} are here</small>}
        </label>
        <button type="button" className="button" disabled={!lot} onClick={() => handleCartons(String(lot.cartons))}>All of them</button>
      </div>

      <SectionPicker places={places} total={cartons} leaving={section.id}
        goods={lot && { product: lot.product, production: lot.production_date, expiry: lot.expiry_date }}
        onChange={(news) => { setPlaces(news); setError('') }} />

      {error && <p className="message error" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Move them'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default MoveForm
