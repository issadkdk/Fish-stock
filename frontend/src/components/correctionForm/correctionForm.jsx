import { useEffect, useState } from 'react'
import IconCom from '../iconCom/iconCom'
import SectionPicker from '../sectionPicker/sectionPicker'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../editShipment/editShipment.css'
import '../shipmentsHistory/shipmentsHistory.css'
import './correctionForm.css'

const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// All the numbers that we can fix in an import, and in a sale:
// { id, text, old: the number now, file: the file that fixes it, ids: what this file needs,
//   follow: the numbers that change with it. side -1 = the opposite way }

// An import: each product in each section where it is now. "Another section" = cartons that we forgot to write
const importNumbers = (shipment, lots) => shipment.lots.flatMap((lot) => {
  const rooms = lots.find((item) => item.id === lot.id)?.rooms ?? [] // no room when all its cartons left
  const number = (section, place, old) => ({
    id: `lot-${lot.id}-${section}`,
    text: `${lot.product.code}, ${lot.kg} kg, in ${place}`,
    old,
    file: 'create_stock_correction',
    ids: { lot: lot.id, section },
    follow: [{ name: 'Received', now: lot.received }, { name: 'To sell', now: lot.left }],
  })
  return [
    ...rooms.flatMap((room) => room.sections.map((section) =>
      number(section.id, `${room.name}, ${section.code}`, section.cartons))),
    number('', 'another section', 0),
  ]
})

// A sale: the cartons of each line, and of each pickup
const saleNumbers = (sale) => sale.items.flatMap((item) => {
  const product = `${item.product}, ${item.kg} kg`
  const direct = sale.type === 'direct'
  const pickups = item.pickups.map((pickup) => ({
    id: `pickup-${pickup.id}`,
    text: `${product}, ${direct ? 'sold' : `collected on ${pickup.collected_on}`} from ${pickup.room}, ${pickup.section}`,
    old: pickup.cartons,
    file: direct ? 'create_sale_correction' : 'create_pickup_correction',
    ids: { item: item.id, pickup: pickup.id },
    follow: direct ? [] : [{ name: 'Still to collect', now: item.waiting, side: -1 }],
  }))
  if (direct) return pickups // the cartons left at once: the line is the sum of these, and it follows them

  const line = {
    id: `item-${item.id}`,
    text: `${product}, sold`,
    old: item.cartons,
    file: 'create_sale_correction',
    ids: { item: item.id },
    follow: [{ name: 'Still to collect', now: item.waiting }],
  }
  return [line, ...pickups]
})

// Fix a wrong carton number: we see the old one, and we write the right one and why. The changes keep both
// We give it an import (shipment, from get_shipments.php) or a sale (from get_sales.php)
// onSaved = close the form and show our message. onRefused = the numbers changed, read them again
function CorrectionForm({ shipment, sale, onSaved, onRefused, onClose }) {
  const [requestId] = useState(makeId)
  const [lots, setLots] = useState(sale ? [] : null) // where the cartons of the import are now
  const [chosen, setChosen] = useState('')
  const [places, setPlaces] = useState([{ room: '', section: '', cartons: '' }]) // for another section
  const [cartons, setCartons] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!shipment) return
    fetch('/api/get_lots.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setLots(data.lots) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [shipment])

  const numbers = sale ? saleNumbers(sale) : importNumbers(shipment, lots ?? [])
  const number = numbers.length === 1 ? numbers[0] : numbers.find((item) => item.id === chosen)
  const change = number && cartons !== '' ? Number(cartons) - number.old : 0

  const handleChoose = (event) => {
    setChosen(event.target.value)
    setCartons('')
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)

    try {
      const response = await fetch(`/api/${number.file}.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: requestId,
          ...number.ids,
          section: number.ids.section || places[0].section,
          old: number.old,
          cartons,
          reason,
        }),
      })
      const data = await response.json()
      if (data.ok) {
        return onSaved(`Fixed. It was ${number.old.toLocaleString('en')} cartons, it is ${Number(cartons).toLocaleString('en')} now.`)
      }
      setError(data.error)
      onRefused()
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="form-grid edit-form" onSubmit={handleSubmit}>
      <h3>Fix a number of {sale ? `sale #${sale.id}` : `import #${shipment.id}`}</h3>
      {!lots && !error && <p className="picker-note edit-wide" role="status">Reading the numbers...</p>}
      {lots && (
        <label className="field edit-wide">
          Which number is wrong?
          <select value={number?.id ?? ''} onChange={handleChoose} required>
            <option value="">Choose</option>
            {numbers.map((item) => (
              <option key={item.id} value={item.id}>{item.old.toLocaleString('en')} {item.text}</option>
            ))}
          </select>
        </label>
      )}

      {number?.ids.section === '' && (
        <div className="edit-wide"><SectionPicker places={places} onChange={setPlaces} /></div>
      )}

      {number && (
        <>
          <div className={change ? 'fix-numbers edit-wide changed' : 'fix-numbers edit-wide'}>
            <p>Now<b>{number.old.toLocaleString('en')}</b></p>
            <IconCom name="move" />
            <label className="field">
              The right number
              <input type="number" min="0" step="1" inputMode="numeric" value={cartons} required
                onChange={(event) => setCartons(event.target.value)} />
            </label>
            <small>{number.text}</small>
          </div>

          {number.follow.length > 0 && (
            <dl className="history-facts fix-follow edit-wide">
              {number.follow.map(({ name, now, side = 1 }) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{now.toLocaleString('en')}{change !== 0 && ` → ${(now + side * change).toLocaleString('en')}`}</dd>
                </div>
              ))}
            </dl>
          )}

          <label className="field edit-wide">
            Reason
            <input value={reason} maxLength="255" placeholder="Why the number was wrong" required
              onChange={(event) => setReason(event.target.value)} />
          </label>
        </>
      )}

      {error && <p className="message error edit-wide" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons edit-wide">
        <button className="button blue" disabled={saving || !number}>{saving ? 'Saving...' : 'Save the right number'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default CorrectionForm
