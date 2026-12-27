import { useEffect, useState } from 'react'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../shipmentsHistory/shipmentsHistory.css'
import '../movementsHistory/movementsHistory.css'
import './daysHistory.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC
const number = (value) => value.toLocaleString('en')

// The days, the newest first. Each day has its numbers and its 2 PDFs
function DaysHistory({ tabs }) {
  const [date, setDate] = useState('') // '' = all the days
  const [data, setData] = useState(null) // { days, date }
  const [error, setError] = useState('')

  useEffect(() => {
    let old = false // the date changed before the answer came
    fetch('/api/get_days.php' + (date && '?date=' + date))
      .then((response) => response.json())
      .then((result) => {
        if (old) return
        if (result.ok) setData({ ...result, date })
        else setError(result.error)
      })
      .catch(() => {
        if (!old) setError('No connection. Try again.')
      })
    return () => {
      old = true
    }
  }, [date])

  const chooseDate = (value) => {
    setDate(value)
    setError('')
  }

  if (!data) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const { days } = data

  return (
    <div className="page">
      <header>
        <h1>Days</h1>
      </header>
      <TabsCom tabs={tabs} />

      <div className="days-find">
        <label className="field one-date">
          Find a day
          <input type="date" value={date} max={today()} onChange={(event) => chooseDate(event.target.value)} />
        </label>
        {date && <button className="button" type="button" onClick={() => chooseDate('')}>All days</button>}
      </div>

      {error && <p className="message error" role="alert">{error}</p>}

      {/* light = the new answer did not come yet */}
      {!error && (
        <div className={'box history' + (data.date === date ? '' : ' waiting')}>
          <ul className="box-list">
            {days.map((day) => (
              <li key={day.date} className="day-line">
                <h2>{day.day}{day.date === today() && <small>Today, until now</small>}</h2>
                <dl>
                  <div><dt>In</dt><dd>{number(day.in)}</dd></div>
                  <div><dt>Sold</dt><dd>{number(day.sold)}</dd></div>
                  <div><dt>Collected</dt><dd>{number(day.collected)}</dd></div>
                  <div><dt>Damage and count</dt><dd>{day.fixed > 0 && '+'}{number(day.fixed)}</dd></div>
                  <div><dt>Closing stock</dt><dd>{number(day.closing)}</dd></div>
                </dl>
                <div className="day-pdfs">
                  <a className="button" href={'/api/get_day_pdf.php?date=' + day.date} target="_blank"
                    aria-label={'Daily report, ' + day.day}><IconCom name="pdf" /> Daily report</a>
                  <a className="button" href={'/api/get_stock_pdf.php?date=' + day.date} target="_blank"
                    aria-label={'Stock PDF, ' + day.day}><IconCom name="pdf" /> Stock PDF</a>
                </div>
              </li>
            ))}
          </ul>
          {!data.date && days.length === 1 && (
            <p className="box-empty" role="status">No other day yet. Each day with an import, a sale or a change comes here.</p>
          )}
        </div>
      )}
    </div>
  )
}

export default DaysHistory
