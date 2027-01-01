import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import BrokenForm from '../brokenForm/brokenForm'
import BrokenList from '../brokenList/brokenList'
import DayReport from '../dayReport/dayReport'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import PalletForm from '../palletForm/palletForm'
import PalletsHistory from '../palletsHistory/palletsHistory'
import StatCard from '../statCard/statCard'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../dashboardCom/dashboardCom.css'
import '../monthsChart/monthsChart.css'
import './palletsCom.css'

// The 3D is a big file, so it comes after the page. If it does not come, the 3 cards stay in its place
const NoView = ({ cards }) => cards
const PalletView = lazy(() => import('../palletView/palletView').catch(() => ({ default: NoView })))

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

// The pallets we put the fish on: how many we have of each type, and what happened to them
function PalletsCom() {
  const [data, setData] = useState(null) // { types, months, broken, movements, period, cracked }
  const [period, setPeriod] = useState('month')
  const [type, setType] = useState('') // the chosen type. '' = all
  const [form, setForm] = useState('') // the open form: broken, in, out or count
  const [reads, setReads] = useState(0) // +1 = read the numbers again
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const cracked = useRef('') // the type that lost a pallet just now. Its stack shows it one time, with the new numbers

  useEffect(() => {
    let old = false // the period changed before the answer came
    fetch('/api/get_pallets.php?' + days(period))
      .then((response) => response.json())
      .then((result) => {
        if (old) return
        setError(result.ok ? '' : result.error)
        if (!result.ok) return
        setData({ ...result, period, cracked: cracked.current })
        cracked.current = ''
      })
      .catch(() => {
        if (!old) setError('No connection. Try again.')
      })
    return () => {
      old = true
    }
  }, [period, reads])

  if (!data) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  // Everything on the page is for the chosen type, or for the 3 types together
  const { types, months } = data
  const shown = types.filter((item) => !type || item.id === type)
  const ofType = (list) => list.filter((item) => !type || item.type === type)
  const sum = (key) => shown.reduce((total, item) => total + item[key], 0)
  const { note } = periods.find((item) => item.id === data.period)
  const name = type ? shown[0].name : 'All the pallets'
  const broken = months.map((month) => ({ name: month.name, pallets: shown.reduce((total, item) => total + month[item.id], 0) }))
  const biggest = Math.max(...broken.map((month) => month.pallets))

  const handleOpen = (kind) => {
    setForm(kind)
    setMessage('')
  }

  const handleSaved = (text, broken = '') => {
    cracked.current = broken
    setForm('')
    setMessage(text)
    setReads(reads + 1)
    window.scrollTo(0, 0)
  }

  // press a type to see only its numbers, and press it again to see all
  const handleChoose = (id) => setType(id === type ? '' : id)

  // for a browser with no 3D
  const cards = (
    <div className="pallet-cards">
      {types.map((item) => (
        <button key={item.id} className={'box ' + item.id} aria-pressed={item.id === type} onClick={() => handleChoose(item.id)}>
          <span className="stat-icon"><IconCom name="pallets" /></span>
          {item.name}
          <b>{item.have.toLocaleString('en')}</b>
        </button>
      ))}
    </div>
  )

  return (
    <div className="page pallets">
      <header>
        <div><h1>Pallets</h1></div>
        <button className="button blue" onClick={() => handleOpen('broken')}><IconCom name="damage" /> Report broken</button>
        <button className="button" onClick={() => handleOpen('in')}><IconCom name="plus" /> Add pallets</button>
        <button className="button" onClick={() => handleOpen('out')}><IconCom name="minus" /> Pallets out</button>
        <button className="button" onClick={() => handleOpen('count')}><IconCom name="count" /> Count</button>
      </header>

      {message && <p className="message" role="status">{message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}
      {!form && types.every((item) => item.have === 0) && (
        <p className="message warning">Start with a count: write how many you have of each type.</p>
      )}

      {/* key: another button = a new empty form */}
      {form && (
        <div className="box" key={form}>
          {form === 'broken' ? (
            <BrokenForm types={types} chosen={type}
              onSaved={handleSaved} onRefused={() => setReads(reads + 1)} onClose={() => setForm('')} />
          ) : (
            <PalletForm kind={form} types={types} chosen={type}
              onSaved={handleSaved} onRefused={() => setReads(reads + 1)} onClose={() => setForm('')} />
          )}
        </div>
      )}

      <Suspense fallback={<LoadingCom />}>
        <PalletView types={types} chosen={type} broken={data.cracked} cards={cards} onChoose={handleChoose} />
      </Suspense>

      <DayReport title={name + ', daily report'} path="/api/get_pallets_day_pdf.php" values={{ type }} />

      <div className="pallets-period">
        <fieldset className="choice" aria-label="Period"
          style={{ '--count': periods.length, '--chosen': periods.findIndex((item) => item.id === period) }}>
          {periods.map((item) => (
            <label key={item.id}>
              <input type="radio" name="period" checked={period === item.id} onChange={() => setPeriod(item.id)} />
              {item.text}
            </label>
          ))}
        </fieldset>
        {/* the report of the chosen type and period */}
        <a className="button" href={`/api/get_pallets_pdf.php?type=${type}&${days(period)}`} target="_blank"><IconCom name="pdf" /> PDF report</a>
      </div>

      <div className="dashboard-stats">
        <StatCard main title="Have now" value={sum('have')} icon="pallets" note={name} />
        <StatCard title="Came in" value={sum('in')} icon="plus" note={note} />
        <StatCard title="Went out" value={sum('out')} icon="minus" note={note} />
        <StatCard title="Broken" value={sum('broken')} icon="damage" note={note} />
      </div>

      <div className="box months">
        <h2>Broken in the last 6 months</h2>
        {biggest === 0 ? <p className="box-empty">No broken pallets in the last 6 months.</p> : (
          <ul className="months-bars" key={type}>
            {broken.map((month, index) => (
              <li key={month.name}>
                <span className="bars">
                  <b>{month.pallets}</b>
                  <i style={{ height: (month.pallets / biggest) * 120 + 'px', animationDelay: index * 0.1 + 's' }} />
                </span>
                {month.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      <BrokenList pallets={ofType(data.broken)} total={sum('broken')} onCancelled={() => setReads(reads + 1)} />
      <PalletsHistory movements={ofType(data.movements)} total={sum('movements')} onCancelled={() => setReads(reads + 1)} />
    </div>
  )
}

export default PalletsCom
