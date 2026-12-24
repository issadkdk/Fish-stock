import { useState } from 'react'
import { useNavigate } from 'react-router'
import RoomView from '../roomView/roomView'
import './roomForm.css'

const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

// Cuts the room into 2 rows again. A section with cartons keeps its place and its name,
// and the empty ones take the free letters: row 1 first, then row 2.
// sections = what we see now, saved = the sections in the database
function split(sections, saved, count) {
  const full = sections.filter((section) => section.cartons > 0)
  const used = full.map((section) => section.code.toUpperCase())
  const free = letters.filter((letter) => !used.includes(letter))

  return Array.from({ length: count }, (_, index) => {
    const row = index < count / 2 ? 1 : 2
    const col = (index % (count / 2)) + 1
    const isHere = (section) => section.row === row && section.col === col
    const stays = full.find(isHere)
    if (stays) return stays

    const code = free.shift()
    // the same place and the same name as before = the same section
    const same = saved.find((section) => isHere(section) && section.code === code)
    return { id: same?.id ?? null, code, row, col, cartons: 0 }
  })
}

// Add a room, or edit one: room = the room we edit, onClose = go back to it
function RoomForm({ room, onClose }) {
  const saved = room?.sections ?? []
  const [name, setName] = useState(room?.name ?? '')
  const [sections, setSections] = useState(() => (room ? saved : split([], [], 8)))
  const [chosen, setChosen] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()

  // the farthest section that has cartons: the room can't be smaller than that
  const last = sections.filter((section) => section.cartons > 0).sort((a, b) => b.col - a.col)[0]

  const handleSize = (event) => {
    setSections(split(sections, saved, Number(event.target.value)))
    setChosen(0)
  }

  const handleRename = (event) => {
    const code = event.target.value
    setSections(sections.map((section, index) => (index === chosen ? { ...section, code } : section)))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)

    try {
      const response = await fetch(room ? '/api/update_room.php' : '/api/create_room.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: room?.id,
          name,
          sections: sections.map(({ id, code, row, col }) => ({ id, code, row, col })),
        }),
      })
      const data = await response.json()

      if (data.ok) {
        // the room reads itself again, and it shows this message
        navigate('/rooms/' + data.id, { replace: Boolean(room), state: { message: `${name} is saved.` } })
        onClose?.()
        return
      }
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="page room-form" onSubmit={handleSubmit}>
      <header>
        <h1>{room ? `Edit ${room.name}` : 'Add room'}</h1>
      </header>

      <RoomView sections={sections} chosen={chosen} onChoose={setChosen} />

      <div className="box">
        <label className="field">
          Room name
          <input value={name} onChange={(event) => setName(event.target.value)}
            placeholder="Room 1" maxLength="50" required />
        </label>

        <label className="field">
          <span className="room-form-count">Sections <b>{sections.length}</b></span>
          <input type="range" min={last ? last.col * 2 : 2} max="26" step="2"
            value={sections.length} onChange={handleSize} />
          <small>
            {last ? `Section ${last.code} has cartons, so the room can't be smaller than ${last.col * 2}.` : 'Always 2 rows.'}
          </small>
        </label>

        <label className="field">
          Name of the chosen section
          <input value={sections[chosen].code} onChange={handleRename} maxLength="30" required />
          <small>Press a section in the room to choose it.</small>
        </label>

        {error && <p className="message error" role="alert">{error}</p>}

        <div className="form-buttons">
          <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save room'}</button>
          {room && <button type="button" className="button" onClick={onClose}>Cancel</button>}
        </div>
      </div>
    </form>
  )
}

export default RoomForm
