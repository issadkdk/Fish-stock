import { useEffect, useState } from 'react'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import './editShipment.css'

const types = [
  { value: 'vessel', text: 'Vessel' },
  { value: 'container', text: 'Container' },
  { value: 'opening', text: 'Opening stock' },
]
const today = () => new Date().toISOString().slice(0, 10) // Ghana time is UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen
const isIn = (names, name) => names.some((item) => item.toLowerCase() === name.trim().toLowerCase())

// Change an import: we choose what to change, and we see only its fields.
// No carton numbers here: a wrong number needs a reason, so it has its own form
// shipment = one import from get_shipments.php. onSaved = close the form and show our message
function EditShipment({ shipment, onSaved, onClose }) {
  const { vessel, lots } = shipment
  const products = lots.map((lot) => lot.product)
    .filter((product, index, all) => all.findIndex((item) => item.id === product.id) === index) // each one once

  // What we can change. file = the file that saves it, form = what is written now
  const here = [
    {
      file: 'update_shipment',
      text: 'Vessel, reference and dates',
      form: {
        id: shipment.id, type: shipment.type, vessel: vessel.name, reference: shipment.reference ?? '',
        arrival: shipment.arrival, production: shipment.production, expiry: shipment.expiry,
      },
    },
    ...lots.map((lot) => ({
      file: 'update_lot',
      text: `Product and weight: ${lot.product.code}, ${lot.kg} kg`,
      form: { id: lot.id, product: lot.product.code, group: '', kg: String(lot.kg) },
    })),
  ]
  const everywhere = [
    { file: 'update_vessel', text: `Name of the vessel: ${vessel.name}`, form: { id: vessel.id, name: vessel.name } },
    ...products.map(({ id, code, group }) => ({
      file: 'update_product', text: `Name of the product: ${code}`, form: { id, code, group },
    })),
  ]
  const parts = [...here, ...everywhere]

  const [chosen, setChosen] = useState(0) // the place of the chosen part in the list
  const [form, setForm] = useState(here[0].form)
  const [lists, setLists] = useState(null) // the products and the vessels we have
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { file } = parts[chosen]

  useEffect(() => {
    Promise.all(['products', 'vessels'].map((name) => fetch(`/api/get_${name}.php`).then((response) => response.json())))
      .then(([first, second]) =>
        first.ok && second.ok ? setLists({ ...first, ...second }) : setError(first.error ?? second.error))
      .catch(() => setError('No connection. Try again.'))
  }, [])

  const change = (news) => {
    setForm({ ...form, ...news })
    setError('')
  }

  const handleChoose = (event) => {
    setChosen(Number(event.target.value))
    setForm(parts[event.target.value].form)
    setError('')
  }

  const newVessel = lists && form.vessel?.trim() && !isIn(lists.vessels.map((item) => item.name), form.vessel)
  const newProduct = lists && form.product?.trim() && !isIn(lists.products.map((item) => item.code), form.product)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)

    try {
      const response = await fetch(`/api/${file}.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await response.json()
      if (data.ok) {
        return onSaved(chosen < here.length ? `Import #${shipment.id} is saved.` : `Saved. The name is ${form.name ?? form.code} everywhere.`)
      }
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="form-grid edit-form" onSubmit={handleSubmit}>
      <h3>Edit import #{shipment.id}</h3>
      <label className="field edit-wide">
        What do you want to change?
        <select value={chosen} onChange={handleChoose}>
          <optgroup label="Only in this import">
            {here.map((part, index) => <option key={index} value={index}>{part.text}</option>)}
          </optgroup>
          <optgroup label="Everywhere">
            {everywhere.map((part, index) => <option key={index} value={here.length + index}>{part.text}</option>)}
          </optgroup>
        </select>
      </label>

      {file === 'update_shipment' && (
        <>
          <fieldset className="choice" style={{ '--count': 3, '--chosen': types.findIndex((type) => type.value === form.type) }}>
            <legend>What came in</legend>
            {types.map((type) => (
              <label key={type.value}>
                <input type="radio" name="type" checked={form.type === type.value} onChange={() => change({ type: type.value })} />
                {type.text}
              </label>
            ))}
          </fieldset>
          <label className="field">
            Vessel
            <input list="edit-vessels" value={form.vessel} maxLength="100" autoComplete="off" required
              onChange={(event) => change({ vessel: event.target.value })} />
            {newVessel && <small>New vessel, for this import only. For a spelling mistake, choose the name of the vessel above.</small>}
          </label>
          <label className="field">
            Container or reference number
            <input value={form.reference} maxLength="100" autoComplete="off"
              onChange={(event) => change({ reference: event.target.value })} />
          </label>
          <div className="form-dates">
            <label className="field">
              Arrival date
              <input type="date" value={form.arrival} max={today()} min="2000-01-01" required
                onChange={(event) => change({ arrival: event.target.value })} />
            </label>
            <label className="field">
              Production date
              <input type="date" value={form.production} min="2000-01-01" required
                onChange={(event) => change({ production: event.target.value })} />
            </label>
            <label className="field">
              Expiry date
              <input type="date" value={form.expiry} min={form.production || '2000-01-01'} required
                onChange={(event) => change({ expiry: event.target.value })} />
            </label>
          </div>
        </>
      )}

      {file === 'update_lot' && (
        <>
          <label className="field">
            Product
            <input list="edit-products" value={form.product} maxLength="50" autoComplete="off" required
              onChange={(event) => change({ product: event.target.value })} />
            {newProduct && <small>New product, for this line only. For a spelling mistake, choose the name of the product above.</small>}
          </label>
          <label className="field">
            Weight of one carton, kg
            <input type="number" min="0.01" max="9999.99" step="0.01" inputMode="decimal" value={form.kg} required
              onChange={(event) => change({ kg: event.target.value })} />
          </label>
          {newProduct && (
            <label className="field">
              Group
              <input list="edit-groups" value={form.group} maxLength="100" autoComplete="off"
                onChange={(event) => change({ group: event.target.value })} />
              <small>The dashboard adds up all the products of one group.</small>
            </label>
          )}
        </>
      )}

      {file === 'update_vessel' && (
        <label className="field edit-wide">
          Name of the vessel
          <input value={form.name} maxLength="100" autoComplete="off" required
            onChange={(event) => change({ name: event.target.value })} />
        </label>
      )}

      {file === 'update_product' && (
        <>
          <label className="field">
            Name of the product
            <input value={form.code} maxLength="50" autoComplete="off" required
              onChange={(event) => change({ code: event.target.value })} />
          </label>
          <label className="field">
            Group
            <input list="edit-groups" value={form.group} maxLength="100" autoComplete="off"
              onChange={(event) => change({ group: event.target.value })} />
            <small>The dashboard adds up all the products of one group.</small>
          </label>
        </>
      )}

      {chosen >= here.length && (
        <p className="message warning edit-wide">This changes everywhere: in all the imports, the sales and the rooms, old and new.</p>
      )}
      {error && <p className="message error edit-wide" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons edit-wide">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>

      {/* what the browser proposes while we write */}
      <datalist id="edit-vessels">{lists?.vessels.map((item) => <option key={item.id} value={item.name} />)}</datalist>
      <datalist id="edit-products">{lists?.products.map((item) => <option key={item.id} value={item.code} />)}</datalist>
      <datalist id="edit-groups">
        {[...new Set(lists?.products.map((item) => item.species))].filter(Boolean).map((group) => <option key={group} value={group} />)}
      </datalist>
    </form>
  )
}

export default EditShipment
