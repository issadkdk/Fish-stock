import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import IconCom from '../iconCom/iconCom'
import './sectionPicker.css'

// Where the cartons go, or where they leave from: first the room, then the section.
// places = [{ room: '1', section: '4', cartons: '600' }, ...]
// total = the cartons that must be placed. Without it we choose one section only
// from = the only rooms we can choose: [{ id: 1, name: 'Room 1', sections: [{ id: 4, code: 'A', cartons: 620 }] }]
//        Without it we can choose any room, and we read them from the database
function SectionPicker({ places, onChange, total, from }) {
  const [names, setNames] = useState(null) // all the rooms: [{ id: 1, name: 'Room 1' }, ...]
  const [sections, setSections] = useState({}) // the sections of each room we chose: { 1: [...], 2: [...] }
  const [error, setError] = useState('')
  const rooms = from ?? names

  useEffect(() => {
    if (from) return
    fetch('/api/get_rooms.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setNames(data.rooms) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [from])

  const change = (index, news) =>
    onChange(places.map((place, item) => (item === index ? { ...place, ...news } : place)))

  const handleRoom = (index, room) => {
    change(index, { room, section: '' })
    if (from || !room) return
    setError('')
    fetch('/api/get_rooms.php?id=' + room)
      .then((response) => response.json())
      .then((data) => (data.ok ? setSections((old) => ({ ...old, [room]: data.room.sections })) : setError(data.error)))
      .catch(() => setError('No connection. Choose the room again.'))
  }

  const sectionsOf = (room) =>
    (from ? from.find((item) => String(item.id) === room)?.sections : sections[room]) ?? []

  // only the cartons that have a section are placed
  const placed = places.reduce((sum, place) => sum + (place.section ? Number(place.cartons) : 0), 0)
  const left = Number(total) - placed

  const message = error && <p className="message error" role="alert">{error}</p>
  if (!rooms) return message || <p className="picker-note">Reading the rooms...</p>
  if (rooms.length === 0) {
    return <p className="picker-note">There is no room yet. <Link to="/rooms/new">Add a room</Link> first.</p>
  }

  return (
    <div className="picker">
      {places.map((place, index) => (
        <div className={total === undefined ? 'picker-place one' : 'picker-place'} key={index}>
          <label className="field">
            Room
            <select value={place.room} onChange={(event) => handleRoom(index, event.target.value)} required>
              <option value="">Choose</option>
              {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
            </select>
          </label>

          <label className="field">
            Section
            <select value={place.section} disabled={!place.room} required
              onChange={(event) => change(index, { section: event.target.value })}>
              <option value="">Choose</option>
              {sectionsOf(place.room).map((section) => (
                <option key={section.id} value={section.id}>
                  {section.code}, {section.cartons === 0 ? 'empty' : section.cartons.toLocaleString('en') + ' cartons'}
                </option>
              ))}
            </select>
          </label>

          {total !== undefined && (
            <label className="field">
              Cartons
              <input type="number" min="1" step="1" inputMode="numeric" value={place.cartons} required
                onChange={(event) => change(index, { cartons: event.target.value })} />
            </label>
          )}

          {places.length > 1 && (
            <button type="button" className="round-button" aria-label="Remove this section"
              onClick={() => onChange(places.filter((_, item) => item !== index))}>
              <IconCom name="close" />
            </button>
          )}
        </div>
      ))}
      {message}

      {total !== undefined && (
        <div className="picker-end">
          <button type="button" className="button"
            onClick={() => onChange([...places, { room: '', section: '', cartons: left > 0 ? String(left) : '' }])}>
            <IconCom name="plus" /> Another section
          </button>
          {left > 0 && <span className="picker-left">{left.toLocaleString('en')} not placed yet</span>}
          {left < 0 && <span className="picker-left">{(-left).toLocaleString('en')} too many</span>}
          {left === 0 && placed > 0 && <span className="picker-done"><IconCom name="check" /> All placed</span>}
        </div>
      )}
    </div>
  )
}

export default SectionPicker
