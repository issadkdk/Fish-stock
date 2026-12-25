import { useEffect, useState } from 'react'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../editShipment/editShipment.css'
import './editSale.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time is UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// Change a sale: we choose what to change, and we see only its fields.
// No carton numbers here: a wrong number needs a reason, so it has its own form
// sale = one sale from get_sales.php. onSaved = close the form and show our message
function EditSale({ sale, onSaved, onClose }) {
  const direct = sale.type === 'direct'

  // What we can change. file = the file that saves it, form = what is written now
  const here = [
    {
      file: 'update_sale',
      text: 'Customer and sale date',
      form: { id: sale.id, date: sale.date, customer: sale.customer.id, name: '', phone: '' },
    },
    // the cartons of a direct sale leave on the day of the sale, so they have no date alone
    ...(direct ? [] : sale.items).flatMap((item) => item.pickups.map((pickup) => ({
      file: 'update_pickup',
      text: `Pickup of ${pickup.collected_on}: ${pickup.cartons.toLocaleString('en')} ${item.product}, ${pickup.room}, ${pickup.section}`,
      form: { id: pickup.id, date: pickup.date },
    }))),
  ]
  const everywhere = {
    file: 'update_customer',
    text: `Name and phone of ${sale.customer.name}`,
    form: { id: sale.customer.id, name: sale.customer.name, phone: sale.customer.phone ?? '' },
  }
  const parts = [...here, everywhere]

  const [chosen, setChosen] = useState(0) // the place of the chosen part in the list
  const [form, setForm] = useState(here[0].form)
  const [customers, setCustomers] = useState([sale.customer])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { file } = parts[chosen]

  useEffect(() => {
    fetch('/api/get_customers.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setCustomers(data.customers) : setError(data.error)))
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

  // Another customer with the name we write. It is allowed, but we say it
  const word = form.name?.trim()
  const repeated = Boolean(word) && customers.some((customer) =>
    (file !== 'update_customer' || customer.id !== form.id) &&
    customer.name.localeCompare(word, 'en', { sensitivity: 'base' }) === 0)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)

    try {
      const response = await fetch(`/api/${file}.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, repeated }),
      })
      const data = await response.json()
      if (data.ok) {
        return onSaved(file === 'update_customer' ? `Saved. The name is ${form.name} everywhere.` : `Sale #${sale.id} is saved.`)
      }
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="form-grid edit-form" onSubmit={handleSubmit}>
      <h3>Edit sale #{sale.id}</h3>
      <label className="field edit-wide">
        What do you want to change?
        <select value={chosen} onChange={handleChoose}>
          <optgroup label="Only in this sale">
            {here.map((part, index) => <option key={index} value={index}>{part.text}</option>)}
          </optgroup>
          <optgroup label="Everywhere">
            <option value={here.length}>{everywhere.text}</option>
          </optgroup>
        </select>
      </label>

      {file === 'update_sale' && (
        <label className="field">
          Customer
          <select value={form.customer} onChange={(event) => change({ customer: event.target.value, name: '', phone: '' })}>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}{customer.phone && ', ' + customer.phone}
              </option>
            ))}
            <option value="">New customer</option>
          </select>
        </label>
      )}

      {file !== 'update_customer' && (
        <label className="field edit-date">
          {file === 'update_sale' ? 'Sale date' : 'Pickup date'}
          <input type="date" value={form.date} max={today()} min="2000-01-01" required
            onChange={(event) => change({ date: event.target.value })} />
          {file === 'update_sale' && direct && <small>The cartons left on the same day, so the date of their pickup changes too.</small>}
        </label>
      )}

      {(file === 'update_customer' || (file === 'update_sale' && !form.customer)) && (
        <>
          <label className="field">
            Name
            <input value={form.name} maxLength="100" autoComplete="off" required
              onChange={(event) => change({ name: event.target.value })} />
          </label>
          <label className="field">
            Phone
            <input type="tel" value={form.phone} maxLength="30" autoComplete="off"
              onChange={(event) => change({ phone: event.target.value })} />
          </label>
        </>
      )}

      {repeated && <p className="message warning edit-wide">Another customer has the name {word}. Save only if they are 2 different customers.</p>}
      {file === 'update_customer' && (
        <p className="message warning edit-wide">This changes everywhere: in all the sales of this customer, old and new.</p>
      )}
      {error && <p className="message error edit-wide" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons edit-wide">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default EditSale
