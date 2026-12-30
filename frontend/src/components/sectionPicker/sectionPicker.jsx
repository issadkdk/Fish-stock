import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import IconCom from '../iconCom/iconCom'
import RoomPlan from '../roomPlan/roomPlan'
import './sectionPicker.css'

// Where the cartons go, or where they leave from: first the room, then the section.
// places = [{ room: '1', section: '4', cartons: '600' }, ...]
// total = the cartons that must be placed. Without it we choose one section only
// from = the only rooms we can choose: [{ id: 1, name: 'Room 1', sections: [{ id: 4, code: 'A', cartons: 620 }] }]
//        Without it we can choose any room, and we read them from the database.
//        Then we can also open the plan of the room, press a section, or add a new one where we want
// leaving = the id of the section that the cartons leave, in a move. They can't go there
// goods = what we put there: { product: 'HM 25+ (50-60)', production: '2026-01-01', expiry: '2028-01-01' }
//         A section can't have the same product with other dates
function SectionPicker({ places, onChange, total, from, leaving, goods }) {
  const [names, setNames] = useState(null) // all the rooms: [{ id: 1, name: 'Room 1' }, ...]
  const [read, setRead] = useState({}) // the rooms we chose, with their size and sections: { 1: {...}, 2: {...} }
  const [shown, setShown] = useState(null) // the place that has its plan open
  const [added, setAdded] = useState(null) // the new section on the plan, before we save it
  const [refused, setRefused] = useState(null) // we pressed a section that can't be chosen: { index, section: '4' }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const rooms = from ?? names

  useEffect(() => {
    if (from) return
    fetch('/api/get_rooms.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setNames(data.rooms) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [from])

  // On a phone the message of the pressed section can be under the screen
  const note = useRef(null)
  useEffect(() => {
    note.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [refused])

  const change = (index, news) => {
    setRefused(null)
    onChange(places.map((place, item) => (item === index ? { ...place, ...news } : place)))
  }

  // The last place gets the rest by itself: 1000 in all, 600 in the first place = 400 in the second
  const handleCartons = (index, cartons) => {
    const last = places.length - 1
    const news = places.map((place, item) => (item === index ? { ...place, cartons } : place))
    if (index !== last) {
      const rest = news.slice(0, last).reduce((sum, place) => sum - Number(place.cartons), Number(total))
      news[last] = { ...news[last], cartons: rest > 0 ? String(rest) : '' }
    }
    onChange(news)
  }

  // The section has this product with other dates. Without the product and its 2 dates, we can't know yet.
  // While we write the year, the date is like 0202-01-01: it is not a date yet
  const product = goods?.product.trim().toLowerCase()
  const hasOtherDates = (section) => product && goods.production >= '2000' && goods.expiry >= '2000'
    && section.lots.some((lot) => lot.product.trim().toLowerCase() === product
      && (lot.production_date !== goods.production || lot.expiry_date !== goods.expiry))

  // Why this place can't take this section. Nothing = it can
  const whyNot = (section, index) => {
    if (section.id === leaving) return 'they are here now'
    if (hasOtherDates(section)) return 'other dates'
    if (places.some((place, item) => item !== index && place.section === String(section.id))) return 'already chosen'
    return ''
  }

  const handleSection = (index, section) => {
    if (section?.id && whyNot(section, index)) return setRefused({ index, section: String(section.id) })
    change(index, { section: String(section?.id ?? '') })
  }

  // A new section takes a moment to save, and we can write in the form in that time.
  // So after it we change the places of now, not the ones of before. null = the line is gone
  const now = useRef(null)
  useEffect(() => {
    now.current = { places, change }
    return () => { now.current = null }
  })

  // It gives back the sections of the room, or nothing
  const readRoom = (room) => {
    setError('')
    return fetch('/api/get_rooms.php?id=' + room)
      .then((response) => response.json())
      .then((data) => {
        if (!data.ok) return setError(data.error)
        setRead((old) => ({ ...old, [room]: data.room }))
        return data.room.sections
      })
      .catch(() => setError('No connection. Choose the room again.'))
  }

  const handleRoom = (index, room) => {
    change(index, { room, section: '' })
    if (shown === index) setAdded(null)
    if (!from && room) readRoom(room)
  }

  const handleShow = (index) => {
    setAdded(null)
    setShown(shown === index ? null : index)
    if (shown !== index) readRoom(places[index].room) // maybe another line added a section
  }

  // The new section goes to the database now, so the cartons have a real place
  const handleSave = async (index) => {
    const { room } = places[index]
    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/create_section.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: Number(room), ...added }),
      })
      const data = await response.json()
      const sections = await readRoom(room)
      // Refused, but the same section is there: we saved it before, and only the answer was lost on the way
      const saved = data.ok ? data : sections?.find((item) => item.code === added.code.trim()
        && ['x', 'y', 'width', 'length'].every((key) => item[key] === added[key]))
      if (saved) {
        if (now.current?.places[index]?.room === room) now.current.change(index, { section: String(saved.id) })
        setAdded(null)
      } else setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const handleRemove = (index) => {
    setRefused(null)
    setShown(null) // the open plan and its new section belong to a place, and the places move up now
    setAdded(null)
    onChange(places.filter((_, item) => item !== index))
  }

  const sectionsOf = (room) =>
    (from ? from.find((item) => String(item.id) === room)?.sections : read[room]?.sections) ?? []
  const sectionOf = (place, id) => sectionsOf(place.room).find((section) => String(section.id) === id)

  // The message about one section of this place. Nothing = it is good
  const problemOf = (place, index, id) => {
    const section = sectionOf(place, id)
    const why = section ? whyNot(section, index) : ''
    if (why === 'other dates') return `Section ${section.code} already has this product with other dates. Choose another one.`
    return why && `Section ${section.code}: ${why}. Choose another one.`
  }
  // Under a place: the section we pressed now, or the chosen one. The product or the dates can change after we chose it
  const placeMessage = (place, index) =>
    (refused?.index === index && problemOf(place, index, refused.section)) || problemOf(place, index, place.section)

  // only the cartons that have a section are placed
  const placed = places.reduce((sum, place) => sum + (place.section ? Number(place.cartons) : 0), 0)
  const left = Number(total) - placed

  // The room from above: we press the section of the cartons, or we add a new one and move it to its place
  const drawPlan = (place, index) => {
    const room = read[place.room]
    const all = added ? [...room.sections, added] : room.sections
    return (
      <>
        <RoomPlan room={room} sections={all} onlyNew
          chosen={added && !place.section ? all.length - 1 : all.findIndex((item) => String(item.id) === place.section)}
          onChoose={(item) => handleSection(index, all[item])}
          onChange={(news) => {
            setAdded(news.find((item) => !item.id) ?? null)
            if (place.section) change(index, { section: '' }) // nothing is chosen until we save the new one
          }} />
        {added && (
          <div className="picker-new">
            <label className="field">
              Name of the new section
              <input value={added.code} maxLength="30" onChange={(event) => setAdded({ ...added, code: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault() // Enter saves the section, not the import around it
                  if (!saving) handleSave(index)
                }} />
            </label>
            <button type="button" className="button blue" disabled={saving} onClick={() => handleSave(index)}>
              {saving ? 'Saving...' : 'Save section'}
            </button>
          </div>
        )}
      </>
    )
  }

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
              ref={(select) => { select?.setCustomValidity(problemOf(place, index, place.section)) }}
              onFocus={() => !from && readRoom(place.room)} // another phone may have moved the goods
              onChange={(event) => handleSection(index, sectionOf(place, event.target.value))}>
              <option value="">Choose</option>
              {sectionsOf(place.room).map((section) => {
                const why = whyNot(section, index)
                return (
                  <option key={section.id} value={section.id} disabled={why !== ''}>
                    {section.code}, {why || (section.cartons === 0 ? 'empty' : section.cartons.toLocaleString('en') + ' cartons')}
                  </option>
                )
              })}
            </select>
          </label>

          {total !== undefined && (
            <label className="field">
              Cartons
              <input type="number" min="1" step="1" inputMode="numeric" value={place.cartons} required
                onChange={(event) => handleCartons(index, event.target.value)} />
            </label>
          )}

          {places.length > 1 && (
            <button type="button" className="round-button" aria-label="Remove this section" onClick={() => handleRemove(index)}>
              <IconCom name="close" />
            </button>
          )}

          {!from && read[place.room] && (
            <div className="picker-plan">
              <button type="button" className="button" aria-expanded={shown === index} onClick={() => handleShow(index)}>
                <IconCom name="rooms" /> {shown === index ? 'Hide the room' : 'Show the room'}
              </button>
              {shown === index && drawPlan(place, index)}
            </div>
          )}
          {placeMessage(place, index) && (
            <p className="message error picker-refused" role="alert" ref={refused?.index === index ? note : null}>
              {placeMessage(place, index)}
            </p>
          )}
        </div>
      ))}
      {message}

      {total !== undefined && (
        <div className="picker-end">
          <button type="button" className="button"
            onClick={() => onChange([...places, { room: '', section: '', cartons: left > 0 ? String(left) : '' }])}>
            <IconCom name="plus" /> {places.length === 1 ? 'Split into another section' : 'Another section'}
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
