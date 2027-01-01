import { useEffect, useState } from 'react'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../palletsHistory/palletsHistory.css'
import '../shipmentsHistory/shipmentsHistory.css'
import './movementsHistory.css'

// Each kind of change. Count and fix have no sign: they show the number before and after
const kinds = {
  in: { text: 'In', icon: 'import', sign: '+' },
  out: { text: 'Out', icon: 'sale', sign: '-' },
  move: { text: 'Moved', icon: 'move', sign: '' },
  damage: { text: 'Damaged', icon: 'damage', sign: '-' },
  count_fix: { text: 'Counted', icon: 'count' },
  correction: { text: 'Fixed', icon: 'fix' },
}

// Everything that changed the stock, the newest day first
function MovementsHistory({ tabs }) {
  const [date, setDate] = useState('')
  const [data, setData] = useState(null) // { days, total, date }
  const [error, setError] = useState('')

  useEffect(() => {
    let old = false // the date changed before the answer came
    fetch('/api/get_movements.php?date=' + date)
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

  const handleDate = (event) => {
    setDate(event.target.value)
    setError('')
  }

  if (!data) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const { days, total } = data
  const shown = days.reduce((sum, day) => sum + day.changes.length, 0)

  return (
    <div className="page">
      <header>
        <h1>Changes</h1>
      </header>
      <TabsCom tabs={tabs} />

      <label className="field one-date">
        Date
        <input type="date" value={date} onChange={handleDate} />
      </label>

      {error && <p className="message error" role="alert">{error}</p>}

      {/* light = the new answer did not come yet */}
      <div className={'box history' + (data.date === date ? '' : ' waiting')}>
        {total === 0 && (
          <p className="box-empty" role="status">
            {data.date ? 'Nothing changed on this day. Choose another date.' : 'No change yet. Save the first import in New import. Then everything that goes in, out or to another section is here.'}
          </p>
        )}

        {days.map((day) => (
          <section className="changes-day" key={day.date}>
            <h2>{day.date}</h2>
            <ul className="box-list">
              {day.changes.map((change) => {
                const { text, icon, sign } = kinds[change.type]
                return (
                  <li className="change" key={change.id}>
                    <span className="pickup-letter"><IconCom name={icon} /></span>
                    <span>
                      <b>{change.product}</b>
                      <small>{change.vessel}, {change.kg} kg</small>
                    </span>
                    <span className="change-place">
                      {change.from}{change.to && ` → ${change.to}`}
                      {change.reason && <small>{change.reason}</small>}
                    </span>
                    <span className="change-cartons">
                      <b>
                        {sign === undefined
                          ? `${change.old.toLocaleString('en')} → ${change.new.toLocaleString('en')}`
                          : sign + change.cartons.toLocaleString('en')}
                      </b>
                      <small>{text}</small>
                    </span>
                    <a className="round-button line-pdf" href={'/api/get_movement_pdf.php?id=' + change.id} target="_blank"
                      aria-label={`PDF of ${change.product}, ${text}, ${day.date}`}>
                      <IconCom name="pdf" />
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}

        {total > shown && (
          <p className="box-empty">These are the newest {shown} changes. Choose a date to see an older one.</p>
        )}
      </div>
    </div>
  )
}

export default MovementsHistory
