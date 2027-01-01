import { useEffect, useRef, useState } from 'react'
import DayReport from '../dayReport/dayReport'
import IconCom from '../iconCom/iconCom'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../stockTable/stockTable.css'
import './temperatureLog.css'

const parts = [{ value: 'morning', text: 'Morning' }, { value: 'evening', text: 'Evening' }]
const today = () => new Date().toISOString().slice(0, 10) // Ghana time is UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// The minus is already written, because the numbers on a phone keyboard don't always have it
const emptyForm = () => ({
  request_id: makeId(), id: '', date: today(), part: new Date().getUTCHours() < 12 ? 'morning' : 'evening', temp: '-', note: '',
})

// The temperature of one room: a reading each morning and each evening. Press a reading to fix it
// room = the id of the room. onSaved = the room shows its last temperature again
function TemperatureLog({ room, onSaved }) {
  const [days, setDays] = useState(null) // [{ date, day, morning: { id, temp, note }, evening: null }, ...]
  const [reads, setReads] = useState(0) // +1 = read the list again
  const [form, setForm] = useState(emptyForm) // id = the reading we fix, empty = a new one
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const field = useRef(null) // the temperature

  useEffect(() => {
    fetch('/api/get_temperatures.php?room=' + room)
      .then((response) => response.json())
      .then((data) => (data.ok ? setDays(data.days) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [room, reads])

  const change = (news) => {
    setForm({ ...form, ...news })
    setMessage('')
    setError('')
  }

  const handleFix = (day, part) => {
    const { id, temp, note } = day[part]
    change({ id, date: day.date, part, temp: String(temp), note })
    field.current.focus()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    setError('')
    setSaving(true)

    try {
      const response = await fetch(form.id ? '/api/update_temperature.php' : '/api/create_temperature.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, room, temp: form.temp.replace(',', '.') }),
      })
      const data = await response.json()
      if (data.ok) {
        setMessage(`Saved: ${form.temp.replace(',', '.')} °C, ${form.part}.`)
        setForm(emptyForm())
        setReads(reads + 1)
        onSaved()
      } else setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <>
      <div className="box">
        <h2>{form.id ? 'Fix this reading' : 'Temperature'}</h2>

        <form className="temperature-form" onSubmit={handleSubmit}>
          <label className="field">
            Day
            <input type="date" value={form.date} max={today()} min="2000-01-01" required
              onChange={(event) => change({ date: event.target.value })} />
          </label>
          <fieldset className="choice" style={{ '--count': 2, '--chosen': form.part === 'morning' ? 0 : 1 }}>
            <legend>When</legend>
            {parts.map((part) => (
              <label key={part.value}>
                <input type="radio" name="part" checked={form.part === part.value} onChange={() => change({ part: part.value })} />
                {part.text}
              </label>
            ))}
          </fieldset>
          <label className="field">
            Temperature, °C
            <input inputMode="decimal" pattern="-?[0-9]{1,2}([.,][0-9])?" title="From -60 to 30, like -19.5" autoComplete="off" required
              ref={field} value={form.temp} onChange={(event) => change({ temp: event.target.value })} />
          </label>
          <label className="field">
            Note
            <input value={form.note} maxLength="255" placeholder="If you want" autoComplete="off"
              onChange={(event) => change({ note: event.target.value })} />
          </label>

          {message && <p className="message" role="status">{message}</p>}
          {error && <p className="message error" role="alert" ref={show}>{error}</p>}
          <div className="form-buttons">
            <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Save reading'}</button>
            {form.id && <button type="button" className="button" onClick={() => change(emptyForm())} disabled={saving}>Cancel</button>}
          </div>
        </form>

        {!days && !error && <p className="box-empty">Reading the last days...</p>}
        {days?.length === 0 && <p className="box-empty">No reading yet. Write the first one above.</p>}
        {days?.length > 0 && (
          <table className="stock">
            <thead>
              <tr>
                <th>Last days</th>
                <th>Morning</th>
                <th>Evening</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date}>
                  <td>{day.day}</td>
                  {parts.map(({ value }) => (
                    <td key={value}>
                      {day[value] ? (
                        <button type="button" className="temperature" onClick={() => handleFix(day, value)}
                          aria-label={`Fix ${day[value].temp.toFixed(1)} °C, ${value} of ${day.day}`}>
                          {day[value].temp.toFixed(1)} °C <IconCom name="edit" />
                        </button>
                      ) : <span className="temperature">No reading</span>}
                      {day[value]?.note && <small>{day[value].note}</small>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <DayReport title="Temperature, daily report" path="/api/get_temperatures_day_pdf.php" values={{ room }} />
    </>
  )
}

export default TemperatureLog
