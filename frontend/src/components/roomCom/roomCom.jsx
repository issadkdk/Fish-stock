import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import DamageForm from '../damageForm/damageForm'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import MoveForm from '../moveForm/moveForm'
import RoomForm from '../roomForm/roomForm'
import TemperatureLog from '../temperatureLog/temperatureLog'
import './roomCom.css'

// The 3D is big, so it comes only when we open a room. When it can't come, only the 3D is missing and not the page
const NoView = () => <p className="message warning">The 3D room did not load. Everything else on this page works. Check the connection, and reload the page to see it.</p>
const RoomView = lazy(() => import('../roomView/roomView').catch(() => ({ default: NoView })))
const types = { vessel: 'Vessel', container: 'Container', opening: 'Opening stock' }
const number = (value) => value.toLocaleString('en')
const tons = (cartons, kg) => ((cartons * kg) / 1000).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// One room alone on the screen: its 3D view, then what we pressed in it, with all the details
function RoomCom() {
  const { id } = useParams()
  const { pathname, search, key, state } = useLocation()
  const navigate = useNavigate()
  const [room, setRoom] = useState(null)
  const [chosen, setChosen] = useState(null) // the id of a section. null = the first one that has cartons
  const [lotId, setLotId] = useState(null) // the open product. null = the first one of the section
  const [action, setAction] = useState('') // the open form of the section: 'move' or 'damage'
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const details = useRef(null) // the title under the room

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
  const lit = chosen === null && section?.id === asked
  const lots = section?.lots ?? [] // a new room has no section yet
  const lot = lots.find((item) => item.id === lotId) ?? lots[0]
  const total = sections.reduce((sum, item) => sum + item.cartons, 0)
  const weight = lots.reduce((sum, item) => sum + item.cartons * item.kg, 0)

  // We press a section, or the cartons of one product in it
  const handleChoose = (index, newLot) => {
    setChosen(sections[index].id)
    setLotId(newLot ?? null)
    setAction('')
    details.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) // on a phone it can be under the screen
  }

  const handleAction = (name) => {
    setChosen(section.id) // this section stays open, even if we empty it
    setAction(name)
  }

  // The same address again = a new key, so the room is read again
  const refresh = (message) => navigate(pathname + search, { replace: true, state: { message } })

  // The form starts with the room of now: a move or another phone may have added a section
  const handleEdit = () => {
    setError('')
    setAction('')
    setRoom(null)
    setEditing(true)
    refresh('')
  }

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
        <button className="button blue" onClick={handleEdit}><IconCom name="edit" /> Edit room</button>
      </header>

      {state?.message && <p className="message" role="status">{state.message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}

      <Suspense fallback={<LoadingCom />}>
        <RoomView room={room} sections={sections} chosen={sections.indexOf(section)} mark={lot?.id} lit={lit} onChoose={handleChoose} />
      </Suspense>

      <div className="box" aria-live="polite">
        <div className="section-name" ref={details}>
          <div>
            <h2>{section ? 'Section ' + section.code : 'No section yet'}</h2>
            {lot && <p>{number(section.cartons)} cartons, {tons(weight, 1)} tons</p>}
          </div>
          {lot && !action && (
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
        {!lot && (
          <p className="box-empty">
            {section
              ? 'This section is empty. Cartons come here from a new import, or from another section.'
              : 'Press Edit room, then add the sections where you want the pallets.'}
          </p>
        )}

        {/* one line for each product, and the open one shows everything about it */}
        {lots.map((item) => (
          <div className="room-lot" key={section.id + '-' + item.id}>
            <button aria-expanded={item === lot} onClick={() => setLotId(item.id)}>
              <span>
                {item.product}
                <small>{item.vessel}, {item.kg} kg</small>
              </span>
              {item.days_left < 0 && <em className="expired">Expired</em>}
              {item.days_left >= 0 && item.days_left <= 90 && <em>{item.days_left} days left</em>}
              <b>{number(item.cartons)}<small>cartons</small></b>
            </button>
            {item === lot && (
              <div className="room-lot-details">
                <dl>
                  <div><dt>Product</dt><dd>{item.product}</dd></div>
                  <div><dt>Type</dt><dd>{item.group || 'Not written'}</dd></div>
                  <div><dt>Cartons here</dt><dd>{number(item.cartons)}</dd></div>
                  <div><dt>One carton</dt><dd>{item.kg} kg</dd></div>
                  <div><dt>Weight here</dt><dd>{tons(item.cartons, item.kg)} tons</dd></div>
                  <div><dt>Vessel</dt><dd>{item.vessel}</dd></div>
                  <div><dt>Import #{item.shipment}</dt><dd>{types[item.type]} {item.reference}</dd></div>
                  <div><dt>Arrived</dt><dd>{item.arrival}</dd></div>
                  <div><dt>Produced</dt><dd>{item.production}</dd></div>
                  <div><dt>Expires</dt><dd>{item.expiry}</dd></div>
                </dl>
                <h3>The same product of this import, in all the rooms</h3>
                <dl>
                  <div><dt>In the rooms</dt><dd>{number(item.in_rooms)}</dd></div>
                  <div><dt>Reserved for customers</dt><dd>{number(item.in_rooms - item.to_sell)}</dd></div>
                  <div><dt>Free to sell</dt><dd>{number(item.to_sell)}</dd></div>
                </dl>
              </div>
            )}
          </div>
        ))}
      </div>

      <TemperatureLog room={room.id} onSaved={() => refresh('')} />
    </div>
  )
}

export default RoomCom
