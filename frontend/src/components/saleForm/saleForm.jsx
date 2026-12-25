import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import SaleLine from '../saleLine/saleLine'
import StatCard from '../statCard/statCard'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../importForm/importForm.css'
import './saleForm.css'

const types = [
  { value: 'direct', text: 'Direct', note: 'The cartons leave the rooms now.' },
  { value: 'reserved', text: 'Reserved', note: 'The customer collects later. Until then the cartons stay in the rooms.' },
]
const today = () => new Date().toISOString().slice(0, 10) // Ghana time is UTC
const inWords = (date) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

const emptyLine = () => ({
  key: makeId(), product: '', lot: '', cartons: '', places: [{ room: '', section: '', cartons: '' }],
})
const emptyForm = () => ({
  request_id: makeId(), customer: '', name: '', phone: '', type: 'direct', date: today(), lines: [emptyLine()],
})

// New sale: the customer, the lots, then a last look at everything before saving
function SaleForm({ tabs }) {
  const { key } = useLocation() // a new key each time we press "New sale"
  const [form, setForm] = useState(emptyForm)
  const [lists, setLists] = useState(null) // the customers and the lots we have
  const [reads, setReads] = useState(0) // +1 = read the lists again
  const [review, setReview] = useState(false) // the last look
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null) // { key, id: 34, cartons: 620, tons: 12.4, name, type }
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all(['customers', 'lots'].map((name) => fetch(`/api/get_${name}.php`).then((response) => response.json())))
      .then(([first, second]) =>
        first.ok && second.ok ? setLists({ ...first, ...second }) : setError(first.error ?? second.error))
      .catch(() => setError('No connection. Try again.'))
  }, [reads])

  const message = error && <p className="message error" role="alert" ref={show}>{error}</p>
  if (!lists) return message || <LoadingCom />

  const { customers } = lists
  const { lines } = form
  const lots = lists.lots.filter((lot) => lot.cartons > 0) // sold out but not collected yet: nothing to sell
  const direct = form.type === 'direct'
  const change = (news) => {
    setForm({ ...form, ...news })
    setError('')
  }
  const changeLine = (id, news) => change({ lines: lines.map((line) => (line.key === id ? news : line)) })

  // The customer: while we write a name, we see the saved customers who have it, the same name first
  const word = form.name.trim().toLowerCase()
  const others = form.customer || !word ? [] : customers
  const same = others.filter((item) => item.name.localeCompare(word, 'en', { sensitivity: 'base' }) === 0)
  const found = [...new Set([...same, ...others.filter((item) => item.name.toLowerCase().includes(word))])].slice(0, 6)
  const repeated = same.length > 0

  const lotOf = (line) => lots.find((lot) => lot.id === line.lot)
  const roomOf = (lot, place) => lot.rooms.find((room) => String(room.id) === place.room)
  const sectionOf = (lot, place) => roomOf(lot, place).sections.find((section) => String(section.id) === place.section)
  const cartons = lines.reduce((sum, line) => sum + Number(line.cartons), 0)
  const tons = Math.round(lines.reduce((sum, line) => sum + line.cartons * (lotOf(line)?.kg ?? 0), 0) / 100) / 10

  // What is wrong in a line. Nothing = the line is good
  const problemOf = (line, index) => {
    if (lines.findIndex((item) => item.lot === line.lot) < index) return 'this lot is there twice. Put all its cartons in one line.'
    if (!direct) return ''
    const placed = line.places.reduce((sum, place) => sum + Number(place.cartons), 0)
    if (placed !== Number(line.cartons)) return `the cartons from the sections must add up to ${line.cartons}.`
    const short = line.places.map((place) => ({ ...sectionOf(lotOf(line), place), wanted: Number(place.cartons) }))
      .find((section) => section.wanted > section.cartons)
    return short ? `section ${short.code} has only ${short.cartons.toLocaleString('en')} cartons.` : ''
  }

  const handleReview = (event) => {
    event.preventDefault()
    const problems = lines.map(problemOf)
    const wrong = problems.findIndex(Boolean)
    if (wrong !== -1) return setError(`Line ${wrong + 1}: ${problems[wrong]}`)
    setError('')
    setReview(true)
    window.scrollTo(0, 0)
  }

  const handleSave = async () => {
    setError('')
    setSaving(true)

    try {
      const response = await fetch('/api/create_sale.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, repeated }),
      })
      const data = await response.json()
      if (data.ok) {
        setSaved({ key, id: data.id, cartons, tons, name: form.name, type: form.type })
        setForm(emptyForm())
      } else setError(data.error)
      // Saved or refused, the numbers are not the same any more: back to the form with the new ones
      setReview(false)
      setReads(reads + 1)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  if (saved?.key === key) {
    return (
      <div className="page">
        <div className="box saved" role="status">
          <span className="saved-icon"><IconCom name="check" /></span>
          <h1>Sale #{saved.id} is saved</h1>
          <p>
            {saved.cartons.toLocaleString('en')} cartons, {saved.tons.toLocaleString('en')} tons for {saved.name}.
            {saved.type === 'reserved' && ' They wait in the rooms until the customer collects them.'}
          </p>
          <div className="form-buttons">
            <a className="button" href={'/api/get_sale_pdf.php?id=' + saved.id} target="_blank"><IconCom name="pdf" /> PDF</a>
            <Link className="button" to="/sale"><IconCom name="plus" /> New sale</Link>
            {saved.type === 'reserved' && <Link className="button" to="/sale/reserved"><IconCom name="bag" /> Reserved</Link>}
            <Link className="button" to="/home"><IconCom name="dashboard" /> Dashboard</Link>
          </div>
        </div>
      </div>
    )
  }

  if (lots.length === 0) {
    return (
      <div className="page">
        <header><h1>New sale</h1></header>
        <TabsCom tabs={tabs} />
        <div className="box">
          <p className="box-empty">There is nothing to sell. The stock fills up after an import.</p>
          <Link className="button blue" to="/import"><IconCom name="import" /> New import</Link>
        </div>
      </div>
    )
  }

  if (review) {
    return (
      <div className="page" key="review">
        <header>
          <div>
            <h1>Save this sale?</h1>
            <p>Nothing is saved yet.</p>
          </div>
        </header>

        <div className="box">
          <dl className="sale-facts">
            <div>
              <dt>Customer</dt>
              <dd>{form.name}<small>{form.phone}</small><small>{!form.customer && 'New customer'}</small></dd>
            </div>
            <div>
              <dt>{direct ? 'Direct sale' : 'Reserved'}</dt>
              <dd>{inWords(form.date)}<small>{types.find((type) => type.value === form.type).note}</small></dd>
            </div>
          </dl>
        </div>

        <div className="box">
          <table className="stock">
            <thead>
              <tr>
                <th>Product</th>
                <th>Cartons</th>
                <th>Tons</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const lot = lotOf(line)
                return (
                  <tr key={line.key}>
                    <td>
                      {lot.product}
                      <small>{lot.vessel}, {lot.kg} kg, expires {lot.expiry}</small>
                      {direct && line.places.map((place, index) => (
                        <small key={index}>
                          {Number(place.cartons).toLocaleString('en')} from {roomOf(lot, place).name}, section {sectionOf(lot, place).code}
                        </small>
                      ))}
                      {lot.days_left < 0 && <span className="expired">Expired</span>}
                    </td>
                    <td>{Number(line.cartons).toLocaleString('en')}</td>
                    <td>{(Math.round((line.cartons * lot.kg) / 100) / 10).toFixed(1)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{cartons.toLocaleString('en')}</td>
                <td>{tons.toFixed(1)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {repeated && <p className="message warning">There is already a customer named {form.name}. This adds another one.</p>}
        {message}
        <div className="form-buttons">
          <button className="button blue" onClick={handleSave} disabled={saving}>
            <IconCom name="check" /> {saving ? 'Saving...' : 'Yes, save the sale'}
          </button>
          <button className="button" onClick={() => setReview(false)} disabled={saving}>No, change it</button>
        </div>
      </div>
    )
  }

  return (
    <form className="page with-total" onSubmit={handleReview}>
      <header>
        <h1>New sale</h1>
      </header>
      <TabsCom tabs={tabs} />

      <div className="form-parts">
        <div className="box form-grid">
          <fieldset className="choice" style={{ '--count': 2, '--chosen': direct ? 0 : 1 }}>
            <legend>How the cartons leave</legend>
            {types.map((type) => (
              <label key={type.value}>
                <input type="radio" name="type" checked={form.type === type.value}
                  onChange={() => change({ type: type.value })} />
                {type.text}
              </label>
            ))}
          </fieldset>
          <p className="form-note">{types.find((type) => type.value === form.type).note}</p>

          <label className="field">
            Sale date
            <input type="date" value={form.date} max={today()} min="2000-01-01" required
              onChange={(event) => change({ date: event.target.value })} />
          </label>
          <label className="field">
            Customer
            <input value={form.name} placeholder="Write the name" maxLength="100" autoComplete="off" required
              onChange={(event) => change({ name: event.target.value, customer: '', phone: form.customer ? '' : form.phone })} />
            {form.customer && <small>Saved customer{form.phone && ', ' + form.phone}</small>}
            {word && !form.customer && <small>New customer. Saved together with the sale.</small>}
          </label>

          {found.length > 0 && (
            <div className="sale-found">
              {found.map((item) => (
                <button type="button" className="button" key={item.id}
                  onClick={() => change({ customer: item.id, name: item.name, phone: item.phone ?? '' })}>
                  {item.name} <small>{item.phone}</small>
                </button>
              ))}
            </div>
          )}
          {repeated && (
            <p className="message warning">
              This name is already saved. Press it to choose that customer, or go on to add another one.
            </p>
          )}
          {word && !form.customer && (
            <label className="field">
              Phone
              <input type="tel" value={form.phone} maxLength="30" autoComplete="off"
                onChange={(event) => change({ phone: event.target.value })} />
            </label>
          )}
        </div>

        {lines.map((line, index) => (
          <SaleLine key={line.key} line={line} number={index + 1} lots={lots} direct={direct}
            onChange={(news) => changeLine(line.key, news)}
            onRemove={lines.length > 1 && (() => change({ lines: lines.filter((item) => item.key !== line.key) }))} />
        ))}

        <button type="button" className="button" onClick={() => change({ lines: [...lines, emptyLine()] })}>
          <IconCom name="plus" /> Add a product
        </button>
      </div>

      <aside className="form-total">
        <StatCard title="Cartons in this sale" value={cartons} icon="sale" main note={`${tons.toLocaleString('en')} tons`} />
        {message}
        <button className="button blue">Check the sale</button>
      </aside>
    </form>
  )
}

export default SaleForm
