import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import DamageForm from '../damageForm/damageForm'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import MoveForm from '../moveForm/moveForm'
import RoomForm from '../roomForm/roomForm'
import RoomView from '../roomView/roomView'
import TemperatureLog from '../temperatureLog/temperatureLog'
import '../stockTable/stockTable.css'
import './roomCom.css'

// One room alone on the screen: its 3D view, then the products of the chosen section
function RoomCom() {
  const { id } = useParams()
  const { pathname, search, key, state } = useLocation()
  const navigate = useNavigate()
  const [room, setRoom] = useState(null)
  const [chosen, setChosen] = useState(null) // the id of a section. null = the first one that has cartons
  const [action, setAction] = useState('') // the open form of the section: 'move' or 'damage'
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // key is new after each save, so we read the room again
  useEffect(() => {
    fetch('/api/get_rooms.php?id=' + id)
      .then((response) => response.json())
      .then((data) => (data.ok ? setRoom(data.room) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [id, key])

  const handleArchive = async () => {
    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/archive_room.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: room.id }),
      })
      const data = await response.json()
      if (data.ok) {
        navigate('/rooms/archived', { state: { message: `${room.name} is archived.` } })
        return
      }
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const handleClose = () => {
    setEditing(false)
    setChosen(null) // the sections may be new
  }

  if (!room) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />
  if (editing) return <RoomForm room={room} onClose={handleClose} />

  const { sections } = room
  // The search opens /rooms/1?section=4: this section is chosen, and it lights up
  const asked = Number(new URLSearchParams(search).get('section'))
  // Not there any more = another phone made the room smaller
  const section = sections.find((item) => item.id === (chosen ?? asked))
    ?? sections.find((item) => item.cartons > 0) ?? sections[0]
  const lit = chosen === null && section.id === asked
  const total = sections.reduce((sum, item) => sum + item.cartons, 0)

  const handleChoose = (index) => {
    setChosen(sections[index].id)
    setAction('')
  }

  const handleAction = (name) => {
    setChosen(section.id) // this section stays open, even if we empty it
    setAction(name)
  }

  // The same address again = a new key, so the room is read again
  const refresh = (message) => navigate(pathname + search, { replace: true, state: { message } })

  const handleSaved = (message) => {
    setAction('')
    refresh(message)
    window.scrollTo(0, 0)
  }

  return (
    <div className="page">
      <header>
        <div>
          <h1>{room.name}</h1>
          <p>
            <b>{total.toLocaleString('en')}</b> cartons
            <b>{room.temp === null ? 'No temperature yet' : room.temp.toFixed(1) + ' °C'}</b>
          </p>
        </div>
        <button className="button" onClick={handleArchive} disabled={saving}>
          <IconCom name="archive" /> {saving ? 'Saving...' : 'Archive'}
        </button>
        <Link className="button" to={'/rooms/count?room=' + room.id}><IconCom name="count" /> Count</Link>
        <button className="button blue" onClick={() => setEditing(true)}><IconCom name="edit" /> Edit room</button>
      </header>

      {state?.message && <p className="message" role="status">{state.message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}

      <RoomView sections={sections} chosen={sections.indexOf(section)} lit={lit} onChoose={handleChoose} />

      {/* key: the lines come in again when we choose another section */}
      <div className="box" key={section.id}>
        <div className="section-name">
          <h2>Section {section.code}</h2>
          {section.lots.length > 0 && !action && (
            <>
              <button className="button" onClick={() => handleAction('move')}><IconCom name="move" /> Move</button>
              <button className="button" onClick={() => handleAction('damage')}><IconCom name="damage" /> Damage</button>
            </>
          )}
        </div>
        {action === 'move' && (
          <MoveForm section={section} onSaved={handleSaved} onRefused={() => refresh('')} onClose={() => setAction('')} />
        )}
        {action === 'damage' && (
          <DamageForm section={section} onSaved={handleSaved} onRefused={() => refresh('')} onClose={() => setAction('')} />
        )}
        {section.lots.length === 0 && (
          <p className="box-empty">This section is empty. Cartons come here from a new import, or from another section.</p>
        )}
        {section.lots.length > 0 && (
          <table className="stock">
            <thead>
              <tr>
                <th>Product</th>
                <th>Cartons</th>
                <th>Expiry</th>
              </tr>
            </thead>
            <tbody>
              {section.lots.map((lot) => (
                <tr key={lot.id}>
                  <td>
                    {lot.product}
                    <small>{lot.vessel}, {lot.kg} kg</small>
                  </td>
                  <td>{lot.cartons.toLocaleString('en')}</td>
                  <td>
                    {lot.expiry}
                    {lot.days_left < 0 && <span className="expired">Expired</span>}
                    {lot.days_left >= 0 && lot.days_left <= 90 && (
                      <span className="near">{lot.days_left} days left</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <TemperatureLog room={room.id} onSaved={() => refresh('')} />
    </div>
  )
}

export default RoomCom
