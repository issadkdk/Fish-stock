import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import DayReport from '../dayReport/dayReport'
import ForkliftForm from '../forkliftForm/forkliftForm'
import { ForkliftPlace, OilLabel } from '../forkliftsList/forkliftsList'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import RecordForm from '../recordForm/recordForm'
import RepairForm from '../repairForm/repairForm'
import RepairsList, { CancelRecord } from '../repairsList/repairsList'
import StatCard from '../statCard/statCard'
import '../dashboardCom/dashboardCom.css'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../palletsHistory/palletsHistory.css'
import '../forkliftsList/forkliftsList.css'
import './forkliftCom.css'

const number = (value) => value.toLocaleString('en')
const show = (element) => element?.scrollIntoView({ block: 'nearest' }) // on a small phone the message is under the 3D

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

// A damage has its own PDF, with its photo
const pdfOf = (item) => (item.kind === 'damage' ? '/api/get_damage_pdf.php?id=' : '/api/get_forklift_record_pdf.php?id=') + item.id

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
      <a className="round-button line-pdf" href={pdfOf(item)} target="_blank" aria-label={`PDF of ${text}, ${item.date}`}>
        <IconCom name="pdf" />
      </a>
    </li>
  )
}

// One forklift: what it used in a period, and everything that happened to it
function ForkliftCom() {
  const { id } = useParams()
  const [data, setData] = useState(null) // { forklift, numbers, records, damages, period }
  const [period, setPeriod] = useState('month')
  const [form, setForm] = useState('') // the open form: edit, fuel, oil or damage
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
  const pdf = `/api/get_forklift_pdf.php?id=${id}&${days(period)}`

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

            {message && <p className="message" role="status" ref={show}>{message}</p>}
            {error && <p className="message error" role="alert">{error}</p>}
            {forklift.archived && !message && <p className="message warning">This forklift is archived. Restore it to add new records.</p>}

            {!forklift.archived && (
              <div className="form-buttons">
                <button className="button blue" onClick={() => handleOpen('fuel')}><IconCom name="fuel" /> Add fuel</button>
                <button className="button" onClick={() => handleOpen('oil')}><IconCom name="oil" /> Add oil change</button>
                <button className="button" onClick={() => handleOpen('damage')}><IconCom name="damage" /> Report damage</button>
              </div>
            )}

            {form && (
              <div className="box" key={form}>
                {form === 'edit' && <ForkliftForm forklift={forklift} onSaved={() => handleSaved('Saved.')} onClose={() => setForm('')} />}
                {form === 'damage' && <RepairForm forklift={forklift} onSaved={handleRecord} onClose={() => setForm('')} />}
                {(form === 'fuel' || form === 'oil') && (
                  <RecordForm kind={form} forklift={forklift} onSaved={handleRecord} onClose={() => setForm('')} />
                )}
              </div>
            )}

            <DayReport title="This forklift, daily report" path="/api/get_forklifts_day_pdf.php" values={{ id }} />

            <div className="forklift-period">
              <fieldset className="choice" aria-label="Period"
                style={{ '--count': periods.length, '--chosen': periods.findIndex((item) => item.id === period) }}>
                {periods.map((item) => (
                  <label key={item.id}>
                    <input type="radio" name="period" checked={period === item.id} onChange={() => setPeriod(item.id)} />
                    {item.text}
                  </label>
                ))}
              </fieldset>
              <div className="form-buttons">
                <a className="button" href={pdf} target="_blank"><IconCom name="pdf" /> PDF report</a>
                <a className="button" href={pdf + '&only=fuel'} target="_blank"><IconCom name="pdf" /> Fuel PDF</a>
              </div>
            </div>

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

            <RepairsList damages={data.damages} onFixed={() => handleSaved('Saved. The damage is fixed.')} onCancelled={refresh} />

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
