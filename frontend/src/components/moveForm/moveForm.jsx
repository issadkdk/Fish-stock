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

// Cartons go from this section to another one, in the same room or in another room
// section = { id: 4, code: 'A', lots: [{ id: 1, product, vessel, kg, cartons }, ...] } from get_rooms.php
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

  const handleSubmit = async (event) => {
    event.preventDefault()
    const to = places[0].section
    if (to === String(section.id)) return setError('The cartons are already in this section. Choose another one.')
    setError('')
    setSaving(true)

    try {
      const response = await fetch('/api/create_move.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_id: requestId, lot: lotId, from: section.id, to, cartons }),
      })
      const data = await response.json()
      if (data.ok) return onSaved(`Saved. ${lot.product}: ${Number(cartons).toLocaleString('en')} cartons moved.`)
      setError(data.error)
      onRefused()
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="section-form" onSubmit={handleSubmit}>
      <h3>Move cartons to another section</h3>
      <div className="section-fields">
        <label className="field">
          Product
          <select value={lotId} onChange={(event) => setLotId(event.target.value)} required>
            <option value="">Choose</option>
            {lots.map((item) => <option key={item.id} value={item.id}>{item.product}, {item.vessel}, {item.kg} kg</option>)}
          </select>
        </label>
        <label className="field">
          Cartons
          <input type="number" min="1" max={lot?.cartons} step="1" inputMode="numeric" value={cartons} required
            onChange={(event) => setCartons(event.target.value)} />
          {lot && <small>{lot.cartons.toLocaleString('en')} are here</small>}
        </label>
      </div>

      <SectionPicker places={places} onChange={setPlaces} />

      {error && <p className="message error" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Move them'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default MoveForm
