import { useState } from 'react'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../moveForm/moveForm.css'
import '../forkliftForm/forkliftForm.css'
import './recordForm.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// GHS 1,250.00 and $104.17. \u00a0 is a space that never breaks the line
const money = (value) => value.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ghs = (value) => 'GHS\u00a0' + money(value)
const usd = (value) => '$' + money(value)

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// The same total as in PHP. We multiply whole numbers (45.5 litres = 4550), so JavaScript loses nothing
const getTotal = (amount, price, rate) => {
  const total = Math.round(amount * 100) * Math.round(price * 100) // GHS 1 = 10000
  return {
    ghs: Math.round(total / 100) / 100,
    usd: rate > 0 ? Math.round((total * 100) / Math.round(rate * 10000)) / 100 : 0,
  }
}

// Fuel or an oil change. kind = fuel or oil
// forklift = from get_forklifts.php. Only the fuel of a diesel one has a price, and it starts with the last one we wrote
// onSaved = close the form, show our message and read the numbers again
function RecordForm({ kind, forklift, onSaved, onClose }) {
  const [requestId] = useState(makeId)
  const [amount, setAmount] = useState('')
  const [price, setPrice] = useState(forklift.last_price?.toFixed(2) ?? '')
  const [rate, setRate] = useState(forklift.last_rate ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isFuel = kind === 'fuel'
  const isGas = isFuel && forklift.fuel === 'gas'
  const hasPrice = isFuel && !isGas
  const total = getTotal(amount, price, rate)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    const body = new FormData(event.currentTarget) // the fields that we see
    body.append('request_id', requestId)
    body.append('forklift_id', forklift.id)
    body.append('kind', kind)

    try {
      const response = await fetch('/api/create_forklift_record.php', { method: 'POST', body })
      const data = await response.json()
      const fuel = `${Number(amount).toLocaleString('en')} ${isGas ? 'kg of gas' : `L of diesel, ${ghs(total.ghs)}`}`
      if (data.ok) return onSaved(`Saved. ${isFuel ? fuel : 'The oil change is written'}.`)
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const amountField = (
    <label className="field">
      {isGas ? 'Kg of gas' : 'Litres'}
      <input type="number" name="amount" min="0.01" max="999999.99" step="0.01" inputMode="decimal"
        placeholder={isFuel ? '' : 'If you want'} required={isFuel}
        value={amount} onChange={(event) => setAmount(event.target.value)} />
    </label>
  )

  return (
    <form className="section-form forklift-form record-form" onSubmit={handleSubmit}>
      <h2>{isFuel ? 'Add fuel' : 'Add an oil change'}</h2>

      <div className="form-grid">
        {isFuel && amountField}
        {hasPrice && (
          <>
            <label className="field">
              Price of one litre, in GHS
              <input type="number" name="litre_price" min="0.01" max="99999999.99" step="0.01" inputMode="decimal" required
                value={price} onChange={(event) => setPrice(event.target.value)} />
            </label>
            <label className="field">
              1 USD = ... GHS
              <input type="number" name="usd_rate" min="0.0001" max="999999.9999" step="0.0001" inputMode="decimal" required
                value={rate} onChange={(event) => setRate(event.target.value)} />
            </label>
            <label className="field">
              Total
              <output className="record-total"><b>{ghs(total.ghs)}</b> {usd(total.usd)}</output>
            </label>
          </>
        )}
        <label className="field">
          Date
          <input type="date" name="date" defaultValue={today()} min="2000-01-01" max={today()} required />
        </label>
        {!isFuel && amountField}
        <label className="field">
          Note
          <input name="note" maxLength="1000" placeholder="If you want" autoComplete="off" />
        </label>
      </div>

      {error && <p className="message error" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Add it'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default RecordForm
