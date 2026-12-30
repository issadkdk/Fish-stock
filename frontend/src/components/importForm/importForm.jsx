import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import IconCom from '../iconCom/iconCom'
import ImportLine from '../importLine/importLine'
import LoadingCom from '../loadingCom/loadingCom'
import StatCard from '../statCard/statCard'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import './importForm.css'

const types = [
  { value: 'vessel', text: 'Vessel' },
  { value: 'container', text: 'Container' },
  { value: 'opening', text: 'Opening stock' },
]
const today = () => new Date().toISOString().slice(0, 10) // Ghana time is UTC
const show = (element) => element?.parentElement.scrollIntoView({ block: 'nearest' }) // an error and Save are never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

const emptyLine = () => ({
  key: makeId(), product: '', group: '', kg: '20', other: false, cartons: '',
  places: [{ room: '', section: '', cartons: '' }],
})
const emptyForm = () => ({
  request_id: makeId(), type: 'vessel', vessel: '', reference: '',
  arrival: today(), production: '', expiry: '', lines: [emptyLine()],
})

// New import: one shipment, its products, and the section of each carton
function ImportForm() {
  const { key } = useLocation() // a new key each time we press "New import"
  const [form, setForm] = useState(emptyForm)
  const [lists, setLists] = useState(null) // the products and the vessels we have
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null) // { key, id: 12, cartons: 1240, tons: 24.8 }
  const [error, setError] = useState('')

  // Read the lists again after each save: it may have added a new product or vessel
  useEffect(() => {
    Promise.all(['products', 'vessels'].map((name) => fetch(`/api/get_${name}.php`).then((response) => response.json())))
      .then(([first, second]) =>
        first.ok && second.ok ? setLists({ ...first, ...second }) : setError(first.error ?? second.error))
      .catch(() => setError('No connection. Try again.'))
  }, [saved])

  if (!lists) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const { products, vessels } = lists
  const { lines } = form
  const change = (news) => {
    setForm({ ...form, ...news })
    setError('')
  }
  const changeLine = (key, news) => change({ lines: lines.map((line) => (line.key === key ? news : line)) })

  const cartons = lines.reduce((sum, line) => sum + Number(line.cartons), 0)
  const tons = Math.round(lines.reduce((sum, line) => sum + line.cartons * line.kg, 0) / 100) / 10
  // how many cartons of a line have no section yet (less than 0 = too many are placed)
  const leftOf = (line) =>
    line.places.reduce((left, place) => left - (place.section ? Number(place.cartons) : 0), Number(line.cartons))
  const left = lines.reduce((sum, line) => sum + Math.max(leftOf(line), 0), 0)
  const isNew = form.vessel.trim() !== '' &&
    !vessels.some((vessel) => vessel.name.toLowerCase() === form.vessel.trim().toLowerCase())

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    const wrong = lines.findIndex((line) => leftOf(line) !== 0)
    if (wrong !== -1) return setError(`Line ${wrong + 1}: the cartons in the sections must be ${Number(lines[wrong].cartons).toLocaleString('en')}.`)
    setSaving(true)

    try {
      const response = await fetch('/api/create_shipment.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await response.json()
      if (data.ok) {
        setSaved({ key, id: data.id, cartons, tons })
        setForm(emptyForm())
      } else setError(data.error)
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
          <h1>Import #{saved.id} is saved</h1>
          <p>{saved.cartons.toLocaleString('en')} cartons, {saved.tons.toLocaleString('en')} tons are in the rooms.</p>
          <div className="form-buttons">
            <a className="button" href={'/api/get_shipment_pdf.php?id=' + saved.id} target="_blank"><IconCom name="pdf" /> PDF</a>
            <Link className="button" to="/import"><IconCom name="plus" /> New import</Link>
            <Link className="button" to="/home"><IconCom name="dashboard" /> Dashboard</Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <form className="page with-total" onSubmit={handleSubmit}>
      <header>
        <h1>New import</h1>
      </header>

      <div className="form-parts">
        <div className="box form-grid">
          <fieldset className="choice" style={{ '--count': 3, '--chosen': types.findIndex((type) => type.value === form.type) }}>
            <legend>What came in</legend>
            {types.map((type) => (
              <label key={type.value}>
                <input type="radio" name="type" checked={form.type === type.value}
                  onChange={() => change({ type: type.value })} />
                {type.text}
              </label>
            ))}
          </fieldset>
          {form.type === 'opening' && <p className="form-note">Opening stock is what is in the store today, before the first import.</p>}

          <label className="field">
            Vessel
            <input list="vessels" value={form.vessel} onChange={(event) => change({ vessel: event.target.value })}
              placeholder="Name of the ship" maxLength="100" required />
            {isNew && <small>New vessel. It is added when you save.</small>}
          </label>
          <label className="field">
            Container or reference number
            <input value={form.reference} onChange={(event) => change({ reference: event.target.value })} maxLength="100" />
          </label>

          <div className="form-dates">
            <label className="field">
              Arrival date
              <input type="date" value={form.arrival} max={today()} min="2000-01-01"
                onChange={(event) => change({ arrival: event.target.value })} required />
            </label>
            <label className="field">
              Production date
              <input type="date" value={form.production} min="2000-01-01"
                onChange={(event) => change({ production: event.target.value })} required />
            </label>
            <label className="field">
              Expiry date
              <input type="date" value={form.expiry} min={form.production || '2000-01-01'}
                onChange={(event) => change({ expiry: event.target.value })} required />
            </label>
          </div>
          <p className="form-note">These dates are for all the products of this import. Other dates = a new import.</p>
        </div>

        {lines.map((line, index) => (
          <ImportLine key={line.key} line={line} number={index + 1} products={products}
            production={form.production} expiry={form.expiry}
            onChange={(news) => changeLine(line.key, news)}
            onRemove={lines.length > 1 && (() => change({ lines: lines.filter((item) => item.key !== line.key) }))} />
        ))}

        <button type="button" className="button" onClick={() => change({ lines: [...lines, emptyLine()] })}>
          <IconCom name="plus" /> Add a product
        </button>
      </div>

      <aside className="form-total">
        <StatCard title="Cartons in this import" value={cartons} icon="import" main
          note={`${tons.toLocaleString('en')} tons`} />
        {left > 0 && <p className="message warning">{left.toLocaleString('en')} cartons are not placed yet.</p>}
        {error && <p className="message error" role="alert" ref={show}>{error}</p>}
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save import'}</button>
      </aside>

      {/* what the browser proposes while we write */}
      <datalist id="vessels">{vessels.map((vessel) => <option key={vessel.id} value={vessel.name} />)}</datalist>
      <datalist id="products">{products.map((product) => <option key={product.id} value={product.code} />)}</datalist>
      <datalist id="groups">
        {[...new Set(products.map((product) => product.species))].filter(Boolean).map((group) => <option key={group} value={group} />)}
      </datalist>
    </form>
  )
}

export default ImportForm
