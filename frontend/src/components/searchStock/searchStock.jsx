import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../reservedList/reservedList.css'
import './searchStock.css'

// Where is a product? One line for each lot in each section. Press a line to see it in its room
function SearchStock() {
  const [lots, setLots] = useState(null)
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_lots.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setLots(data.lots) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [])

  if (!lots) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  // All the words we write must be in the name of the product or in its group: "hm 50" finds "HM 25+ (50-60)"
  const words = text.toLowerCase().split(' ').filter(Boolean)
  const found = words.length === 0 ? [] : lots
    .filter((lot) => words.every((word) => `${lot.product} ${lot.group}`.toLowerCase().includes(word)))
    .sort((a, b) => a.product.localeCompare(b.product))
  const places = found.flatMap((lot) =>
    lot.rooms.flatMap((room) => room.sections.map((section) => ({ lot, room, section }))))
  const cartons = places.reduce((sum, place) => sum + place.section.cartons, 0)

  return (
    <div className="page">
      <header>
        <h1>Search</h1>
      </header>

      <label className="search-field">
        <IconCom name="search" />
        <input type="search" value={text} placeholder="Write a product" aria-label="Write a product" autoComplete="off" autoFocus
          onChange={(event) => setText(event.target.value)} />
      </label>

      <div className="box stock">
        {places.length > 0 && (
          <h2 role="status">
            {cartons.toLocaleString('en')} cartons in {places.length} {places.length === 1 ? 'section' : 'sections'}
          </h2>
        )}
        {places.length === 0 && (
          <p className="box-empty" role="status">
            {lots.length === 0 && 'The rooms are empty. The stock fills up after an import.'}
            {lots.length > 0 && words.length === 0 && 'Write the name of a product, or a part of it. You will see each section that has it.'}
            {lots.length > 0 && words.length > 0 && `Nothing in the rooms has "${text.trim()}" in its name. Try fewer letters.`}
          </p>
        )}

        <ul className="box-list">
          {places.map(({ lot, room, section }) => (
            <li key={`${lot.id}-${section.id}`}>
              <Link className="pickup-link search-place" to={`/rooms/${room.id}?section=${section.id}`}>
                <span className="pickup-name">
                  <b>{lot.product}</b>
                  <small>{lot.vessel}, {lot.kg} kg</small>
                  <small className="stock-dates">
                    <span>Arrived {lot.arrival}</span>
                    <span>Produced {lot.production}</span>
                    <span>Expires {lot.expiry}</span>
                  </small>
                  {lot.days_left < 0 && <span className="expired">Expired</span>}
                  {lot.days_left >= 0 && lot.days_left <= 90 && <span className="near">{lot.days_left} days left</span>}
                </span>
                <span className="reserved-left">
                  <b>{room.name}, {section.code}</b>
                  <small>{section.cartons.toLocaleString('en')} cartons</small>
                </span>
                <IconCom name="arrow" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default SearchStock
