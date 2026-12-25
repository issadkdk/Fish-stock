import { useEffect, useState } from 'react'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../shipmentsHistory/shipmentsHistory.css'
import '../movementsHistory/movementsHistory.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC

// How many cartons we had at the end of a day
function StockOnDate({ tabs }) {
  const [date, setDate] = useState(today)
  const [data, setData] = useState(null) // { lots, date }
  const [error, setError] = useState('')

  useEffect(() => {
    let old = false // the date changed before the answer came
    fetch('/api/get_stock.php?date=' + date)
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

  const { lots } = data
  const total = (name) => lots.reduce((sum, lot) => sum + lot[name], 0).toLocaleString('en')

  return (
    <div className="page">
      <header>
        <h1>Stock on a date</h1>
      </header>
      <TabsCom tabs={tabs} />

      <label className="field one-date">
        At the end of this day
        <input type="date" value={date} max={today()} onChange={handleDate} />
      </label>

      {error && <p className="message error" role="alert">{error}</p>}

      {/* light = the new answer did not come yet. With an error, the numbers of the old day go away */}
      {!error && (
        <div className={'box history' + (data.date === date ? '' : ' waiting')}>
          {lots.length === 0 && (
            <p className="box-empty" role="status">The rooms were empty at the end of this day. Choose a day after the first import.</p>
          )}
          {lots.length > 0 && (
            <>
              <p className="history-total" role="status">
                <span><b>{total('in_rooms')}</b> cartons in rooms</span>
                <span><b>{total('to_sell')}</b> to sell</span>
              </p>
              <table className="stock">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>In rooms</th>
                    <th>To sell</th>
                  </tr>
                </thead>
                <tbody>
                  {lots.map((lot) => (
                    <tr key={lot.id}>
                      <td>{lot.product}<small>{lot.vessel}</small><small>{lot.kg} kg, import #{lot.import}</small></td>
                      <td>{lot.in_rooms.toLocaleString('en')}</td>
                      <td>{lot.to_sell.toLocaleString('en')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default StockOnDate
