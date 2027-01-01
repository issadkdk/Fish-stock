import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import ForkliftForm from '../forkliftForm/forkliftForm'
import { ForkliftPlace, OilLabel } from '../forkliftsList/forkliftsList'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import RecordForm from '../recordForm/recordForm'
import StatCard from '../statCard/statCard'
import '../dashboardCom/dashboardCom.css'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../palletsHistory/palletsHistory.css'
import '../forkliftsList/forkliftsList.css'
import './forkliftCom.css'

const number = (value) => value.toLocaleString('en')

// GHS 1,250.00 and $104.17. \u00a0 is a space that never breaks the line
const money = (value) => value.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ghs = (value) => 'GHS\u00a0' + money(value)
const usd = (value) => '$' + money(value)

// text = the button, note = the words under the numbers
const periods = [
  { id: 'month', text: 'This month', note: 'This month' },
  { id: 'year', text: 'This year', note: 'This year' },
  { id: 'all', text: 'All', note: 'All the time' },
]

// The first and the last day of a period, for PHP. Ghana time = UTC
const days = (period) => {
  const today = new Date().toISOString().slice(0, 10)
  if (period === 'all') return 'from=&to='
  return `from=${period === 'month' ? today.slice(0, 7) : today.slice(0, 4) + '-01'}-01&to=${today}`
}

const kinds = {
  fuel: { text: 'Fuel', icon: 'fuel' },
  oil: { text: 'Oil change', icon: 'oil' },
  damage: { text: 'Damage', icon: 'damage' },
}

