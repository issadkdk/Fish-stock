import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router'
import LoadingCom from '../loadingCom/loadingCom'
import RoomPlan from '../roomPlan/roomPlan'
import './roomForm.css'

// The 3D is big, so it comes only when we open a room. When it can't come, only the 3D is missing and not the page
const NoView = () => <p className="message warning">The 3D room did not load. Everything else on this page works. Check the connection, and reload the page to see it.</p>
const RoomView = lazy(() => import('../roomView/roomView').catch(() => ({ default: NoView })))
const measures = ['x', 'y', 'width', 'length']

// One field for a measure in meters. It keeps our letters while we write: "3." is not a number yet, and an empty field is not 0.
// When the finger moves the section on the plan, the field shows the new number
function MeterField({ label, note, min, max, value, onNumber }) {
  const [typed, setTyped] = useState(null) // { text: '3.', number: 3 }

  const handleChange = (event) => {
    const text = event.target.value
    const number = text ? Number(text) : value
    setTyped({ text, number })
    onNumber(number)
  }

  return (
    <label className="field">
      {label}
      <input type="number" min={min} max={max} step="0.01" inputMode="decimal" required
        value={typed?.number === value ? typed.text : value} onChange={handleChange} onBlur={() => setTyped(null)} />
      {note && <small>{note}</small>}
    </label>
  )
}

// Add a room, or edit one: room = the room we edit, onClose = go back to it.
// First the real size of the room, then the sections: anywhere on the plan, and the 3D room follows
function RoomForm({ room, onClose }) {
  const [name, setName] = useState(room?.name ?? '')
  const [size, setSize] = useState({
    width: room?.width ?? 12, length: room?.length ?? 20, height: room?.height ?? 5, door: room?.door ?? 4.8,
  })
  const [sections, setSections] = useState(room?.sections ?? [])
  const [known] = useState(room?.sections.map((item) => item.id)) // the sections this form showed at the start, update_room.php checks them
  const [chosen, setChosen] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()
  const section = sections[chosen]
  const isReady = size.width >= 3 && size.length >= 2 && size.height >= 2 && size.width <= 100 && size.length <= 100

  const change = (news) =>
    setSections(sections.map((item, index) => (index === chosen ? { ...item, ...news } : item)))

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
          known,
          name,
          ...size,
          sections: sections.map(({ id, code, x, y, width, length }) => ({ id, code, x, y, width, length })),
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

  // from = the object that has this measure, onNews = save the new number
  const meters = (label, key, from, onNews, min, max, note) => (
    <MeterField key={key} label={label} note={note} min={min} max={max} value={from[key]} onNumber={(number) => onNews({ [key]: number })} />
  )
  const labels = { x: 'From left', y: 'From door', width: 'Width', length: 'Length' }

  return (
    <form className="page room-form" onSubmit={handleSubmit}>
      <header>
        <h1>{room ? `Edit ${room.name}` : 'Add room'}</h1>
      </header>

      <div className="box room-size">
        <label className="field">
          Room name
          <input value={name} onChange={(event) => setName(event.target.value)}
            placeholder="Room 1" maxLength="50" required />
        </label>
        {meters('Width, m', 'width', size, (news) => setSize({ ...size, ...news }), 3, 100, 'The wall of the door')}
        {meters('Length, m', 'length', size, (news) => setSize({ ...size, ...news }), 2, 100, 'From the door to the end')}
        {meters('Height, m', 'height', size, (news) => setSize({ ...size, ...news }), 2, 15, 'Pallets stop 0.5 m lower')}
        {meters('Door, m', 'door', size, (news) => setSize({ ...size, ...news }), 0, 97.6, 'From the left corner')}
      </div>

      {isReady && (
        <div className="room-draw">
          <div className="box room-plan">
            <RoomPlan room={size} sections={sections} chosen={chosen} onChoose={setChosen} onChange={setSections} />
          </div>
          <div className="box">
            {!section && <p className="box-empty">Press Add section, then move it with your finger to its place. Leave an aisle of 2.5 to 3 m for the forklift.</p>}
            {section && (
              <>
                <div className="room-measures">
                  <label className="field">
                    Section
                    <input value={section.code} onChange={(event) => change({ code: event.target.value })} maxLength="30" required />
                  </label>
                  {measures.map((key) => meters(labels[key] + ', m', key, section, change, key === 'x' || key === 'y' ? 0 : 1, 100))}
                </div>
                {section.cartons > 0 && <p className="box-empty">It has {section.cartons.toLocaleString('en')} cartons. They move with it.</p>}
              </>
            )}
          </div>
          <Suspense fallback={<LoadingCom />}>
            <RoomView room={size} sections={sections} chosen={chosen} onChoose={setChosen} />
          </Suspense>
        </div>
      )}

      {error && <p className="message error" role="alert">{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save room'}</button>
        {room && <button type="button" className="button" onClick={onClose}>Cancel</button>}
      </div>
    </form>
  )
}

export default RoomForm
