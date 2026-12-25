import { useEffect, useState } from 'react'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../stockTable/stockTable.css'
import './stockCheck.css'

// Are the numbers right? It only looks, it changes nothing
function StockCheck({ tabs }) {
  const [data, setData] = useState(null) // { lots: 12, wrong: [{ id, product, in_rooms, to_sell, reserved, difference, ... }] }
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_check.php')
      .then((response) => response.json())
      .then((result) => (result.ok ? setData(result) : setError(result.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [])

  if (!data) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const { lots, wrong } = data

  return (
    <div className="page">
      <header>
        <h1>Check</h1>
      </header>
      <TabsCom tabs={tabs} />

      {lots === 0 && (
        <div className="box">
          <p className="box-empty" role="status">Nothing to check yet. Save the first import, then come back.</p>
        </div>
      )}

      {lots > 0 && wrong.length === 0 && (
        <div className="box saved check-good" role="status">
          <span className="saved-icon"><IconCom name="check" /></span>
          <h2>All good</h2>
          <p>
            {lots.toLocaleString('en')} {lots === 1 ? 'lot' : 'lots'} checked. The cartons in the rooms
            = the cartons to sell + the reserved cartons that are not collected yet.
          </p>
        </div>
      )}

      {wrong.length > 0 && (
        <>
          <p className="message error" role="alert">
            {wrong.length} of {lots.toLocaleString('en')} {lots === 1 ? 'lot' : 'lots'} {wrong.length === 1 ? 'is' : 'are'} wrong.
            Show this page to the person who takes care of the system.
          </p>
          <div className="box">
            <h2>In rooms must be = to sell + reserved</h2>
            <table className="stock">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>In rooms</th>
                  <th>To sell</th>
                  <th>Reserved</th>
                  <th>Wrong by</th>
                </tr>
              </thead>
              <tbody>
                {wrong.map((lot) => (
                  <tr key={lot.id}>
                    <td>{lot.product}<small>{lot.vessel}</small><small>{lot.kg} kg, import #{lot.import}</small></td>
                    <td>{lot.in_rooms.toLocaleString('en')}</td>
                    <td>{lot.to_sell.toLocaleString('en')}</td>
                    <td>{lot.reserved.toLocaleString('en')}</td>
                    <td className="check-wrong">
                      {Math.abs(lot.difference).toLocaleString('en')}
                      <small>{lot.difference > 0 ? 'too many' : 'missing'}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

export default StockCheck
