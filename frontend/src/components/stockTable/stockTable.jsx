import { useState } from 'react'
import './stockTable.css'

// lots = [{ id: 1, product: 'HM 25+', vessel: 'Ocean Star', kg: 20, cartons: 4120, tons: 82.4,
//           expiry: '10 Mar 2028', days_left: 442 }, ...]
function StockTable({ lots }) {
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? lots : lots.slice(0, 6)

  if (lots.length === 0) {
    return (
      <div className="box">
        <h2>Current stock</h2>
        <p className="box-empty">The stock is empty. It fills up after the first import.</p>
      </div>
    )
  }

  return (
    <div className="box">
      <h2>Current stock</h2>
      <table className="stock">
        <thead>
          <tr>
            <th>Product</th>
            <th>Cartons</th>
            <th>Tons</th>
            <th>Expiry</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((lot) => (
            <tr key={lot.id}>
              <td>
                {lot.product}
                <small>{lot.vessel}, {lot.kg} kg</small>
              </td>
              <td>{lot.cartons.toLocaleString('en')}</td>
              <td>{lot.tons.toFixed(1)}</td>
              <td>
                {lot.expiry}
                {lot.days_left < 0 && <span className="expired">Expired</span>}
                {lot.days_left >= 0 && lot.days_left <= 90 && (
                  <span className="near">{lot.days_left} days left</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {lots.length > 6 && (
        <button className="stock-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show less' : `Show all ${lots.length}`}
        </button>
      )}
    </div>
  )
}

export default StockTable