// The button that cancels a mistake. It asks first, and the record stays in the history
// onCancelled = read the numbers again
function CancelRecord({ id, onCancelled }) {
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleCancel = async () => {
    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/update_forklift_record.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      const data = await response.json()
      if (data.ok) return onCancelled()
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  if (!asking) return <button type="button" className="button" onClick={() => setAsking(true)}>Cancel</button>

  return (
    <div className="cancel-ask">
      {error && <p className="message error" role="alert">{error}</p>}
      <b>Are you sure?</b>
      <button type="button" className="button blue" onClick={handleCancel} disabled={saving}>
        {saving ? 'Saving...' : 'Yes, cancel it'}
      </button>
      <button type="button" className="button" onClick={() => setAsking(false)} disabled={saving} autoFocus>No</button>
    </div>
  )
}

// One line of the history. Only diesel has a price, and the others don't show it
function RecordLine({ item, unit, onCancelled }) {
  const { text, icon } = kinds[item.kind]
  const what = item.kind === 'damage' ? item.part : item.amount > 0 && `${number(item.amount)} ${item.kind === 'fuel' ? unit : 'L'}`

  return (
    <li className={'record-line ' + item.kind + (item.cancelled ? ' cancelled' : '')}>
      <span className="pickup-letter"><IconCom name={icon} /></span>
      <span>
        <b>{text}{what && `, ${what}`}</b>
        <small>{item.date}{item.price > 0 && `, ${ghs(item.price)} a litre`}</small>
        {item.note && <span className="record-note">{item.note}</span>}
      </span>
      {item.price > 0 && (
        <span className="record-paid">
          <b>{ghs(item.ghs)}</b>
          <small>{usd(item.usd)}</small>
        </span>
      )}
      {item.cancelled ? <em>Cancelled</em> : <CancelRecord id={item.id} onCancelled={onCancelled} />}
    </li>
  )
}

// One forklift: what it used in a period, and everything that happened to it
function ForkliftCom() {
  const { id } = useParams()
  const [data, setData] = useState(null) // { forklift, numbers, records, period }
  const [period, setPeriod] = useState('month')
  const [form, setForm] = useState('') // the open form: edit, fuel or oil
  const [reads, setReads] = useState(0) // +1 = read everything again
  const [lifts, setLifts] = useState(0) // +1 = the forks go up and come down
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    window.scrollTo(0, 0) // on a phone we come from far down in the list
  }, [])

  useEffect(() => {
    let old = false // the period changed before the answer came
    fetch(`/api/get_forklifts.php?id=${id}&${days(period)}`)
      .then((response) => response.json())
      .then((result) => {
        if (old) return
        setError(result.ok ? '' : result.error)
        if (result.ok) setData({ ...result, period })
      })
      .catch(() => {
        if (!old) setError('No connection. Try again.')
      })
    return () => {
      old = true
    }
  }, [id, period, reads])

  const handleOpen = (kind) => {
    setForm(kind)
    setMessage('')
  }

  // Something changed: read everything again, and the menu reads its reminders again too
  const refresh = () => {
    setReads(reads + 1)
    window.dispatchEvent(new Event('forklifts'))
  }

  const handleSaved = (text) => {
    setForm('')
    setMessage(text)
    refresh()
    window.scrollTo(0, 0)
  }

  const handleRecord = (text) => {
    setLifts(lifts + 1)
    handleSaved(text)
  }

  const handleArchive = async () => {
    const { name, archived } = data.forklift
    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/update_forklift.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: archived ? 'restore' : 'archive' }),
      })
      const result = await response.json()
      if (result.ok) handleSaved(archived ? `${name} is back.` : `${name} is archived. It takes no new records until you restore it.`)
      else setError(result.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const { forklift, numbers, records } = data ?? {}
  const isGas = forklift?.fuel === 'gas'
  const note = periods.find((item) => item.id === data?.period)?.note

  return (
    <div className="forklifts">
      <ForkliftPlace fuel={forklift?.fuel} lifts={lifts} />

      <div className="page">
        <Link className="button" to={isGas ? '/forklifts/gas' : '/forklifts'}><IconCom name="arrow" /> Back to Forklifts</Link>

        {!data && (error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />)}
        {data && (
          <>
            <header>
              <div>
                <h1>{forklift.name}</h1>
                <p>{isGas ? 'Gas' : 'Diesel'}{forklift.model && `, ${forklift.model}`}</p>
                {forklift.next_oil && <p>Next oil change {forklift.next_oil} <OilLabel forklift={forklift} /></p>}
              </div>
              {!forklift.archived && <button className="button" onClick={() => handleOpen('edit')}><IconCom name="edit" /> Edit</button>}
              <button className="button" onClick={handleArchive} disabled={saving}>
                <IconCom name={forklift.archived ? 'turn' : 'archive'} /> {forklift.archived ? 'Restore' : 'Archive'}
              </button>
            </header>

            {!forklift.archived && (
              <div className="form-buttons">
                <button className="button blue" onClick={() => handleOpen('fuel')}><IconCom name="fuel" /> Add fuel</button>
                <button className="button" onClick={() => handleOpen('oil')}><IconCom name="oil" /> Add oil change</button>
              </div>
            )}

            {message && <p className="message" role="status">{message}</p>}
            {error && <p className="message error" role="alert">{error}</p>}
            {forklift.archived && !message && <p className="message warning">This forklift is archived. Restore it to add new records.</p>}

            {form && (
              <div className="box" key={form}>
                {form === 'edit'
                  ? <ForkliftForm forklift={forklift} onSaved={() => handleSaved('Saved.')} onClose={() => setForm('')} />
                  : <RecordForm kind={form} forklift={forklift} onSaved={handleRecord} onClose={() => setForm('')} />}
              </div>
            )}

            <fieldset className="choice forklift-period" aria-label="Period"
              style={{ '--count': periods.length, '--chosen': periods.findIndex((item) => item.id === period) }}>
              {periods.map((item) => (
                <label key={item.id}>
                  <input type="radio" name="period" checked={period === item.id} onChange={() => setPeriod(item.id)} />
                  {item.text}
                </label>
              ))}
            </fieldset>

            <div className="forklift-stats">
              {isGas ? <StatCard main title="Kg of gas" value={numbers.amount} icon="weight" note={note} /> : (
                <>
                  <StatCard title="Litres" value={numbers.amount} icon="fuel" note={note} />
                  <StatCard main title="Paid" value={ghs(numbers.ghs)} icon="paid" note={usd(numbers.usd)} />
                </>
              )}
              <StatCard title="Oil changes" value={numbers.oil} icon="oil" note={note} />
              <StatCard title="Damages" value={numbers.damages} icon="damage" note={note} />
            </div>

            <div className="box">
              <h2>History</h2>
              {records.length === 0 && <p className="box-empty">Nothing is written in this time.</p>}
              <ul className="box-list">
                {records.map((item) => (
                  <RecordLine key={item.id} item={item} unit={isGas ? 'kg' : 'L'} onCancelled={refresh} />
                ))}
              </ul>
              {numbers.records > records.length && (
                <p className="box-empty">These are the newest {number(records.length)} of {number(numbers.records)}.</p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default ForkliftCom
